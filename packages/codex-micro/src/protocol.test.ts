/** Shared protocol coverage for the official Codex Micro firmware contract. */
import { describe, expect, it } from "@effect/vitest";

import {
  CODEX_MICRO_FRAGMENT_BYTES,
  CODEX_MICRO_JOYSTICK_DEADZONE,
  CODEX_MICRO_LED_PRESETS,
  CODEX_MICRO_REPORT_BODY_BYTES,
  CODEX_MICRO_REPORT_ID,
  JsonMessageAssembler,
  buildRpcRequest,
  buildThreadStatusUpdates,
  decodeReportFragment,
  encodeJsonReports,
  parseDeviceMessage,
  parseDeviceStatus,
} from "./protocol";

function decodeReports(reports: readonly Uint8Array[]): string {
  const bytes = reports.flatMap((report) => Array.from(report.slice(2, 2 + (report[1] ?? 0))));
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

describe("Codex Micro report codec", () => {
  it("encodes newline-terminated JSON into fixed-size reports", () => {
    const message = { method: "sys.version", id: 1 };
    const reports = encodeJsonReports(message);

    expect(reports).toHaveLength(1);
    expect(reports[0]).toHaveLength(CODEX_MICRO_REPORT_BODY_BYTES);
    expect(reports[0]?.[0]).toBe(2);
    expect(reports[0]?.[1]).toBe(JSON.stringify(message).length + 1);
    expect(decodeReports(reports)).toBe(`${JSON.stringify(message)}\n`);
    expect(reports[0]?.slice(2 + JSON.stringify(message).length + 1)).toEqual(
      new Uint8Array(CODEX_MICRO_REPORT_BODY_BYTES - 2 - JSON.stringify(message).length - 1),
    );
  });

  it("fragments by UTF-8 bytes and preserves split multibyte characters", () => {
    const message = { method: "test", params: { text: `a${"🙂".repeat(40)}` } };
    const reports = encodeJsonReports(message);

    expect(reports.length).toBeGreaterThan(1);
    expect(reports.every((report) => (report[1] ?? 0) <= CODEX_MICRO_FRAGMENT_BYTES)).toBe(true);
    expect(decodeReports(reports)).toBe(`${JSON.stringify(message)}\n`);
  });

  it("encodes bare JSON for physical-device requests", () => {
    const message = { method: "v.oai.rgbcfg", id: 3, params: { keys: {} } };
    const reports = encodeJsonReports(message, { newlineTerminated: false });

    expect(decodeReports(reports)).toBe(JSON.stringify(message));
  });

  it("validates report ID, size, type, and declared length", () => {
    const valid = encodeJsonReports({ ok: true })[0] as Uint8Array;
    expect(decodeReportFragment(CODEX_MICRO_REPORT_ID, valid).ok).toBe(true);
    expect(decodeReportFragment(5, valid)).toEqual({
      ok: false,
      reason: "Unexpected report ID 5",
    });
    expect(decodeReportFragment(CODEX_MICRO_REPORT_ID, valid.slice(0, 10)).ok).toBe(false);

    const wrongType = valid.slice();
    wrongType[0] = 1;
    expect(decodeReportFragment(CODEX_MICRO_REPORT_ID, wrongType).ok).toBe(false);

    const wrongLength = valid.slice();
    wrongLength[1] = 62;
    expect(decodeReportFragment(CODEX_MICRO_REPORT_ID, wrongLength).ok).toBe(false);
  });
});

describe("JsonMessageAssembler", () => {
  it("assembles fragmented messages and parses multiple newline-delimited values", () => {
    const assembler = new JsonMessageAssembler();
    const encoder = new TextEncoder();

    expect(assembler.push(encoder.encode('{"method":"v.o')).messages).toEqual([]);
    expect(
      assembler.push(encoder.encode('ai.hid","params":{"k":"AG00","act":1}}\n{"id":1')),
    ).toEqual({
      messages: [{ method: "v.oai.hid", params: { k: "AG00", act: 1 } }],
      errors: [],
      overflowed: false,
    });
    expect(assembler.push(encoder.encode(',"result":{"ok":true}}\n')).messages).toEqual([
      { id: 1, result: { ok: true } },
    ]);
    expect(assembler.bufferedBytes).toBe(0);
  });

  it("reports malformed messages and recovers on the next line", () => {
    const assembler = new JsonMessageAssembler();
    const result = assembler.push(new TextEncoder().encode('{bad}\n{"ok":true}\n'));

    expect(result.messages).toEqual([{ ok: true }]);
    expect(result.errors[0]).toContain("Invalid JSON message");
  });

  it("bounds and clears the receive buffer", () => {
    const assembler = new JsonMessageAssembler(8);
    expect(assembler.push(new TextEncoder().encode("12345678")).overflowed).toBe(false);
    const result = assembler.push(new Uint8Array([9]));

    expect(result.overflowed).toBe(true);
    expect(result.errors).toEqual(["Receive buffer exceeded 8 bytes and was cleared"]);
    expect(assembler.bufferedBytes).toBe(0);
  });
});

describe("Codex Micro messages", () => {
  it("parses device status into bounded public fields", () => {
    expect(
      parseDeviceStatus({
        version: "0.4.1",
        profile_index: 2,
        layer_index: "base",
        battery: 109,
        is_charging: 1,
        serial_number: "must-not-leak",
      }),
    ).toEqual({
      firmware: "0.4.1",
      profile: 2,
      layer: "base",
      batteryPercent: 100,
      charging: true,
    });
    expect(
      parseDeviceStatus({
        firmwareVersion: 4,
        profileName: "work",
        activeLayer: 3,
        battery: { level: -2, isCharging: false },
      }),
    ).toEqual({
      firmware: "4",
      profile: "work",
      layer: 3,
      batteryPercent: 0,
      charging: false,
    });
    expect(parseDeviceStatus(null)).toEqual({});
  });

  it("maps agent, command, dial, and joystick controls", () => {
    expect(
      parseDeviceMessage({ method: "v.oai.hid", params: { k: "AG03", act: 1, ag: 3 } }),
    ).toMatchObject({
      kind: "control",
      event: { control: "agent", id: "AG03", index: 3, action: "press" },
    });
    expect(
      parseDeviceMessage({ method: "v.oai.hid", params: { k: "ACT12", act: 0 } }),
    ).toMatchObject({
      kind: "control",
      event: { control: "command", index: 6, action: "release" },
    });
    expect(
      parseDeviceMessage({ method: "v.oai.hid", params: { k: "ENC_CW", act: 2 } }),
    ).toMatchObject({
      kind: "control",
      event: { control: "dial", action: "counterclockwise" },
    });
    expect(parseDeviceMessage({ method: "v.oai.rad", params: { a: 0.75, d: 1 } })).toMatchObject({
      kind: "control",
      event: { control: "joystick", direction: "up", action: "press" },
    });
    expect(parseDeviceMessage({ method: "v.oai.rad", params: { a: 0.25, d: 0 } })).toMatchObject({
      kind: "control",
      event: { control: "joystick", direction: "down", action: "release" },
    });
    expect(parseDeviceMessage({ method: "v.oai.rad", params: { a: 0.69, d: 0.82 } })).toMatchObject(
      {
        kind: "control",
        event: { control: "joystick", direction: "up", action: "press" },
      },
    );
    expect(parseDeviceMessage({ method: "v.oai.rad", params: { a: 0.12, d: 0.5 } })).toMatchObject({
      kind: "control",
      event: { control: "joystick", direction: "right", action: "press" },
    });
  });

  it("releases the joystick within its deadzone", () => {
    expect(
      parseDeviceMessage({
        method: "v.oai.rad",
        params: { a: 0.12, d: CODEX_MICRO_JOYSTICK_DEADZONE },
      }),
    ).toMatchObject({
      kind: "control",
      event: { control: "joystick", direction: "right", action: "release" },
    });
    expect(
      parseDeviceMessage({
        method: "v.oai.rad",
        params: { a: 0.12, d: CODEX_MICRO_JOYSTICK_DEADZONE + 0.01 },
      }),
    ).toMatchObject({
      kind: "control",
      event: { control: "joystick", direction: "right", action: "press" },
    });
  });

  it("maps official compact input envelopes and combined microphone control", () => {
    expect(parseDeviceMessage({ m: "v.oai.hid", p: { k: "AG00", act: 1, ag: 0 } })).toMatchObject({
      kind: "control",
      event: { control: "agent", id: "AG00", index: 0, action: "press" },
    });
    expect(parseDeviceMessage({ m: "v.oai.hid", p: { k: "ACT10_ACT11", act: 0 } })).toMatchObject({
      kind: "control",
      event: { control: "command", id: "ACT10_ACT11", index: 4, action: "release" },
    });
    expect(parseDeviceMessage({ m: "v.oai.hid", p: { k: "ENC_CC", act: 2 } })).toMatchObject({
      kind: "control",
      event: { control: "dial", action: "clockwise" },
    });
    expect(parseDeviceMessage({ m: "v.oai.hid", p: { k: "ACT11", act: 1 } })).toMatchObject({
      kind: "control",
      event: { control: "command", id: "ACT11", index: 5, action: "press" },
    });
    expect(parseDeviceMessage({ m: "v.oai.rad", p: { a: 0.75, d: 1 } })).toMatchObject({
      kind: "control",
      event: { control: "joystick", direction: "up", action: "press" },
    });
  });

  it("distinguishes responses, ordinary events, and invalid controls", () => {
    expect(
      parseDeviceMessage({
        id: 2,
        method: "sys.version",
        result: { version: "1" },
      }),
    ).toMatchObject({
      kind: "response",
      response: { id: 2, result: { version: "1" } },
    });
    expect(parseDeviceMessage({ method: "other", params: { ok: true } })).toMatchObject({
      kind: "event",
      event: { method: "other" },
    });
    expect(
      parseDeviceMessage({ method: "v.oai.hid", params: { k: "NOPE", act: 1 } }),
    ).toMatchObject({
      kind: "unknown",
    });
  });

  it("builds RPC and LED status payloads", () => {
    expect(buildRpcRequest(4, "sys.version")).toEqual({ id: 4, method: "sys.version" });
    expect(buildThreadStatusUpdates([0, 5], CODEX_MICRO_LED_PRESETS.error)).toEqual([
      { id: 0, c: 0xef4444, b: 1, e: 4, s: 0.4, sk: 0, sa: 0 },
      { id: 5, c: 0xef4444, b: 1, e: 4, s: 0.4, sk: 0, sa: 0 },
    ]);
  });
});
