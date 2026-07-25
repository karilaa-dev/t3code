import type { CodexMicroConfiguration } from "./configuration";
import type { CodexMicroLightingSnapshot } from "./lightingWriter";
import { CODEX_MICRO_COMMAND_IDS } from "./protocol";
import type { CodexMicroControlEvent, CodexMicroDiagnostic } from "./types";

export const CODEX_MICRO_BRIDGE_VERSION = 1 as const;
export const CODEX_MICRO_PAGE_SOURCE = "t3code:codex-micro:page" as const;
export const CODEX_MICRO_EXTENSION_SOURCE = "t3code:codex-micro:extension" as const;

export const CODEX_MICRO_BUILT_IN_ORIGIN_PATTERNS = [
  "https://app.t3.codes/*",
  "https://*.app.t3.codes/*",
  "http://localhost/*",
  "https://localhost/*",
  "http://127.0.0.1/*",
  "https://127.0.0.1/*",
  "http://[::1]/*",
  "https://[::1]/*",
] as const;

export type CodexMicroAutoDimMinutes = 0 | 1 | 3 | 5 | 10;
export type CodexMicroExtensionConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";
export type CodexMicroExtensionProtocolState = "idle" | "checking" | "ready" | "incompatible";

export interface CodexMicroExtensionDevice {
  readonly productName: string;
  readonly vendorId: number;
  readonly productId: number;
  readonly reportId: number;
  readonly reportSize: number;
  readonly protocolVersion?: string;
  readonly batteryPercentage?: number;
  readonly charging?: boolean;
  readonly profile?: string;
  readonly layer?: string | number;
}

export interface CodexMicroExtensionSettings {
  readonly configuration: CodexMicroConfiguration;
  readonly brightness: number;
  readonly autoDimMinutes: CodexMicroAutoDimMinutes;
  readonly keepConnected: boolean;
}

export interface CodexMicroExtensionSnapshot extends CodexMicroExtensionSettings {
  readonly connectionState: CodexMicroExtensionConnectionState;
  readonly protocolState: CodexMicroExtensionProtocolState;
  readonly grantedDeviceCount: number;
  readonly active: boolean;
  readonly initialized: boolean;
  readonly device?: CodexMicroExtensionDevice;
  readonly errorMessage?: string;
}

export type CodexMicroBridgeRequest =
  | {
      readonly type: "hello";
      readonly seed: Omit<CodexMicroExtensionSettings, "keepConnected">;
    }
  | { readonly type: "connect" }
  | { readonly type: "open-setup" }
  | { readonly type: "disconnect" }
  | { readonly type: "set-configuration"; readonly configuration: unknown }
  | { readonly type: "set-brightness"; readonly brightness: number }
  | { readonly type: "set-auto-dim"; readonly minutes: CodexMicroAutoDimMinutes }
  | { readonly type: "set-lighting"; readonly snapshot: CodexMicroLightingSnapshot }
  | { readonly type: "all-off" }
  | { readonly type: "clear-diagnostics" }
  | {
      readonly type: "client-activity";
      readonly visible: boolean;
      readonly focused: boolean;
    };

export type CodexMicroBridgeEvent =
  | { readonly type: "snapshot"; readonly snapshot: CodexMicroExtensionSnapshot }
  | { readonly type: "ownership"; readonly active: boolean }
  | { readonly type: "control"; readonly event: CodexMicroControlEvent }
  | { readonly type: "diagnostic"; readonly diagnostic: CodexMicroDiagnostic }
  | {
      readonly type: "error";
      readonly code:
        | "invalid-message"
        | "not-active"
        | "permission-required"
        | "connection-failed"
        | "unsupported"
        | "internal";
      readonly message: string;
      readonly requestId?: string;
    }
  | { readonly type: "response"; readonly requestId: string };

export interface CodexMicroPageEnvelope {
  readonly source: typeof CODEX_MICRO_PAGE_SOURCE;
  readonly version: typeof CODEX_MICRO_BRIDGE_VERSION;
  readonly requestId: string;
  readonly request: CodexMicroBridgeRequest;
}

export interface CodexMicroExtensionEnvelope {
  readonly source: typeof CODEX_MICRO_EXTENSION_SOURCE;
  readonly version: typeof CODEX_MICRO_BRIDGE_VERSION;
  readonly event: CodexMicroBridgeEvent;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isBoundedJsonRecord(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false;
  try {
    return JSON.stringify(value).length <= 200_000;
  } catch {
    return false;
  }
}

export function isCodexMicroAutoDimMinutes(value: unknown): value is CodexMicroAutoDimMinutes {
  return value === 0 || value === 1 || value === 3 || value === 5 || value === 10;
}

function isRgbZone(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    Number.isInteger(value.e) &&
    (value.e as number) >= 0 &&
    (value.e as number) <= 6 &&
    isFiniteNumber(value.b) &&
    value.b >= 0 &&
    value.b <= 1 &&
    isFiniteNumber(value.s) &&
    value.s >= 0 &&
    value.s <= 1 &&
    value.m === 0 &&
    Number.isInteger(value.c) &&
    (value.c as number) >= 0 &&
    (value.c as number) <= 0xffffff
  );
}

export function isCodexMicroLightingSnapshot(value: unknown): value is CodexMicroLightingSnapshot {
  if (!isRecord(value) || !isRecord(value.rgb) || !Array.isArray(value.agents)) return false;
  if (!isRgbZone(value.rgb.keys) || !isRgbZone(value.rgb.ambient)) return false;
  if (value.agents.length !== 6) return false;
  return value.agents.every((agent) => {
    if (!isRecord(agent)) return false;
    return (
      Number.isInteger(agent.id) &&
      (agent.id as number) >= 0 &&
      (agent.id as number) <= 5 &&
      Number.isInteger(agent.c) &&
      (agent.c as number) >= 0 &&
      (agent.c as number) <= 0xffffff &&
      isFiniteNumber(agent.b) &&
      agent.b >= 0 &&
      agent.b <= 1 &&
      Number.isInteger(agent.e) &&
      (agent.e as number) >= 0 &&
      (agent.e as number) <= 6
    );
  });
}

export function isCodexMicroBridgeRequest(value: unknown): value is CodexMicroBridgeRequest {
  if (!isRecord(value) || typeof value.type !== "string") return false;
  switch (value.type) {
    case "hello":
      return (
        isRecord(value.seed) &&
        isBoundedJsonRecord(value.seed.configuration) &&
        isFiniteNumber(value.seed.brightness) &&
        value.seed.brightness >= 0 &&
        value.seed.brightness <= 100 &&
        isCodexMicroAutoDimMinutes(value.seed.autoDimMinutes)
      );
    case "connect":
    case "open-setup":
    case "disconnect":
    case "all-off":
    case "clear-diagnostics":
      return true;
    case "set-configuration":
      return isBoundedJsonRecord(value.configuration);
    case "set-brightness":
      return isFiniteNumber(value.brightness) && value.brightness >= 0 && value.brightness <= 100;
    case "set-auto-dim":
      return isCodexMicroAutoDimMinutes(value.minutes);
    case "set-lighting":
      return isCodexMicroLightingSnapshot(value.snapshot);
    case "client-activity":
      return typeof value.visible === "boolean" && typeof value.focused === "boolean";
    default:
      return false;
  }
}

export function isCodexMicroPageEnvelope(value: unknown): value is CodexMicroPageEnvelope {
  return (
    isRecord(value) &&
    value.source === CODEX_MICRO_PAGE_SOURCE &&
    value.version === CODEX_MICRO_BRIDGE_VERSION &&
    typeof value.requestId === "string" &&
    value.requestId.length > 0 &&
    value.requestId.length <= 128 &&
    isCodexMicroBridgeRequest(value.request)
  );
}

function isExtensionDevice(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return (
    typeof value.productName === "string" &&
    Number.isInteger(value.vendorId) &&
    Number.isInteger(value.productId) &&
    Number.isInteger(value.reportId) &&
    Number.isInteger(value.reportSize) &&
    (value.protocolVersion === undefined || typeof value.protocolVersion === "string") &&
    (value.batteryPercentage === undefined ||
      (isFiniteNumber(value.batteryPercentage) &&
        value.batteryPercentage >= 0 &&
        value.batteryPercentage <= 100)) &&
    (value.charging === undefined || typeof value.charging === "boolean") &&
    (value.profile === undefined ||
      typeof value.profile === "string" ||
      isFiniteNumber(value.profile)) &&
    (value.layer === undefined || typeof value.layer === "string" || isFiniteNumber(value.layer))
  );
}

function isExtensionSnapshot(value: unknown): value is CodexMicroExtensionSnapshot {
  if (!isRecord(value)) return false;
  return (
    isBoundedJsonRecord(value.configuration) &&
    isFiniteNumber(value.brightness) &&
    value.brightness >= 0 &&
    value.brightness <= 100 &&
    isCodexMicroAutoDimMinutes(value.autoDimMinutes) &&
    typeof value.keepConnected === "boolean" &&
    typeof value.initialized === "boolean" &&
    typeof value.active === "boolean" &&
    (value.connectionState === "disconnected" ||
      value.connectionState === "connecting" ||
      value.connectionState === "connected" ||
      value.connectionState === "error") &&
    (value.protocolState === "idle" ||
      value.protocolState === "checking" ||
      value.protocolState === "ready" ||
      value.protocolState === "incompatible") &&
    Number.isInteger(value.grantedDeviceCount) &&
    (value.grantedDeviceCount as number) >= 0 &&
    (value.device === undefined || isExtensionDevice(value.device)) &&
    (value.errorMessage === undefined || typeof value.errorMessage === "string")
  );
}

function isControlEvent(value: unknown): value is CodexMicroControlEvent {
  if (!isRecord(value) || typeof value.control !== "string") return false;
  if (value.control === "agent") {
    return (
      typeof value.id === "string" &&
      /^AG0[0-5]$/u.test(value.id) &&
      Number.isInteger(value.index) &&
      value.index === Number(value.id.slice(-1)) &&
      (value.action === "press" || value.action === "release")
    );
  }
  if (value.control === "command") {
    const normalizedId = value.id === "ACT10_ACT11" ? "ACT10" : value.id;
    const commandIndex = CODEX_MICRO_COMMAND_IDS.indexOf(
      normalizedId as (typeof CODEX_MICRO_COMMAND_IDS)[number],
    );
    return (
      typeof value.id === "string" &&
      /^(?:ACT0[6-9]|ACT1[0-2]|ACT10_ACT11)$/u.test(value.id) &&
      Number.isInteger(value.index) &&
      value.index === commandIndex &&
      (value.action === "press" || value.action === "release")
    );
  }
  if (value.control === "dial") {
    return (
      (value.id === "ENC" || value.id === "ENC_CC" || value.id === "ENC_CW") &&
      (value.action === "press" ||
        value.action === "release" ||
        value.action === "clockwise" ||
        value.action === "counterclockwise")
    );
  }
  if (value.control === "joystick") {
    return (
      (value.direction === "up" ||
        value.direction === "right" ||
        value.direction === "down" ||
        value.direction === "left") &&
      (value.action === "press" || value.action === "release") &&
      isFiniteNumber(value.angle) &&
      isFiniteNumber(value.distance)
    );
  }
  return false;
}

function isDiagnostic(value: unknown): value is CodexMicroDiagnostic {
  return (
    isRecord(value) &&
    (value.level === "debug" ||
      value.level === "info" ||
      value.level === "warning" ||
      value.level === "error") &&
    typeof value.code === "string" &&
    typeof value.message === "string" &&
    (value.details === undefined || isRecord(value.details))
  );
}

export function isCodexMicroExtensionEnvelope(
  value: unknown,
): value is CodexMicroExtensionEnvelope {
  if (
    !isRecord(value) ||
    value.source !== CODEX_MICRO_EXTENSION_SOURCE ||
    value.version !== CODEX_MICRO_BRIDGE_VERSION ||
    !isRecord(value.event) ||
    typeof value.event.type !== "string"
  ) {
    return false;
  }
  switch (value.event.type) {
    case "snapshot":
      return isExtensionSnapshot(value.event.snapshot);
    case "ownership":
      return typeof value.event.active === "boolean";
    case "control":
      return isControlEvent(value.event.event);
    case "diagnostic":
      return isDiagnostic(value.event.diagnostic);
    case "error":
      return (
        (value.event.code === "invalid-message" ||
          value.event.code === "not-active" ||
          value.event.code === "permission-required" ||
          value.event.code === "connection-failed" ||
          value.event.code === "unsupported" ||
          value.event.code === "internal") &&
        typeof value.event.message === "string" &&
        (value.event.requestId === undefined ||
          (typeof value.event.requestId === "string" &&
            value.event.requestId.length > 0 &&
            value.event.requestId.length <= 128))
      );
    case "response":
      return (
        typeof value.event.requestId === "string" &&
        value.event.requestId.length > 0 &&
        value.event.requestId.length <= 128
      );
    default:
      return false;
  }
}
