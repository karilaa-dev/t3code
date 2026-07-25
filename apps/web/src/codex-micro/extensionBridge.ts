import {
  CODEX_MICRO_BRIDGE_VERSION,
  CODEX_MICRO_EXTENSION_SOURCE,
  CODEX_MICRO_PAGE_SOURCE,
  isCodexMicroExtensionEnvelope,
  type CodexMicroAutoDimMinutes,
  type CodexMicroBridgeRequest,
  type CodexMicroExtensionSnapshot,
  type CodexMicroPageEnvelope,
} from "@t3tools/codex-micro/bridge";
import type { CodexMicroConfiguration } from "@t3tools/codex-micro/configuration";
import type { CodexMicroLightingSnapshot } from "@t3tools/codex-micro/lightingWriter";
import {
  CODEX_MICRO_REPORT_BODY_BYTES,
  CODEX_MICRO_REPORT_ID,
} from "@t3tools/codex-micro/protocol";
import type {
  CodexMicroClientHandlers,
  CodexMicroDeviceInfo,
  CodexMicroLightUpdate,
  CodexMicroProbeResult,
  CodexMicroRgbConfig,
} from "@t3tools/codex-micro/types";
import { CodexMicroError } from "@t3tools/codex-micro/webhid";

const DETECTION_TIMEOUT_MS = 600;
const REQUEST_TIMEOUT_MS = 15_000;

interface PendingRequest {
  readonly resolve: () => void;
  readonly reject: (error: Error) => void;
  readonly timer: number;
}

export interface CodexMicroRuntimeClient {
  readonly connected: boolean;
  readonly deviceInfo: CodexMicroDeviceInfo;
  replaceHandlers(handlers: CodexMicroClientHandlers): void;
  probe(): Promise<CodexMicroProbeResult>;
  setThreadStatus(updates: readonly CodexMicroLightUpdate[]): Promise<unknown>;
  setRgbConfig(config: CodexMicroRgbConfig): Promise<unknown>;
  close(): Promise<void>;
}

export interface CodexMicroExtensionSeed {
  readonly configuration: CodexMicroConfiguration;
  readonly brightness: number;
  readonly autoDimMinutes: CodexMicroAutoDimMinutes;
}

export class CodexMicroExtensionBridge {
  #handlers: CodexMicroClientHandlers;
  #snapshot: CodexMicroExtensionSnapshot | undefined;
  #nextRequestId = 1;
  #disposed = false;
  #rgb: CodexMicroRgbConfig = {
    keys: { e: 0, b: 0, s: 1, m: 0, c: 0 },
    ambient: { e: 0, b: 0, s: 1, m: 0, c: 0 },
  };
  #agents: readonly CodexMicroLightUpdate[] = [0, 1, 2, 3, 4, 5].map((id) => ({
    id: id as CodexMicroLightUpdate["id"],
    c: 0,
    b: 0,
    e: 0,
  }));
  readonly #pending = new Map<string, PendingRequest>();
  readonly #listeners = new Set<(snapshot: CodexMicroExtensionSnapshot) => void>();
  readonly #messageListener = (event: MessageEvent<unknown>): void => this.#onMessage(event);
  readonly #activityListener = (): void => this.#sendActivity();

  private constructor(handlers: CodexMicroClientHandlers) {
    this.#handlers = handlers;
    window.addEventListener("message", this.#messageListener);
    window.addEventListener("focus", this.#activityListener);
    window.addEventListener("blur", this.#activityListener);
    document.addEventListener("visibilitychange", this.#activityListener);
  }

  static async detect(
    seed: CodexMicroExtensionSeed,
    handlers: CodexMicroClientHandlers,
  ): Promise<CodexMicroExtensionBridge | undefined> {
    const bridge = new CodexMicroExtensionBridge(handlers);
    let detectionTimer: number | undefined;
    const detected = new Promise<boolean>((resolve) => {
      const unsubscribe = bridge.subscribe(() => {
        if (detectionTimer !== undefined) window.clearTimeout(detectionTimer);
        unsubscribe();
        resolve(true);
      });
      detectionTimer = window.setTimeout(() => {
        unsubscribe();
        resolve(false);
      }, DETECTION_TIMEOUT_MS);
    });
    void bridge
      .request({
        type: "hello",
        seed: {
          configuration: seed.configuration,
          brightness: seed.brightness,
          autoDimMinutes: seed.autoDimMinutes,
        },
      })
      .catch(() => undefined);
    bridge.#sendActivity();
    if (await detected) return bridge;
    bridge.dispose();
    return undefined;
  }

  get snapshot(): CodexMicroExtensionSnapshot | undefined {
    return this.#snapshot;
  }

  get connected(): boolean {
    return this.#snapshot?.protocolState === "ready";
  }

  setHandlers(handlers: CodexMicroClientHandlers): void {
    this.#handlers = handlers;
  }

  subscribe(listener: (snapshot: CodexMicroExtensionSnapshot) => void): () => void {
    this.#listeners.add(listener);
    if (this.#snapshot) listener(this.#snapshot);
    return () => this.#listeners.delete(listener);
  }

  createClient(): CodexMicroRuntimeClient {
    const getBridge = (): CodexMicroExtensionBridge => this;
    return {
      get connected() {
        return getBridge().connected;
      },
      get deviceInfo() {
        const bridge = getBridge();
        const device = bridge.#snapshot?.device;
        if (!device) {
          throw new CodexMicroError("disconnected", "Codex Micro extension is disconnected");
        }
        return {
          productName: device.productName,
          vendorId: device.vendorId,
          productId: device.productId,
          opened: bridge.connected,
        };
      },
      replaceHandlers(handlers) {
        getBridge().setHandlers(handlers);
      },
      probe: () => getBridge().probe(),
      setThreadStatus: (updates) => getBridge().setThreadStatus(updates),
      setRgbConfig: (config) => getBridge().setRgbConfig(config),
      close: async () => undefined,
    };
  }

  async connect(): Promise<void> {
    await this.request({ type: "connect" });
  }

  async openSetup(): Promise<void> {
    await this.request({ type: "open-setup" });
  }

  async disconnectDevice(): Promise<void> {
    await this.request({ type: "disconnect" });
  }

  setConfiguration(configuration: CodexMicroConfiguration): void {
    void this.request({ type: "set-configuration", configuration }).catch(() => undefined);
  }

  setBrightness(brightness: number): void {
    void this.request({ type: "set-brightness", brightness }).catch(() => undefined);
  }

  setAutoDim(minutes: CodexMicroAutoDimMinutes): void {
    void this.request({ type: "set-auto-dim", minutes }).catch(() => undefined);
  }

  async setRgbConfig(config: CodexMicroRgbConfig): Promise<unknown> {
    this.#rgb = config;
    await this.#sendLighting();
    return undefined;
  }

  async setThreadStatus(updates: readonly CodexMicroLightUpdate[]): Promise<unknown> {
    this.#agents = updates;
    await this.#sendLighting();
    return undefined;
  }

  async probe(): Promise<CodexMicroProbeResult> {
    const current = this.#snapshot;
    if (!current?.device || current.protocolState !== "ready") {
      throw new CodexMicroError("disconnected", "Codex Micro extension is disconnected");
    }
    return {
      version: current.device.protocolVersion,
      status: {
        battery: current.device.batteryPercentage,
        charging: current.device.charging,
        profile: current.device.profile,
        layer: current.device.layer,
      },
      deviceStatus: {
        ...(current.device.protocolVersion ? { firmware: current.device.protocolVersion } : {}),
        ...(current.device.batteryPercentage === undefined
          ? {}
          : { batteryPercent: current.device.batteryPercentage }),
        ...(current.device.charging === undefined ? {} : { charging: current.device.charging }),
        ...(current.device.profile === undefined ? {} : { profile: current.device.profile }),
        ...(current.device.layer === undefined ? {} : { layer: current.device.layer }),
      },
    };
  }

  request(request: CodexMicroBridgeRequest): Promise<void> {
    if (this.#disposed) return Promise.reject(new Error("Codex Micro extension bridge is closed"));
    const requestId = `web-${String(this.#nextRequestId++)}`;
    const envelope: CodexMicroPageEnvelope = {
      source: CODEX_MICRO_PAGE_SOURCE,
      version: CODEX_MICRO_BRIDGE_VERSION,
      requestId,
      request,
    };
    const pending = new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        this.#pending.delete(requestId);
        reject(new Error(`Codex Micro extension did not answer ${request.type}`));
      }, REQUEST_TIMEOUT_MS);
      this.#pending.set(requestId, { resolve, reject, timer });
    });
    window.postMessage(envelope, window.location.origin);
    return pending;
  }

  dispose(): void {
    if (this.#disposed) return;
    this.#disposed = true;
    window.removeEventListener("message", this.#messageListener);
    window.removeEventListener("focus", this.#activityListener);
    window.removeEventListener("blur", this.#activityListener);
    document.removeEventListener("visibilitychange", this.#activityListener);
    for (const pending of this.#pending.values()) {
      window.clearTimeout(pending.timer);
      pending.reject(new Error("Codex Micro extension bridge closed"));
    }
    this.#pending.clear();
    this.#listeners.clear();
  }

  async #sendLighting(): Promise<void> {
    const snapshot: CodexMicroLightingSnapshot = {
      rgb: this.#rgb,
      agents: this.#agents,
    };
    await this.request({ type: "set-lighting", snapshot });
  }

  #sendActivity(): void {
    void this.request({
      type: "client-activity",
      visible: document.visibilityState === "visible",
      focused: document.hasFocus(),
    }).catch(() => undefined);
  }

  #onMessage(event: MessageEvent<unknown>): void {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      !isCodexMicroExtensionEnvelope(event.data) ||
      event.data.source !== CODEX_MICRO_EXTENSION_SOURCE
    ) {
      return;
    }
    const { event: bridgeEvent } = event.data;
    switch (bridgeEvent.type) {
      case "snapshot":
        this.#snapshot = bridgeEvent.snapshot;
        for (const listener of this.#listeners) listener(bridgeEvent.snapshot);
        break;
      case "ownership":
        break;
      case "control":
        this.#handlers.onControl?.(bridgeEvent.event);
        break;
      case "diagnostic":
        this.#handlers.onDiagnostic?.(bridgeEvent.diagnostic);
        break;
      case "response": {
        const pending = this.#pending.get(bridgeEvent.requestId);
        if (!pending) break;
        window.clearTimeout(pending.timer);
        this.#pending.delete(bridgeEvent.requestId);
        pending.resolve();
        break;
      }
      case "error": {
        if (!bridgeEvent.requestId) {
          this.#handlers.onDiagnostic?.({
            level: "warning",
            code: bridgeEvent.code,
            message: bridgeEvent.message,
          });
          break;
        }
        const pending = this.#pending.get(bridgeEvent.requestId);
        if (!pending) break;
        window.clearTimeout(pending.timer);
        this.#pending.delete(bridgeEvent.requestId);
        pending.reject(new Error(bridgeEvent.message));
        break;
      }
    }
  }
}

export const CODEX_MICRO_EXTENSION_REPORT_ID = CODEX_MICRO_REPORT_ID;
export const CODEX_MICRO_EXTENSION_REPORT_SIZE = CODEX_MICRO_REPORT_BODY_BYTES;
