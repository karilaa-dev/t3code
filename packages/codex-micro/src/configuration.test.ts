/** Shared configuration normalization and migration coverage. */
import { describe, expect, it } from "@effect/vitest";

import {
  CODEX_MICRO_AGENT_LIGHT_PALETTE,
  CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
} from "./agentLightCatalog";
import {
  CODEX_MICRO_ACTION_CATALOG,
  CODEX_MICRO_AGENT_KEYS,
  CODEX_MICRO_COMMAND_KEYS,
  CODEX_MICRO_CONFIGURATION_VERSION,
  CODEX_MICRO_CONTROLS,
  CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL,
  CODEX_MICRO_DEFAULT_AGENT_KEY_MODE,
  CODEX_MICRO_DEFAULT_BOTTOM_BUTTON_MODE,
  CODEX_MICRO_DEFAULT_CONFIGURATION,
  CODEX_MICRO_DEFAULT_KNOB_MODE,
  CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND,
  CODEX_MICRO_DIAL_CONTROLS,
  CODEX_MICRO_DIRECTION_CONTROLS,
  CODEX_MICRO_KEYCAP_CATALOG,
  codexMicroCommandKeyHardwareLabel,
  isCodexMicroAgentKeyMode,
  isCodexMicroKnobMode,
  normalizeCodexMicroConfiguration,
  resolveCodexMicroControlAction,
  resolveCodexMicroKeycapDefaultAction,
  resolveCodexMicroKnobAction,
  resetCodexMicroAgentLightColor,
  resetCodexMicroAgentLightColors,
  resetCodexMicroCommandKeycap,
  resetCodexMicroConfiguration,
  resetCodexMicroControlAction,
  resetCodexMicroLayout,
  setCodexMicroAgentKeyMode,
  setCodexMicroAgentLightColor,
  setCodexMicroBottomButtonMode,
  setCodexMicroCommandAssignment,
  setCodexMicroCommandKeycap,
  setCodexMicroControlAction,
  setCodexMicroKnobMode,
} from "./configuration";

describe("Codex Micro configuration", () => {
  it("offers only the supported stable action IDs", () => {
    expect(CODEX_MICRO_ACTION_CATALOG.map((action) => action.id)).toEqual([
      "none",
      "open-command-palette",
      "open-settings",
      "toggle-sidebar",
      "navigate-back",
      "navigate-forward",
      "start-new-thread",
      "start-new-local-thread",
      "previous-thread",
      "next-thread",
      "jump-to-thread-1",
      "jump-to-thread-2",
      "jump-to-thread-3",
      "jump-to-thread-4",
      "jump-to-thread-5",
      "jump-to-thread-6",
      "focus-composer",
      "toggle-model-picker",
      "toggle-terminal",
      "new-terminal",
      "toggle-right-panel",
      "toggle-diff",
      "toggle-plan-mode",
      "approve-current-action",
      "reject-current-action",
      "toggle-preview",
      "refresh-preview",
      "focus-preview-url",
      "preview-zoom-in",
      "preview-zoom-out",
      "reset-preview-zoom",
      "composer-previous-option",
      "composer-next-option",
      "composer-select-option",
      "reasoning-decrease",
      "reasoning-increase",
      "conversation-scroll-up",
      "conversation-scroll-down",
      "conversation-scroll-end",
    ]);
    expect(CODEX_MICRO_ACTION_CATALOG.every((action) => action.label.trim().length > 0)).toBe(true);
  });

  it("defines all 20 physical controls and a supported default action for each one", () => {
    expect(CODEX_MICRO_CONTROLS).toHaveLength(20);
    expect(new Set(CODEX_MICRO_CONTROLS).size).toBe(20);
    expect(CODEX_MICRO_CONTROLS).toEqual([
      ...CODEX_MICRO_AGENT_KEYS,
      ...CODEX_MICRO_COMMAND_KEYS,
      ...CODEX_MICRO_DIRECTION_CONTROLS,
      ...CODEX_MICRO_DIAL_CONTROLS,
    ]);
    expect(Object.keys(CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL).sort()).toEqual(
      [...CODEX_MICRO_CONTROLS].sort(),
    );

    const actionIds = new Set(CODEX_MICRO_ACTION_CATALOG.map((action) => action.id));
    expect(
      Object.values(CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL).every(
        (actionId) => actionId !== "none" && actionIds.has(actionId),
      ),
    ).toBe(true);
  });

  it("offers the 36 reference keycap legends independently of executable actions", () => {
    expect(CODEX_MICRO_KEYCAP_CATALOG.map((keycap) => keycap.label)).toEqual([
      "FAST",
      "APPR",
      "REJ",
      "FORK",
      "CODEX",
      "BUG",
      "OAI",
      "TERM",
      "DWN",
      "DEL",
      "NEW",
      "NAV",
      "MAGIC",
      "DIFF",
      "PLAY",
      "GIT",
      "DRAFT",
      "BRANCH",
      "MRG",
      "PR",
      "PAINT",
      "LAB",
      "PARTY",
      "TIME",
      "MIND+",
      "MIND−",
      "EMPT1",
      "EMPT2",
      "EMPT3",
      "EMPT4",
      "SETUP",
      "FOLD",
      "UPL",
      "APPS",
      "YOLO",
      "YEET",
    ]);
    expect(CODEX_MICRO_KEYCAP_CATALOG).toHaveLength(36);
    expect(Object.keys(CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND).sort()).toEqual(
      [...CODEX_MICRO_COMMAND_KEYS].sort(),
    );
    expect(Object.values(CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND)).toEqual(
      CODEX_MICRO_COMMAND_KEYS.map(() => "none"),
    );
    expect(resolveCodexMicroKeycapDefaultAction("approve")).toBe("approve-current-action");
    expect(resolveCodexMicroKeycapDefaultAction("reject")).toBe("reject-current-action");
    expect(resolveCodexMicroKeycapDefaultAction("draft")).toBe("toggle-plan-mode");
    expect(resolveCodexMicroKeycapDefaultAction("reasoning-decrease")).toBe("reasoning-decrease");
    expect(resolveCodexMicroKeycapDefaultAction("folder")).toBe("start-new-local-thread");
    expect(resolveCodexMicroKeycapDefaultAction("apps")).toBe("toggle-right-panel");
    expect(resolveCodexMicroKeycapDefaultAction("bug")).toBe("none");
    expect(resolveCodexMicroKeycapDefaultAction("voice")).toBe("none");
    expect(codexMicroCommandKeyHardwareLabel("command-1")).toBe("ACT06");
    expect(codexMicroCommandKeyHardwareLabel("command-7")).toBe("ACT12");
  });

  it("normalizes partial and stale persisted values without trusting unknown entries", () => {
    expect(
      normalizeCodexMicroConfiguration({
        version: 0,
        actionByControl: {
          "agent-1": "open-settings",
          "agent-2": "removed-action",
          "unknown-control": "open-apps",
        },
        keycapByCommand: {
          "command-1": "sparkles",
          "command-2": "removed-keycap",
          "command-99": "voice",
        },
        bottomButtonMode: "removed-layout",
        staleField: true,
      }),
    ).toEqual({
      version: CODEX_MICRO_CONFIGURATION_VERSION,
      actionByControl: {
        ...CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL,
        "agent-1": "open-settings",
      },
      keycapByCommand: {
        ...CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND,
        "command-1": "sparkles",
      },
      agentKeyMode: CODEX_MICRO_DEFAULT_AGENT_KEY_MODE,
      knobMode: CODEX_MICRO_DEFAULT_KNOB_MODE,
      bottomButtonMode: CODEX_MICRO_DEFAULT_BOTTOM_BUTTON_MODE,
      colorByAgentLightState: CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
    });

    for (const malformed of [undefined, null, 1, "configuration", [], { actionByControl: [] }]) {
      expect(normalizeCodexMicroConfiguration(malformed)).toEqual(
        CODEX_MICRO_DEFAULT_CONFIGURATION,
      );
    }
  });

  it("migrates removed modes and the untouched version-1 keycap layout", () => {
    const migrated = normalizeCodexMicroConfiguration({
      version: 1,
      actionByControl: CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL,
      keycapByCommand: {
        "command-1": "fast",
        "command-2": "approve",
        "command-3": "reject",
        "command-4": "fork",
        "command-5": "voice",
        "command-6": "apps",
        "command-7": "codex",
      },
      agentKeyMode: "pinned-chats",
      knobMode: "composer-navigation",
      bottomButtonMode: "wide-voice",
    });

    expect(migrated.agentKeyMode).toBe("priority-chats");
    expect(migrated.knobMode).toBe("reasoning-only");
    expect(migrated.keycapByCommand).toEqual(CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND);

    const customized = normalizeCodexMicroConfiguration({
      ...migrated,
      version: 1,
      keycapByCommand: {
        ...CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND,
        "command-1": "sparkles",
      },
    });
    expect(customized.keycapByCommand["command-1"]).toBe("sparkles");

    const legacySelections = normalizeCodexMicroConfiguration({
      ...CODEX_MICRO_DEFAULT_CONFIGURATION,
      keycapByCommand: {
        ...CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND,
        "command-1": "voice",
        "command-2": "none",
      },
    });
    expect(legacySelections.keycapByCommand["command-1"]).toBe("voice");
    expect(legacySelections.keycapByCommand["command-2"]).toBe("none");
  });

  it("migrates version 2 layouts and normalizes each persisted status color independently", () => {
    const migrated = normalizeCodexMicroConfiguration({
      version: 2,
      actionByControl: {
        ...CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL,
        "command-1": "open-settings",
      },
      keycapByCommand: {
        ...CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND,
        "command-1": "settings",
      },
      agentKeyMode: "recent-chats",
      knobMode: "conversation-scrolling",
      bottomButtonMode: "split-buttons",
    });

    expect(migrated).toMatchObject({
      version: 3,
      agentKeyMode: "recent-chats",
      knobMode: "conversation-scrolling",
      bottomButtonMode: "split-buttons",
      colorByAgentLightState: CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
    });
    expect(migrated.actionByControl["command-1"]).toBe("open-settings");
    expect(migrated.keycapByCommand["command-1"]).toBe("settings");

    expect(
      normalizeCodexMicroConfiguration({
        ...migrated,
        colorByAgentLightState: {
          ready: "#ABCDEF",
          working: "invalid",
          approval: "#12345",
          input: "#1234567",
          failed: "#010203",
          unknown: "#ffffff",
        },
      }).colorByAgentLightState,
    ).toEqual({
      ...CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
      ready: "#abcdef",
      failed: "#010203",
    });
  });

  it("updates and resets status colors without changing layout choices", () => {
    const paletteColors: ReadonlySet<string> = new Set(
      CODEX_MICRO_AGENT_LIGHT_PALETTE.map((option) => option.color),
    );
    expect(
      Object.entries(CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS)
        .filter(([state]) => state !== "custom-action")
        .every(([, color]) => paletteColors.has(color)),
    ).toBe(true);

    const customizedLayout = setCodexMicroBottomButtonMode(
      setCodexMicroControlAction(CODEX_MICRO_DEFAULT_CONFIGURATION, "command-1", "open-settings"),
      "split-buttons",
    );
    const customizedColors = setCodexMicroAgentLightColor(customizedLayout, "approval", "#F97316");

    expect(customizedColors.colorByAgentLightState.approval).toBe("#f97316");
    expect(
      setCodexMicroAgentLightColor(customizedColors, "approval", "#f97316").colorByAgentLightState
        .approval,
    ).toBe("#f97316");
    expect(
      setCodexMicroAgentLightColor(customizedColors, "approval", "#A1B2C3").colorByAgentLightState
        .approval,
    ).toBe("#a1b2c3");
    expect(
      setCodexMicroAgentLightColor(customizedColors, "approval", "not-a-color")
        .colorByAgentLightState.approval,
    ).toBe("#f97316");
    expect(
      resetCodexMicroAgentLightColor(customizedColors, "approval").colorByAgentLightState.approval,
    ).toBe(CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS.approval);

    const resetLayout = resetCodexMicroLayout(customizedColors);
    expect(resetLayout.actionByControl).toEqual(CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL);
    expect(resetLayout.bottomButtonMode).toBe(CODEX_MICRO_DEFAULT_BOTTOM_BUTTON_MODE);
    expect(resetLayout.colorByAgentLightState.approval).toBe("#f97316");

    const resetColors = resetCodexMicroAgentLightColors(customizedColors);
    expect(resetColors.colorByAgentLightState).toEqual(CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS);
    expect(resetColors.actionByControl["command-1"]).toBe("open-settings");
    expect(resetColors.bottomButtonMode).toBe("split-buttons");
  });

  it("persists supported layout modes and resolves knob controls", () => {
    const configured = setCodexMicroKnobMode(
      setCodexMicroAgentKeyMode(CODEX_MICRO_DEFAULT_CONFIGURATION, "recent-chats"),
      "conversation-scrolling",
    );

    expect(isCodexMicroAgentKeyMode("pinned-chats")).toBe(false);
    expect(isCodexMicroKnobMode("composer-navigation")).toBe(false);
    expect(configured.agentKeyMode).toBe("recent-chats");
    expect(configured.knobMode).toBe("conversation-scrolling");
    expect(resolveCodexMicroKnobAction(configured.knobMode, "dial-counterclockwise")).toBe(
      "conversation-scroll-up",
    );
    expect(resolveCodexMicroKnobAction("reasoning-only", "dial-clockwise")).toBe(
      "reasoning-increase",
    );
    expect(resolveCodexMicroKnobAction("reasoning-only", "dial-press")).toBe("toggle-model-picker");
    expect(resolveCodexMicroControlAction(configured, "dial-clockwise")).toBe(
      "conversation-scroll-down",
    );
    expect(resolveCodexMicroControlAction(configured, "command-1")).toBe(
      CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL["command-1"],
    );
    const customAgent = setCodexMicroControlAction(
      setCodexMicroAgentKeyMode(configured, "custom-assignments"),
      "agent-1",
      "open-settings",
    );
    expect(resolveCodexMicroControlAction(customAgent, "agent-1")).toBe("open-settings");
    expect(
      resolveCodexMicroControlAction(
        setCodexMicroAgentKeyMode(customAgent, "priority-chats"),
        "agent-1",
      ),
    ).toBe("jump-to-thread-1");
  });

  it("persists the bottom button mode without changing control assignments", () => {
    const customized = setCodexMicroBottomButtonMode(
      setCodexMicroCommandKeycap(
        setCodexMicroControlAction(CODEX_MICRO_DEFAULT_CONFIGURATION, "command-1", "open-settings"),
        "command-1",
        "sparkles",
      ),
      "split-buttons",
    );

    expect(customized.bottomButtonMode).toBe("split-buttons");
    expect(customized.actionByControl["command-1"]).toBe("open-settings");
    expect(customized.keycapByCommand["command-1"]).toBe("sparkles");
    expect(normalizeCodexMicroConfiguration(customized)).toEqual(customized);
  });

  it("updates and resets action and keycap assignments independently", () => {
    const withAction = setCodexMicroControlAction(
      CODEX_MICRO_DEFAULT_CONFIGURATION,
      "command-1",
      "open-settings",
    );
    expect(withAction.actionByControl["command-1"]).toBe("open-settings");
    expect(withAction.keycapByCommand).toEqual(CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND);

    const withKeycap = setCodexMicroCommandKeycap(withAction, "command-1", "sparkles");
    expect(withKeycap.actionByControl["command-1"]).toBe("open-settings");
    expect(withKeycap.keycapByCommand["command-1"]).toBe("sparkles");

    const atomicAssignment = setCodexMicroCommandAssignment(
      CODEX_MICRO_DEFAULT_CONFIGURATION,
      "command-2",
      "approve",
      "approve-current-action",
    );
    expect(atomicAssignment.keycapByCommand["command-2"]).toBe("approve");
    expect(atomicAssignment.actionByControl["command-2"]).toBe("approve-current-action");

    const resetAction = resetCodexMicroControlAction(withKeycap, "command-1");
    expect(resetAction.actionByControl["command-1"]).toBe("open-command-palette");
    expect(resetAction.keycapByCommand["command-1"]).toBe("sparkles");

    const resetKeycap = resetCodexMicroCommandKeycap(resetAction, "command-1");
    expect(resetKeycap).toEqual(CODEX_MICRO_DEFAULT_CONFIGURATION);
  });

  it("returns fresh complete records when resetting", () => {
    const first = resetCodexMicroConfiguration();
    const second = resetCodexMicroConfiguration();

    expect(first).toEqual(CODEX_MICRO_DEFAULT_CONFIGURATION);
    expect(first).not.toBe(second);
    expect(first.actionByControl).not.toBe(second.actionByControl);
    expect(first.keycapByCommand).not.toBe(second.keycapByCommand);
    expect(first.colorByAgentLightState).not.toBe(second.colorByAgentLightState);
  });
});
