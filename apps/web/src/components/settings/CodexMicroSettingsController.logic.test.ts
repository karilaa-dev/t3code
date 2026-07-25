import { describe, expect, it } from "@effect/vitest";

import { CodexMicroError } from "../../codex-micro";
import { CODEX_MICRO_DIRECTION_CONTROLS } from "./CodexMicroSettingsModel";
import {
  AutoDimOperationGate,
  DIAL_DIRECTION_CONTROLS,
  DIAL_DIRECTION_HOLD_MS,
  autoDimDelayMs,
  buildCodexMicroLightUpdate,
  buildCodexMicroRgbZone,
  codexMicroControlWakesLighting,
  hasVisibleLedPreview,
  inputMonitoringStateAfterError,
  isRetriableCodexMicroConnectionError,
  isSensitiveDiagnosticKey,
  nextPressedControls,
  normalizeBrightness,
  retryDelayMs,
  resolveCodexMicroControlId,
  resolveCodexMicroControlTrigger,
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
      s: 0,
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
      s: 0,
      sk: 0,
      sa: 0,
    });
    expect(buildCodexMicroLightUpdate(2, "#3b82f6", 100, "solid", 0)).toMatchObject({
      b: 0,
      e: 0,
    });

    for (const [effect, code, speed] of [
      ["off", 0, 0],
      ["solid", 1, 0],
      ["snake", 2, 0.4],
      ["rainbow", 3, 0.4],
      ["breath", 4, 0.4],
      ["gradient", 5, 0.4],
      ["shallow-breath", 6, 0.4],
    ] as const) {
      expect(buildCodexMicroLightUpdate(0, "#304ffe", 100, effect, 100)).toMatchObject({
        e: code,
        s: speed,
      });
      expect(buildCodexMicroRgbZone("#304ffe", 100, effect, 100)).toEqual({
        e: code,
        b: effect === "off" ? 0 : 1,
        s: speed,
        m: 0,
        c: effect === "off" ? 0 : 0x304ffe,
      });
    }
  });

  it("bounds retry delays and retries only transient connection failures", () => {
    const delays = [1_000, 3_000, 10_000] as const;
    expect(retryDelayMs(delays, -1)).toBe(1_000);
    expect(retryDelayMs(delays, 0)).toBe(1_000);
    expect(retryDelayMs(delays, 2)).toBe(10_000);
    expect(retryDelayMs(delays, 10)).toBe(10_000);
    expect(retryDelayMs([], 0)).toBeUndefined();

    for (const code of ["no-device", "disconnected", "request-timeout", "io-error"] as const) {
      expect(isRetriableCodexMicroConnectionError(new CodexMicroError(code, code))).toBe(true);
    }
    for (const code of [
      "unsupported",
      "cancelled",
      "permission-denied",
      "open-failed",
      "protected-report",
      "rpc-error",
    ] as const) {
      expect(isRetriableCodexMicroConnectionError(new CodexMicroError(code, code))).toBe(false);
    }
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
    expect(hasVisibleLedPreview([{ brightness: 100, color: "#22c55e", effect: "off" }], 100)).toBe(
      false,
    );
  });

  it("wakes on key or encoder events and only meaningful joystick movement", () => {
    expect(
      codexMicroControlWakesLighting({
        control: "agent",
        id: "AG00",
        index: 0,
        action: "release",
      }),
    ).toBe(true);
    expect(
      codexMicroControlWakesLighting({
        control: "dial",
        id: "ENC_CC",
        action: "counterclockwise",
      }),
    ).toBe(true);
    expect(
      codexMicroControlWakesLighting({
        control: "joystick",
        direction: "up",
        action: "press",
        angle: 0,
        distance: 0.1,
      }),
    ).toBe(false);
    expect(
      codexMicroControlWakesLighting({
        control: "joystick",
        direction: "up",
        action: "press",
        angle: 0,
        distance: 0.1001,
      }),
    ).toBe(true);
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

  it("resolves action triggers for every physical control type but never releases", () => {
    expect(
      resolveCodexMicroControlTrigger({
        control: "agent",
        id: "AG00",
        index: 0,
        action: "press",
      }),
    ).toBe("agent-1");
    expect(
      resolveCodexMicroControlTrigger({
        control: "agent",
        id: "AG05",
        index: 5,
        action: "press",
      }),
    ).toBe("agent-6");
    expect(
      resolveCodexMicroControlTrigger({
        control: "command",
        id: "ACT06",
        index: 0,
        action: "press",
      }),
    ).toBe("command-1");
    expect(
      resolveCodexMicroControlTrigger({
        control: "command",
        id: "ACT12",
        index: 6,
        action: "press",
      }),
    ).toBe("command-7");
    expect(
      resolveCodexMicroControlTrigger({
        control: "joystick",
        direction: "left",
        action: "press",
        angle: 0.5,
        distance: 1,
      }),
    ).toBe("joystick-left");
    expect(resolveCodexMicroControlTrigger({ control: "dial", id: "ENC", action: "press" })).toBe(
      "dial-press",
    );
    expect(
      resolveCodexMicroControlTrigger({ control: "dial", id: "ENC_CC", action: "clockwise" }),
    ).toBe("dial-clockwise");
    expect(
      resolveCodexMicroControlTrigger({
        control: "dial",
        id: "ENC_CW",
        action: "counterclockwise",
      }),
    ).toBe("dial-counterclockwise");

    const agentRelease = {
      control: "agent",
      id: "AG00",
      index: 0,
      action: "release",
    } as const;
    expect(resolveCodexMicroControlId(agentRelease)).toBe("agent-1");
    expect(resolveCodexMicroControlTrigger(agentRelease)).toBeUndefined();
    expect(
      resolveCodexMicroControlTrigger(
        { control: "agent", id: "AG00", index: 0, action: "press" },
        new Set(["agent-1"]),
      ),
    ).toBeUndefined();
    expect(
      resolveCodexMicroControlTrigger({ control: "dial", id: "ENC", action: "release" }),
    ).toBeUndefined();
    expect(
      resolveCodexMicroControlTrigger(
        { control: "dial", id: "ENC_CC", action: "clockwise" },
        new Set(["dial-clockwise"]),
      ),
    ).toBe("dial-clockwise");
  });

  it("rejects out-of-range agent and command indices", () => {
    for (const index of [-1, 6, 7, 99, 1.5]) {
      expect(
        resolveCodexMicroControlTrigger({
          control: "agent",
          id: `AG${String(index)}`,
          index,
          action: "press",
        }),
      ).toBeUndefined();
    }
    for (const index of [-1, 7, 8, 99, 1.5]) {
      expect(
        resolveCodexMicroControlTrigger({
          control: "command",
          id: `ACT${String(index)}`,
          index,
          action: "press",
        }),
      ).toBeUndefined();
    }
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
