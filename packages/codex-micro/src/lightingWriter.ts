/** Coalescing lighting transport used by browser and extension runtimes. */
import type { CodexMicroLightUpdate, CodexMicroRgbConfig } from "./types";

export interface CodexMicroLightingSnapshot {
  readonly rgb: CodexMicroRgbConfig;
  readonly agents: readonly CodexMicroLightUpdate[];
}

export interface CodexMicroLightingTransport {
  setRgbConfig(config: CodexMicroRgbConfig): Promise<unknown>;
  setThreadStatus(updates: readonly CodexMicroLightUpdate[]): Promise<unknown>;
}

interface PendingWrite {
  readonly revision: number;
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
}

function signature(value: unknown): string {
  return JSON.stringify(value);
}

/**
 * Owns the single device-lighting write lane. New snapshots replace pending
 * snapshots, while a snapshot already being sent is completed in protocol
 * order before the newest desired state is applied.
 */
export class CodexMicroLightingSnapshotWriter {
  #transport: CodexMicroLightingTransport | undefined;
  #transportGeneration = 0;
  #desired: CodexMicroLightingSnapshot | undefined;
  #revision = 0;
  #completedRevision = 0;
  #forceRgbThroughRevision = 0;
  #forceAgentsThroughRevision = 0;
  #running = false;
  #lastRgbSignature = "";
  #lastAgentSignature = "";
  readonly #pendingWrites: PendingWrite[] = [];

  setTransport(transport: CodexMicroLightingTransport | undefined): void {
    if (this.#transport === transport) return;
    this.#transport = transport;
    this.#transportGeneration += 1;
    this.#lastRgbSignature = "";
    this.#lastAgentSignature = "";
    if (!transport) {
      const error = new Error("Codex Micro lighting transport is unavailable");
      for (const pending of this.#pendingWrites.splice(0)) pending.reject(error);
      this.#completedRevision = this.#revision;
      return;
    }
    this.#start();
  }

  write(
    snapshot: CodexMicroLightingSnapshot,
    options: {
      readonly force?: boolean;
      readonly forceRgb?: boolean;
      readonly forceAgents?: boolean;
    } = {},
  ): Promise<void> {
    this.#desired = snapshot;
    this.#revision += 1;
    const revision = this.#revision;
    if (options.force || options.forceRgb) this.#forceRgbThroughRevision = revision;
    if (options.force || options.forceAgents) this.#forceAgentsThroughRevision = revision;
    const result = new Promise<void>((resolve, reject) => {
      this.#pendingWrites.push({ revision, resolve, reject });
    });
    this.#start();
    return result;
  }

  #settleThrough(revision: number, error?: unknown): void {
    this.#completedRevision = Math.max(this.#completedRevision, revision);
    for (let index = this.#pendingWrites.length - 1; index >= 0; index -= 1) {
      const pending = this.#pendingWrites[index];
      if (!pending || pending.revision > revision) continue;
      this.#pendingWrites.splice(index, 1);
      if (error === undefined) pending.resolve();
      else pending.reject(error);
    }
  }

  #start(): void {
    if (this.#running || !this.#transport || this.#completedRevision >= this.#revision) return;
    this.#running = true;
    void this.#flush();
  }

  async #flush(): Promise<void> {
    try {
      while (this.#transport && this.#desired && this.#completedRevision < this.#revision) {
        const transport = this.#transport;
        const transportGeneration = this.#transportGeneration;
        const snapshot = this.#desired;
        const revision = this.#revision;
        const forceRgb = this.#forceRgbThroughRevision > this.#completedRevision;
        const forceAgents = this.#forceAgentsThroughRevision > this.#completedRevision;
        const rgbSignature = signature(snapshot.rgb);
        const agentSignature = signature(snapshot.agents);

        try {
          if (forceRgb || rgbSignature !== this.#lastRgbSignature) {
            await transport.setRgbConfig(snapshot.rgb);
            if (
              this.#transport !== transport ||
              this.#transportGeneration !== transportGeneration
            ) {
              continue;
            }
            this.#lastRgbSignature = rgbSignature;
          }
          if (forceAgents || agentSignature !== this.#lastAgentSignature) {
            await transport.setThreadStatus(snapshot.agents);
            if (
              this.#transport !== transport ||
              this.#transportGeneration !== transportGeneration
            ) {
              continue;
            }
            this.#lastAgentSignature = agentSignature;
          }
          if (forceRgb && this.#forceRgbThroughRevision <= revision) {
            this.#forceRgbThroughRevision = 0;
          }
          if (forceAgents && this.#forceAgentsThroughRevision <= revision) {
            this.#forceAgentsThroughRevision = 0;
          }
          this.#settleThrough(revision);
        } catch (error) {
          if (this.#transport === transport && this.#transportGeneration === transportGeneration) {
            this.#settleThrough(revision, error);
          }
          break;
        }
      }
    } finally {
      this.#running = false;
      if (this.#transport && this.#completedRevision < this.#revision) this.#start();
    }
  }
}
