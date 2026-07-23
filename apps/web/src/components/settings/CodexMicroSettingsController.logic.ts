import { CodexMicroError } from "../../codex-micro";
import type { CodexMicroLightUpdate } from "../../codex-micro";
import type {
  CodexMicroAutoDimMinutes,
  CodexMicroControlId,
  CodexMicroInputMonitoringState,
  CodexMicroLedEffect,
} from "./CodexMicroSettingsModel";

export const DIAL_DIRECTION_HOLD_MS = 650;
export const DIAL_DIRECTION_CONTROLS = [
  "dial-clockwise",
  "dial-counterclockwise",
] as const satisfies readonly CodexMicroControlId[];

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
  const illuminated = scaledBrightness > 0 && packedColor !== 0;
  const breathing = illuminated && effect === "breath";
  return {
    id,
    c: packedColor,
    b: scaledBrightness,
    e: illuminated ? (breathing ? 4 : 1) : 0,
    ...(breathing ? { s: 0.4 } : {}),
    sk: 0,
    sa: 0,
  };
}

export function hasVisibleLedPreview(
  states: readonly { readonly brightness: number; readonly color: string }[],
  globalBrightness: number,
): boolean {
  return (
    normalizeBrightness(globalBrightness) > 0 &&
    states.some(
      (state) =>
        normalizeBrightness(state.brightness) > 0 && state.color.toLowerCase() !== "#000000",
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
