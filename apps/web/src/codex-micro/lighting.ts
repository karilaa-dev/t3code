import { resolveCodexMicroThreadNavigation } from "./actionBus";
import {
  CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
  createCodexMicroAgentLightMap,
  type CodexMicroAgentLightColorMap,
  type CodexMicroConfigurableAgentLightState,
  type CodexMicroThreadAgentLightState,
} from "./agentLightCatalog";
import {
  CODEX_MICRO_AGENT_KEYS,
  type CodexMicroActionId,
  type CodexMicroAgentKeyId,
  type CodexMicroAgentKeyMode,
} from "./configuration";

export type CodexMicroAgentLightState = "off" | CodexMicroConfigurableAgentLightState;

export interface CodexMicroAgentLightPreset {
  readonly color: string;
  readonly brightness: number;
}

export type CodexMicroAgentLightStates = readonly [
  CodexMicroAgentLightState,
  CodexMicroAgentLightState,
  CodexMicroAgentLightState,
  CodexMicroAgentLightState,
  CodexMicroAgentLightState,
  CodexMicroAgentLightState,
];

export type CodexMicroAgentLightIndex = 0 | 1 | 2 | 3 | 4 | 5;

export interface CodexMicroAgentLightBoard {
  readonly states: CodexMicroAgentLightStates;
  readonly focusedIndex: CodexMicroAgentLightIndex | null;
  readonly focusedThreadKey: string | null;
}

export function resolveCodexMicroAgentLightPresets(
  colors: CodexMicroAgentLightColorMap,
): Readonly<Record<CodexMicroAgentLightState, CodexMicroAgentLightPreset>> {
  return {
    off: { color: "#000000", brightness: 0 },
    ...createCodexMicroAgentLightMap((definition) => ({
      color: colors[definition.id],
      brightness: definition.brightness,
    })),
  };
}

export const CODEX_MICRO_AGENT_LIGHT_PRESETS = resolveCodexMicroAgentLightPresets(
  CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
);

export const CODEX_MICRO_OFF_AGENT_LIGHT_BOARD: CodexMicroAgentLightBoard = {
  states: ["off", "off", "off", "off", "off", "off"],
  focusedIndex: null,
  focusedThreadKey: null,
};

export interface ResolveCodexMicroAgentLightBoardInput {
  readonly mode: CodexMicroAgentKeyMode;
  readonly priorityThreadKeys: readonly string[];
  readonly recentThreadKeys: readonly string[];
  readonly actionByAgentKey: Readonly<Record<CodexMicroAgentKeyId, CodexMicroActionId>>;
  readonly threadStateByKey: ReadonlyMap<string, CodexMicroThreadAgentLightState>;
  readonly focusedThreadKey: string | null;
}

interface ResolvedAgentLightSlot {
  readonly state: CodexMicroAgentLightState;
  readonly threadKey: string | undefined;
}

function threadLightSlot(
  threadKey: string | undefined,
  threadStateByKey: ReadonlyMap<string, CodexMicroThreadAgentLightState>,
): ResolvedAgentLightSlot {
  return {
    state: threadKey ? (threadStateByKey.get(threadKey) ?? "off") : "off",
    threadKey,
  };
}

function toAgentLightStates(
  states: readonly CodexMicroAgentLightState[],
): CodexMicroAgentLightStates {
  return [
    states[0] ?? "off",
    states[1] ?? "off",
    states[2] ?? "off",
    states[3] ?? "off",
    states[4] ?? "off",
    states[5] ?? "off",
  ];
}

function resolveAgentLightSlots({
  mode,
  priorityThreadKeys,
  recentThreadKeys,
  actionByAgentKey,
  threadStateByKey,
}: Omit<
  ResolveCodexMicroAgentLightBoardInput,
  "focusedThreadKey"
>): readonly ResolvedAgentLightSlot[] {
  if (mode === "custom-assignments") {
    return CODEX_MICRO_AGENT_KEYS.map((agentKey): ResolvedAgentLightSlot => {
      const actionId = actionByAgentKey[agentKey];
      if (actionId === "none") return { state: "off", threadKey: undefined };

      const navigation = resolveCodexMicroThreadNavigation(actionId);
      if (navigation?.kind === "jump") {
        return threadLightSlot(priorityThreadKeys[navigation.index], threadStateByKey);
      }
      return { state: "off", threadKey: undefined };
    });
  }

  const threadKeys = mode === "recent-chats" ? recentThreadKeys : priorityThreadKeys;
  return CODEX_MICRO_AGENT_KEYS.map((_, index) =>
    threadLightSlot(threadKeys[index], threadStateByKey),
  );
}

function resolveFocusedIndex(
  slots: readonly ResolvedAgentLightSlot[],
  focusedThreadKey: string | null,
): CodexMicroAgentLightIndex | null {
  if (!focusedThreadKey) return null;
  const index = slots.findIndex((slot) => slot.threadKey === focusedThreadKey);
  return index === -1 ? null : (index as CodexMicroAgentLightIndex);
}

export function resolveCodexMicroAgentLightBoard(
  input: ResolveCodexMicroAgentLightBoardInput,
): CodexMicroAgentLightBoard {
  const slots = resolveAgentLightSlots(input);
  return {
    states: toAgentLightStates(slots.map((slot) => slot.state)),
    focusedIndex: resolveFocusedIndex(slots, input.focusedThreadKey),
    focusedThreadKey: input.focusedThreadKey,
  };
}
