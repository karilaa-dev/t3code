import { describe, expect, it } from "@effect/vitest";

import {
  CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL,
  CODEX_MICRO_AGENT_KEYS,
  type CodexMicroActionId,
  type CodexMicroAgentKeyId,
} from "./configuration";
import {
  CODEX_MICRO_AGENT_LIGHT_PRESETS,
  resolveCodexMicroAgentLightBoard,
  resolveCodexMicroAgentLightPresets,
} from "./lighting";
import { CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS } from "./agentLightCatalog";

function actionByAgentKey(
  overrides: Partial<Record<CodexMicroAgentKeyId, CodexMicroActionId>> = {},
): Record<CodexMicroAgentKeyId, CodexMicroActionId> {
  return Object.fromEntries(
    CODEX_MICRO_AGENT_KEYS.map((keyId) => [
      keyId,
      overrides[keyId] ?? CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL[keyId],
    ]),
  ) as Record<CodexMicroAgentKeyId, CodexMicroActionId>;
}

const threadStates = new Map([
  ["priority-1", "approval"],
  ["priority-2", "working"],
  ["priority-3", "failed"],
  ["priority-4", "plan-ready"],
  ["priority-5", "completed"],
  ["priority-6", "ready"],
  ["recent-1", "input"],
] as const);

const priorityThreadKeys = [
  "priority-1",
  "priority-2",
  "priority-3",
  "priority-4",
  "priority-5",
  "priority-6",
];

const recentThreadKeys = ["recent-1", "priority-6"];

describe("Codex Micro Agent lighting", () => {
  it("defines status colors independently from LED effects", () => {
    expect(CODEX_MICRO_AGENT_LIGHT_PRESETS).toEqual({
      off: { color: "#000000", brightness: 0 },
      ready: { color: "#ffffff", brightness: 100 },
      working: { color: "#304ffe", brightness: 100 },
      approval: { color: "#ff6d00", brightness: 100 },
      input: { color: "#ff6d00", brightness: 100 },
      failed: { color: "#ff0033", brightness: 100 },
      "plan-ready": { color: "#ff6d00", brightness: 100 },
      completed: { color: "#00ff4c", brightness: 100 },
      "custom-action": { color: "#000000", brightness: 0 },
    });
  });

  it("materializes custom colors without changing semantic brightness", () => {
    const presets = resolveCodexMicroAgentLightPresets({
      ...CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
      ready: "#010203",
      approval: "#111213",
      input: "#212223",
      "custom-action": "#313233",
    });

    expect(presets.ready).toEqual({ color: "#010203", brightness: 100 });
    expect(presets.approval).toEqual({ color: "#111213", brightness: 100 });
    expect(presets.input).toEqual({ color: "#212223", brightness: 100 });
    expect(presets["custom-action"]).toEqual({ color: "#313233", brightness: 0 });
    expect(presets.off).toEqual({ color: "#000000", brightness: 0 });
  });

  it("aligns priority and recent thread states with all six physical keys", () => {
    expect(
      resolveCodexMicroAgentLightBoard({
        mode: "priority-chats",
        priorityThreadKeys,
        recentThreadKeys,
        actionByAgentKey: actionByAgentKey(),
        threadStateByKey: threadStates,
        focusedThreadKey: null,
      }),
    ).toEqual({
      states: ["approval", "working", "failed", "plan-ready", "completed", "ready"],
      focusedIndex: null,
      focusedThreadKey: null,
    });

    expect(
      resolveCodexMicroAgentLightBoard({
        mode: "recent-chats",
        priorityThreadKeys,
        recentThreadKeys,
        actionByAgentKey: actionByAgentKey(),
        threadStateByKey: threadStates,
        focusedThreadKey: "recent-1",
      }),
    ).toEqual({
      states: ["input", "ready", "off", "off", "off", "off"],
      focusedIndex: 0,
      focusedThreadKey: "recent-1",
    });
  });

  it("tracks focus independently from working, input, and completed colors", () => {
    for (const [focusedThreadKey, expectedIndex] of [
      ["priority-2", 1],
      ["priority-5", 4],
      ["priority-1", 0],
    ] as const) {
      const board = resolveCodexMicroAgentLightBoard({
        mode: "priority-chats",
        priorityThreadKeys,
        recentThreadKeys,
        actionByAgentKey: actionByAgentKey(),
        threadStateByKey: threadStates,
        focusedThreadKey,
      });

      expect(board.states).toEqual([
        "approval",
        "working",
        "failed",
        "plan-ready",
        "completed",
        "ready",
      ]);
      expect(board.focusedIndex).toBe(expectedIndex);
    }
  });

  it("uses no focused effect when the open chat is not assigned", () => {
    expect(
      resolveCodexMicroAgentLightBoard({
        mode: "priority-chats",
        priorityThreadKeys,
        recentThreadKeys,
        actionByAgentKey: actionByAgentKey(),
        threadStateByKey: threadStates,
        focusedThreadKey: "unassigned-thread",
      }).focusedIndex,
    ).toBeNull();
  });

  it("resolves custom direct jumps while distinguishing actions and no action", () => {
    expect(
      resolveCodexMicroAgentLightBoard({
        mode: "custom-assignments",
        priorityThreadKeys,
        recentThreadKeys,
        actionByAgentKey: actionByAgentKey({
          "agent-1": "jump-to-thread-6",
          "agent-2": "open-settings",
          "agent-3": "none",
          "agent-4": "jump-to-thread-4",
          "agent-5": "previous-thread",
          "agent-6": "jump-to-thread-1",
        }),
        threadStateByKey: threadStates,
        focusedThreadKey: "priority-4",
      }),
    ).toEqual({
      states: ["ready", "off", "off", "plan-ready", "off", "approval"],
      focusedIndex: 3,
      focusedThreadKey: "priority-4",
    });
  });

  it("chooses only the first physical key when custom jumps duplicate the focused chat", () => {
    expect(
      resolveCodexMicroAgentLightBoard({
        mode: "custom-assignments",
        priorityThreadKeys,
        recentThreadKeys,
        actionByAgentKey: actionByAgentKey({
          "agent-1": "jump-to-thread-2",
          "agent-2": "jump-to-thread-2",
        }),
        threadStateByKey: threadStates,
        focusedThreadKey: "priority-2",
      }).focusedIndex,
    ).toBe(0);
  });

  it("turns off custom direct jumps whose priority target is missing", () => {
    const board = resolveCodexMicroAgentLightBoard({
      mode: "custom-assignments",
      priorityThreadKeys: ["priority-1"],
      recentThreadKeys,
      actionByAgentKey: actionByAgentKey({
        "agent-1": "jump-to-thread-6",
      }),
      threadStateByKey: threadStates,
      focusedThreadKey: "priority-6",
    });

    expect(board.states[0]).toBe("off");
    expect(board.focusedIndex).toBeNull();
  });
});
