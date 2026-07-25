import { CodexMicroError } from "../../codex-micro";
import type {
  CodexMicroControlEvent,
  CodexMicroLightEffect,
  CodexMicroLightUpdate,
  CodexMicroRgbZone,
} from "../../codex-micro";
import {
  CODEX_MICRO_AGENT_KEYS,
  CODEX_MICRO_COMMAND_KEYS,
  type CodexMicroAutoDimMinutes,
  type CodexMicroControlId,
  type CodexMicroInputMonitoringState,
  type CodexMicroLedEffect,
} from "./CodexMicroSettingsModel";

export const DIAL_DIRECTION_HOLD_MS = 650;
export const DIAL_DIRECTION_CONTROLS = [
  "dial-clockwise",
  "dial-counterclockwise",
] as const satisfies readonly CodexMicroControlId[];

export function resolveCodexMicroControlId(
  event: CodexMicroControlEvent,
): CodexMicroControlId | undefined {
  switch (event.control) {
    case "agent":
      return Number.isInteger(event.index) ? CODEX_MICRO_AGENT_KEYS[event.index] : undefined;
    case "command":
      return Number.isInteger(event.index) ? CODEX_MICRO_COMMAND_KEYS[event.index] : undefined;
    case "joystick":
      return `joystick-${event.direction}`;
    case "dial":
      if (event.action === "clockwise") return "dial-clockwise";
      if (event.action === "counterclockwise") return "dial-counterclockwise";
      return "dial-press";
  }
}

export function codexMicroControlWakesLighting(event: CodexMicroControlEvent): boolean {
  return event.control !== "joystick" || event.distance > 0.1;
}

/** Resolves action-worthy press edges and every dial rotation. */
export function resolveCodexMicroControlTrigger(
  event: CodexMicroControlEvent,
  pressedControls: ReadonlySet<CodexMicroControlId> = new Set(),
): CodexMicroControlId | undefined {
  const id = resolveCodexMicroControlId(event);
  if (!id || event.action === "release") return undefined;
  if (event.control === "dial" && event.action !== "press") return id;
  return pressedControls.has(id) ? undefined : id;
}

export function nextPressedControls(
  current: ReadonlySet<CodexMicroControlId>,
  id: CodexMicroControlId,
  pressed: boolean,
  exclusiveControls: readonly CodexMicroControlId[] = [],
): ReadonlySet<CodexMicroControlId> {
  const next = new Set(current);
  for (const exclusiveId of exclusiveControls) next.delete(exclusiveId);
  if (pressed) next.add(id);
  else next.delete(id);
  return next;
}

export function normalizeBrightness(value: number): number {
  return Math.round(Math.min(100, Math.max(0, value)));
}

export function scaleLedBrightness(baseBrightness: number, globalBrightness: number): number {
  return (
    (normalizeBrightness(baseBrightness) / 100) * (normalizeBrightness(globalBrightness) / 100)
  );
}

export function buildCodexMicroLightUpdate(
  id: CodexMicroLightUpdate["id"],
  color: string,
  brightness: number,
  effect: CodexMicroLedEffect,
  globalBrightness: number,
): CodexMicroLightUpdate {
  const packedColor = Number.parseInt(color.replace("#", ""), 16);
  const scaledBrightness = scaleLedBrightness(brightness, globalBrightness);
  const illuminated = effect !== "off" && scaledBrightness > 0 && packedColor !== 0;
  const effectCode = illuminated ? CODEX_MICRO_LED_EFFECT_CODE[effect] : 0;
  return {
    id,
    c: illuminated ? packedColor : 0,
    b: illuminated ? scaledBrightness : 0,
    e: effectCode,
    s: CODEX_MICRO_LED_EFFECT_SPEED[effectCode],
    sk: 0,
    sa: 0,
  };
}

export const CODEX_MICRO_LED_EFFECT_CODE = {
  off: 0,
  solid: 1,
  snake: 2,
  rainbow: 3,
  breath: 4,
  gradient: 5,
  "shallow-breath": 6,
} as const satisfies Readonly<Record<CodexMicroLedEffect, CodexMicroLightEffect>>;

export const CODEX_MICRO_LED_EFFECT_SPEED = {
  0: 0,
  1: 0,
  2: 0.4,
  3: 0.4,
  4: 0.4,
  5: 0.4,
  6: 0.4,
} as const satisfies Readonly<Record<CodexMicroLightEffect, number>>;

export function buildCodexMicroRgbZone(
  color: string,
  brightness: number,
  effect: CodexMicroLedEffect,
  globalBrightness: number,
): CodexMicroRgbZone {
  const packedColor = Number.parseInt(color.replace("#", ""), 16);
  const scaledBrightness = scaleLedBrightness(brightness, globalBrightness);
  const illuminated = effect !== "off" && scaledBrightness > 0 && packedColor !== 0;
  const effectCode = illuminated ? CODEX_MICRO_LED_EFFECT_CODE[effect] : 0;
  return {
    e: effectCode,
    b: illuminated ? scaledBrightness : 0,
    s: CODEX_MICRO_LED_EFFECT_SPEED[effectCode],
    m: 0,
    c: illuminated ? packedColor : 0,
  };
}

export function hasVisibleLedPreview(
  states: readonly {
    readonly brightness: number;
    readonly color: string;
    readonly effect?: CodexMicroLedEffect;
  }[],
  globalBrightness: number,
): boolean {
  return (
    normalizeBrightness(globalBrightness) > 0 &&
    states.some(
      (state) =>
        state.effect !== "off" &&
        normalizeBrightness(state.brightness) > 0 &&
        state.color.toLowerCase() !== "#000000",
    )
  );
}

export function autoDimDelayMs(
  minutes: CodexMicroAutoDimMinutes,
  previewActive: boolean,
  isAutoDimmed: boolean,
): number | undefined {
  if (minutes === 0 || !previewActive || isAutoDimmed) return undefined;
  return minutes * 60_000;
}

export function retryDelayMs(delays: readonly number[], attempt: number): number | undefined {
  if (delays.length === 0) return undefined;
  return delays[Math.min(Math.max(0, attempt), delays.length - 1)];
}

export function isRetriableCodexMicroConnectionError(error: unknown): boolean {
  return (
    error instanceof CodexMicroError &&
    (error.code === "no-device" ||
      error.code === "disconnected" ||
      error.code === "request-timeout" ||
      error.code === "io-error")
  );
}

export function inputMonitoringStateAfterError(
  error: unknown,
): CodexMicroInputMonitoringState | undefined {
  if (
    error instanceof CodexMicroError &&
    (error.code === "open-failed" || error.code === "protected-report")
  ) {
    return "needs-attention";
  }
  return undefined;
}

export function isSensitiveDiagnosticKey(key: string): boolean {
  const normalized = key.toLowerCase().replaceAll(/[^a-z0-9]/g, "");
  return (
    normalized === "uid" ||
    normalized === "sn" ||
    normalized.includes("serial") ||
    normalized.includes("uuid") ||
    normalized.includes("address") ||
    normalized.includes("deviceid") ||
    normalized.includes("hardwareid") ||
    normalized.includes("macaddress") ||
    normalized.includes("uniqueid") ||
    normalized.includes("chipid") ||
    normalized.includes("boardid")
  );
}

export class AutoDimOperationGate {
  #generation = 0;
  #restoreInFlight = false;

  invalidate(): number {
    this.#restoreInFlight = false;
    this.#generation += 1;
    return this.#generation;
  }

  begin(): number {
    return this.invalidate();
  }

  tryBeginRestore(): number | undefined {
    if (this.#restoreInFlight) return undefined;
    this.#restoreInFlight = true;
    this.#generation += 1;
    return this.#generation;
  }

  isCurrent(operation: number): boolean {
    return operation === this.#generation;
  }

  finishRestore(operation: number): void {
    if (this.isCurrent(operation)) this.#restoreInFlight = false;
  }
}
