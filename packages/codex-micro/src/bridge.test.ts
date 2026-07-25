import { describe, expect, it } from "@effect/vitest";

import {
  CODEX_MICRO_BRIDGE_VERSION,
  CODEX_MICRO_EXTENSION_SOURCE,
  CODEX_MICRO_PAGE_SOURCE,
  isCodexMicroAutoDimMinutes,
  isCodexMicroExtensionEnvelope,
  isCodexMicroLightingSnapshot,
  isCodexMicroPageEnvelope,
} from "./bridge";
import { CODEX_MICRO_DEFAULT_CONFIGURATION } from "./configuration";

const validLighting = {
  rgb: {
    keys: { e: 0, b: 1, s: 1, m: 0, c: 0x304ffe },
    ambient: { e: 0, b: 1, s: 1, m: 0, c: 0x304ffe },
  },
  agents: Array.from({ length: 6 }, (_, id) => ({
    id,
    c: 0x304ffe,
    b: 1,
    e: 0,
  })),
};

describe("Codex Micro extension bridge", () => {
  it("accepts only supported auto-dim values", () => {
    expect([0, 1, 3, 5, 10].every(isCodexMicroAutoDimMinutes)).toBe(true);
    expect(isCodexMicroAutoDimMinutes(2)).toBe(false);
  });

  it("validates complete bounded lighting snapshots", () => {
    expect(isCodexMicroLightingSnapshot(validLighting)).toBe(true);
    expect(isCodexMicroLightingSnapshot({ ...validLighting, agents: [] })).toBe(false);
    expect(
      isCodexMicroLightingSnapshot({
        ...validLighting,
        rgb: { ...validLighting.rgb, keys: { ...validLighting.rgb.keys, b: 2 } },
      }),
    ).toBe(false);
  });

  it("rejects unknown, unversioned, and malformed page messages", () => {
    const envelope = {
      source: CODEX_MICRO_PAGE_SOURCE,
      version: CODEX_MICRO_BRIDGE_VERSION,
      requestId: "request-1",
      request: { type: "set-lighting", snapshot: validLighting },
    };
    expect(isCodexMicroPageEnvelope(envelope)).toBe(true);
    expect(isCodexMicroPageEnvelope({ ...envelope, version: 2 })).toBe(false);
    expect(isCodexMicroPageEnvelope({ ...envelope, request: { type: "request-rpc" } })).toBe(false);
  });

  it("rejects malformed extension snapshots and control events", () => {
    const envelope = {
      source: CODEX_MICRO_EXTENSION_SOURCE,
      version: CODEX_MICRO_BRIDGE_VERSION,
      event: {
        type: "snapshot",
        snapshot: {
          configuration: CODEX_MICRO_DEFAULT_CONFIGURATION,
          brightness: 70,
          autoDimMinutes: 3,
          keepConnected: true,
          initialized: true,
          connectionState: "connected",
          protocolState: "ready",
          grantedDeviceCount: 1,
          active: true,
        },
      },
    };
    expect(isCodexMicroExtensionEnvelope(envelope)).toBe(true);
    expect(
      isCodexMicroExtensionEnvelope({
        ...envelope,
        event: {
          ...envelope.event,
          snapshot: { ...envelope.event.snapshot, brightness: 101 },
        },
      }),
    ).toBe(false);
    expect(
      isCodexMicroExtensionEnvelope({
        source: CODEX_MICRO_EXTENSION_SOURCE,
        version: CODEX_MICRO_BRIDGE_VERSION,
        event: {
          type: "control",
          event: { control: "dial", id: "RPC", action: "clockwise" },
        },
      }),
    ).toBe(false);
  });
});
