import { describe, expect, it } from "@effect/vitest";

import { CodexMicroError } from "../../codex-micro";
import { CODEX_MICRO_DIRECTION_CONTROLS } from "./CodexMicroSettingsModel";
import {
  AutoDimOperationGate,
  DIAL_DIRECTION_CONTROLS,
  DIAL_DIRECTION_HOLD_MS,
  autoDimDelayMs,
  buildCodexMicroLightUpdate,
  hasVisibleLedPreview,
  inputMonitoringStateAfterError,
  isSensitiveDiagnosticKey,
  nextPressedControls,
  normalizeBrightness,
  scaleLedBrightness,
} from "./CodexMicroSettingsController.logic";

describe("Codex Micro settings controller logic", () => {
  it("normalizes and scales logical LED brightness without compounding", () => {
    expect(normalizeBrightness(-4)).toBe(0);
    expect(normalizeBrightness(44.6)).toBe(45);
    expect(normalizeBrightness(140)).toBe(100);
    expect(scaleLedBrightness(100, 40)).toBe(0.4);
    expect(scaleLedBrightness(50, 40)).toBe(0.2);
    expect(scaleLedBrightness(100, 40)).toBe(0.4);
  });

  it("builds the official numeric LED effect payload", () => {
    expect(buildCodexMicroLightUpdate(2, "#3b82f6", 100, "solid", 40)).toEqual({
      id: 2,
      c: 0x3b82f6,
      b: 0.4,
      e: 1,
      sk: 0,
      sa: 0,
    });
    expect(buildCodexMicroLightUpdate(2, "#3b82f6", 100, "breath", 40)).toEqual({
      id: 2,
      c: 0x3b82f6,
      b: 0.4,
      e: 4,
      s: 0.4,
      sk: 0,
      sa: 0,
    });
    expect(buildCodexMicroLightUpdate(2, "#000000", 0, "solid", 100)).toEqual({
      id: 2,
      c: 0,
      b: 0,
      e: 0,
      sk: 0,
      sa: 0,
    });
    expect(buildCodexMicroLightUpdate(2, "#3b82f6", 100, "solid", 0)).toMatchObject({
      b: 0,
      e: 0,
    });
  });

  it("starts auto-dim only for an active, visible preview", () => {
    expect(autoDimDelayMs(3, true, false)).toBe(180_000);
    expect(autoDimDelayMs(0, true, false)).toBeUndefined();
    expect(autoDimDelayMs(3, false, false)).toBeUndefined();
    expect(autoDimDelayMs(3, true, true)).toBeUndefined();
    const preview = [{ brightness: 100, color: "#22c55e" }];
    expect(hasVisibleLedPreview(preview, 100)).toBe(true);
    expect(hasVisibleLedPreview(preview, 0)).toBe(false);
    expect(hasVisibleLedPreview([{ brightness: 0, color: "#22c55e" }], 100)).toBe(false);
  });

  it("holds one mutually exclusive dial direction long enough to read", () => {
    expect(DIAL_DIRECTION_HOLD_MS).toBe(650);
    expect(
      nextPressedControls(
        new Set(["agent-1", "dial-clockwise"]),
        "dial-counterclockwise",
        true,
        DIAL_DIRECTION_CONTROLS,
      ),
    ).toEqual(new Set(["agent-1", "dial-counterclockwise"]));
  });

  it("keeps joystick directions mutually exclusive and clears stale releases", () => {
    expect(
      nextPressedControls(
        new Set(["agent-1", "joystick-up"]),
        "joystick-right",
        true,
        CODEX_MICRO_DIRECTION_CONTROLS,
      ),
    ).toEqual(new Set(["agent-1", "joystick-right"]));
    expect(
      nextPressedControls(
        new Set(["agent-1", "joystick-right"]),
        "joystick-down",
        false,
        CODEX_MICRO_DIRECTION_CONTROLS,
      ),
    ).toEqual(new Set(["agent-1"]));
  });

  it("only flags compatible open and protected-report failures as monitoring attention", () => {
    expect(inputMonitoringStateAfterError(new CodexMicroError("open-failed", "busy"))).toBe(
      "needs-attention",
    );
    expect(inputMonitoringStateAfterError(new CodexMicroError("protected-report", "blocked"))).toBe(
      "needs-attention",
    );
    expect(
      inputMonitoringStateAfterError(new CodexMicroError("permission-denied", "site denied")),
    ).toBeUndefined();
    expect(
      inputMonitoringStateAfterError(new CodexMicroError("cancelled", "cancelled")),
    ).toBeUndefined();
  });

  it("recognizes common stable device identifier fields", () => {
    for (const key of [
      "serialNumber",
      "unique_id",
      "chip_id",
      "boardId",
      "bluetoothAddress",
      "hardware-id",
      "uid",
      "sn",
    ]) {
      expect(isSensitiveDiagnosticKey(key)).toBe(true);
    }
    expect(isSensitiveDiagnosticKey("batteryPercent")).toBe(false);
    expect(isSensitiveDiagnosticKey("profileIndex")).toBe(false);
  });

  it("invalidates stale auto-dim work and serializes preview restoration", () => {
    const gate = new AutoDimOperationGate();
    const dimOperation = gate.begin();
    expect(gate.isCurrent(dimOperation)).toBe(true);

    const restoreOperation = gate.tryBeginRestore();
    expect(restoreOperation).toBeDefined();
    expect(gate.tryBeginRestore()).toBeUndefined();
    expect(gate.isCurrent(dimOperation)).toBe(false);

    gate.finishRestore(restoreOperation as number);
    expect(gate.tryBeginRestore()).toBeDefined();

    const staleOperation = gate.begin();
    gate.invalidate();
    expect(gate.isCurrent(staleOperation)).toBe(false);
  });
});
