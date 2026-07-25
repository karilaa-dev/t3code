import {
  CODEX_MICRO_DEFAULT_CONFIGURATION,
  normalizeCodexMicroConfiguration,
  type CodexMicroConfiguration,
} from "@t3tools/codex-micro/configuration";
import type {
  CodexMicroAutoDimMinutes,
  CodexMicroExtensionSettings,
} from "@t3tools/codex-micro/bridge";
import type { CodexMicroLightingSnapshot } from "@t3tools/codex-micro/lightingWriter";

export const CODEX_MICRO_EXTENSION_STORAGE_KEY = "codexMicroState";

export interface StoredCodexMicroStateV1 extends CodexMicroExtensionSettings {
  readonly version: 1;
  readonly initialized: boolean;
}

export const DEFAULT_STORED_CODEX_MICRO_STATE: StoredCodexMicroStateV1 = {
  version: 1,
  initialized: false,
  configuration: CODEX_MICRO_DEFAULT_CONFIGURATION,
  brightness: 100,
  autoDimMinutes: 3,
  keepConnected: false,
};

function normalizeBrightness(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : 100;
}

function normalizeAutoDim(value: unknown): CodexMicroAutoDimMinutes {
  return value === 0 || value === 1 || value === 3 || value === 5 || value === 10 ? value : 3;
}

export function normalizeStoredCodexMicroState(value: unknown): StoredCodexMicroStateV1 {
  if (typeof value !== "object" || value === null) return DEFAULT_STORED_CODEX_MICRO_STATE;
  const record = value as Readonly<Record<string, unknown>>;
  return {
    version: 1,
    initialized: record.initialized === true,
    configuration: normalizeCodexMicroConfiguration(record.configuration),
    brightness: normalizeBrightness(record.brightness),
    autoDimMinutes: normalizeAutoDim(record.autoDimMinutes),
    keepConnected: record.keepConnected === true,
  };
}

export function seedStoredCodexMicroState(
  current: StoredCodexMicroStateV1,
  seed: {
    readonly configuration: unknown;
    readonly brightness: number;
    readonly autoDimMinutes: CodexMicroAutoDimMinutes;
  },
): StoredCodexMicroStateV1 {
  if (current.initialized) return current;
  return {
    ...current,
    initialized: true,
    configuration: normalizeCodexMicroConfiguration(seed.configuration),
    brightness: normalizeBrightness(seed.brightness),
    autoDimMinutes: normalizeAutoDim(seed.autoDimMinutes),
  };
}

export interface CodexMicroTabClient {
  readonly id: string;
  readonly tabId: number;
  readonly windowId: number;
  readonly visible: boolean;
  readonly focused: boolean;
  readonly lighting?: CodexMicroLightingSnapshot;
}

export class CodexMicroTabRegistry {
  readonly #clients = new Map<string, CodexMicroTabClient>();
  #activeTabId: number | undefined;
  #focusedWindowId: number | undefined;

  upsert(client: CodexMicroTabClient): void {
    this.#clients.set(client.id, client);
  }

  remove(id: string): void {
    this.#clients.delete(id);
  }

  removeTab(tabId: number): void {
    for (const [id, client] of this.#clients) {
      if (client.tabId === tabId) this.#clients.delete(id);
    }
  }

  updateActivity(id: string, visible: boolean, focused: boolean): void {
    const client = this.#clients.get(id);
    if (!client) return;
    this.#clients.set(id, { ...client, visible, focused });
  }

  updateLighting(id: string, lighting: CodexMicroLightingSnapshot): void {
    const client = this.#clients.get(id);
    if (!client) return;
    this.#clients.set(id, { ...client, lighting });
  }

  setBrowserFocus(activeTabId: number | undefined, focusedWindowId: number | undefined): void {
    this.#activeTabId = activeTabId;
    this.#focusedWindowId = focusedWindowId;
  }

  setActiveTab(tabId: number, windowId: number): void {
    this.#activeTabId = tabId;
    this.#focusedWindowId = windowId;
  }

  setFocusedWindow(windowId: number | undefined): void {
    this.#focusedWindowId = windowId;
  }

  get active(): CodexMicroTabClient | undefined {
    return Array.from(this.#clients.values()).find(
      (client) =>
        client.tabId === this.#activeTabId &&
        client.windowId === this.#focusedWindowId &&
        client.visible &&
        client.focused,
    );
  }

  get clients(): readonly CodexMicroTabClient[] {
    return Array.from(this.#clients.values());
  }
}

export function withConfiguration(
  current: StoredCodexMicroStateV1,
  configuration: unknown,
): StoredCodexMicroStateV1 {
  return {
    ...current,
    initialized: true,
    configuration: normalizeCodexMicroConfiguration(configuration),
  };
}

export function withBrightness(
  current: StoredCodexMicroStateV1,
  brightness: number,
): StoredCodexMicroStateV1 {
  return { ...current, initialized: true, brightness: normalizeBrightness(brightness) };
}

export function withAutoDim(
  current: StoredCodexMicroStateV1,
  autoDimMinutes: CodexMicroAutoDimMinutes,
): StoredCodexMicroStateV1 {
  return { ...current, initialized: true, autoDimMinutes: normalizeAutoDim(autoDimMinutes) };
}

export function withKeepConnected(
  current: StoredCodexMicroStateV1,
  keepConnected: boolean,
): StoredCodexMicroStateV1 {
  return { ...current, keepConnected };
}

export type { CodexMicroConfiguration };
