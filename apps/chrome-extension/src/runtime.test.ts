import { describe, expect, it } from "@effect/vitest";

import {
  CodexMicroTabRegistry,
  DEFAULT_STORED_CODEX_MICRO_STATE,
  normalizeStoredCodexMicroState,
  seedStoredCodexMicroState,
  withKeepConnected,
} from "./runtime";

const lighting = {
  rgb: {
    keys: { e: 0 as const, b: 0, s: 1, m: 0 as const, c: 0 },
    ambient: { e: 0 as const, b: 0, s: 1, m: 0 as const, c: 0 },
  },
  agents: Array.from({ length: 6 }, (_, id) => ({
    id: id as 0 | 1 | 2 | 3 | 4 | 5,
    c: 0,
    b: 0,
    e: 0 as const,
  })),
};

describe("Codex Micro extension state", () => {
  it("normalizes corrupt storage and initializes only once", () => {
    const corrupt = normalizeStoredCodexMicroState({
      brightness: 900,
      autoDimMinutes: 2,
      keepConnected: "yes",
    });
    expect(corrupt.brightness).toBe(100);
    expect(corrupt.autoDimMinutes).toBe(3);
    expect(corrupt.keepConnected).toBe(false);

    const seeded = seedStoredCodexMicroState(DEFAULT_STORED_CODEX_MICRO_STATE, {
      configuration: { version: 3 },
      brightness: 62,
      autoDimMinutes: 5,
    });
    expect(seeded.initialized).toBe(true);
    expect(seeded.brightness).toBe(62);
    expect(
      seedStoredCodexMicroState(seeded, {
        configuration: {},
        brightness: 5,
        autoDimMinutes: 0,
      }),
    ).toBe(seeded);
  });

  it("restores connection intent and canonical settings after a worker restart", () => {
    const beforeRestart = withKeepConnected(
      seedStoredCodexMicroState(DEFAULT_STORED_CODEX_MICRO_STATE, {
        configuration: { version: 3 },
        brightness: 62,
        autoDimMinutes: 5,
      }),
      true,
    );

    const afterRestart = normalizeStoredCodexMicroState(JSON.parse(JSON.stringify(beforeRestart)));

    expect(afterRestart).toEqual(beforeRestart);
    expect(afterRestart.keepConnected).toBe(true);
  });

  it("routes ownership to only the visible focused active tab", () => {
    const registry = new CodexMicroTabRegistry();
    registry.upsert({
      id: "one",
      tabId: 1,
      windowId: 10,
      visible: true,
      focused: true,
      lighting,
    });
    registry.upsert({
      id: "two",
      tabId: 2,
      windowId: 10,
      visible: true,
      focused: true,
    });

    registry.setBrowserFocus(1, 10);
    expect(registry.active?.id).toBe("one");
    registry.setActiveTab(2, 10);
    expect(registry.active?.id).toBe("two");
    registry.updateActivity("two", false, false);
    expect(registry.active).toBeUndefined();
  });

  it("caches inactive lighting and restores it when that tab becomes active", () => {
    const registry = new CodexMicroTabRegistry();
    const alternateLighting = {
      ...lighting,
      rgb: {
        ...lighting.rgb,
        keys: { ...lighting.rgb.keys, c: 0x33ccff },
      },
    };
    registry.upsert({
      id: "one",
      tabId: 1,
      windowId: 10,
      visible: true,
      focused: true,
      lighting,
    });
    registry.upsert({
      id: "two",
      tabId: 2,
      windowId: 10,
      visible: true,
      focused: true,
      lighting: alternateLighting,
    });

    registry.setBrowserFocus(1, 10);
    expect(registry.active?.lighting).toBe(lighting);
    registry.updateLighting("two", alternateLighting);
    expect(registry.active?.lighting).toBe(lighting);

    registry.setActiveTab(2, 10);
    expect(registry.active?.lighting).toEqual(alternateLighting);
    registry.setFocusedWindow(undefined);
    expect(registry.active).toBeUndefined();
  });
});
