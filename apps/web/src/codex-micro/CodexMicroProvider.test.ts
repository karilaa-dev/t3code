import { describe, expect, it } from "@effect/vitest";

import {
  CODEX_MICRO_SELECTION_FLASH_MS,
  agentLightBoardToLedStates,
  agentLightBoardToLightingState,
  ledTestSelectionToLightingState,
  lightingStateToSnapshot,
  type CodexMicroLightingState,
} from "./CodexMicroProvider";
import { CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS } from "./agentLightCatalog";
import { CODEX_MICRO_AGENT_KEYS } from "./configuration";
import { CODEX_MICRO_AGENT_LIGHT_PRESETS, resolveCodexMicroAgentLightPresets } from "./lighting";
import type { CodexMicroLedEffect } from "../components/settings/CodexMicroSettingsModel";

const OFF_TEST_LIGHTING: CodexMicroLightingState = {
  agents: CODEX_MICRO_AGENT_KEYS.map((keyId) => ({
    keyId,
    color: "#000000",
    brightness: 0,
    effect: "off" as const,
  })),
  keys: { color: "#000000", brightness: 0, effect: "off" },
  ambient: { color: "#000000", brightness: 0, effect: "off" },
};

describe("Codex Micro provider Agent lighting", () => {
  it("applies the configured palette while keeping focus animation independent", () => {
    const presets = resolveCodexMicroAgentLightPresets({
      ...CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
      ready: "#010203",
      approval: "#111213",
      input: "#212223",
      completed: "#313233",
      failed: "#414243",
      "custom-action": "#515253",
    });

    expect(
      agentLightBoardToLedStates(
        {
          states: ["ready", "approval", "input", "completed", "failed", "custom-action"],
          focusedIndex: 3,
          focusedThreadKey: "thread-4",
        },
        presets,
      ),
    ).toEqual([
      { keyId: "agent-1", color: "#010203", brightness: 100, effect: "solid" },
      { keyId: "agent-2", color: "#111213", brightness: 100, effect: "solid" },
      { keyId: "agent-3", color: "#212223", brightness: 100, effect: "solid" },
      { keyId: "agent-4", color: "#313233", brightness: 100, effect: "breath" },
      { keyId: "agent-5", color: "#414243", brightness: 100, effect: "solid" },
      { keyId: "agent-6", color: "#515253", brightness: 0, effect: "solid" },
    ]);
  });

  it("uses the selected status hue for four seconds, then the working snake", () => {
    const board = {
      states: ["ready", "working", "completed", "off", "off", "off"],
      focusedIndex: 1 as const,
      focusedThreadKey: "thread-2",
    } as const;
    const selectedAt = 1_000;

    const duringFlash = agentLightBoardToLightingState(board, CODEX_MICRO_AGENT_LIGHT_PRESETS, {
      selectionChangedAt: selectedAt,
      now: selectedAt + CODEX_MICRO_SELECTION_FLASH_MS - 1,
    });
    expect(duringFlash).toMatchObject({
      keys: { color: "#304ffe", effect: "solid" },
      ambient: { color: "#304ffe", effect: "solid" },
    });
    expect(duringFlash.agents[0]).toMatchObject({ effect: "solid" });
    expect(duringFlash.agents[1]).toMatchObject({
      color: "#304ffe",
      effect: "breath",
    });
    expect(
      agentLightBoardToLightingState(board, CODEX_MICRO_AGENT_LIGHT_PRESETS, {
        selectionChangedAt: selectedAt,
        now: selectedAt + CODEX_MICRO_SELECTION_FLASH_MS,
      }),
    ).toMatchObject({
      keys: { color: "#000000", effect: "off" },
      ambient: { color: "#304ffe", effect: "snake" },
    });
  });

  it("keeps grouped zones off for non-working chats and applies menu feedback", () => {
    const board = {
      states: ["ready", "completed", "off", "off", "off", "off"],
      focusedIndex: 0 as const,
      focusedThreadKey: "thread-1",
    } as const;

    expect(
      agentLightBoardToLightingState(board, CODEX_MICRO_AGENT_LIGHT_PRESETS, {
        selectionChangedAt: 0,
        now: CODEX_MICRO_SELECTION_FLASH_MS,
      }),
    ).toMatchObject({
      keys: { effect: "off" },
      ambient: { effect: "off" },
    });
    const menu = agentLightBoardToLightingState(board, CODEX_MICRO_AGENT_LIGHT_PRESETS, {
      composerNavigationOpen: true,
    });
    expect(menu).toMatchObject({
      keys: { effect: "off" },
      ambient: { color: "#00ff4c", effect: "snake" },
    });
    expect(menu.agents[0]).toMatchObject({ color: "#ff0033", effect: "solid" });
    expect(menu.agents.slice(1).every((agent) => agent.effect === "off")).toBe(true);
  });

  it("materializes every manual effect for all Agent keys and underglow", () => {
    const effects = [
      ["off", 0, 0],
      ["solid", 1, 0],
      ["snake", 2, 0.4],
      ["rainbow", 3, 0.4],
      ["breath", 4, 0.4],
      ["gradient", 5, 0.4],
      ["shallow-breath", 6, 0.4],
    ] as const satisfies ReadonlyArray<readonly [CodexMicroLedEffect, number, number]>;

    for (const [effect, code, speed] of effects) {
      const agentSnapshot = lightingStateToSnapshot(
        ledTestSelectionToLightingState(OFF_TEST_LIGHTING, {
          target: "agent-keys",
          color: "#12ab34",
          effect,
        }),
        100,
      );
      expect(agentSnapshot.agents).toHaveLength(6);
      expect(
        agentSnapshot.agents.every(
          (agent, id) =>
            agent.id === id &&
            agent.e === code &&
            agent.s === speed &&
            agent.sk === 0 &&
            agent.sa === 0 &&
            agent.b === (effect === "off" ? 0 : 1) &&
            agent.c === (effect === "off" ? 0 : 0x12ab34),
        ),
      ).toBe(true);

      const underglowSnapshot = lightingStateToSnapshot(
        ledTestSelectionToLightingState(OFF_TEST_LIGHTING, {
          target: "underglow",
          color: "#12ab34",
          effect,
        }),
        100,
      );
      expect(underglowSnapshot.rgb.keys).toEqual({ e: 0, b: 0, s: 0, m: 0, c: 0 });
      expect(underglowSnapshot.rgb.ambient).toEqual({
        e: code,
        b: effect === "off" ? 0 : 1,
        s: speed,
        m: 0,
        c: effect === "off" ? 0 : 0x12ab34,
      });
    }
  });
});
