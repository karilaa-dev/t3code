/** Canonical Codex Micro agent-light states and default colors. */
export const CODEX_MICRO_CONFIGURABLE_AGENT_LIGHT_STATES = [
  "ready",
  "working",
  "approval",
  "input",
  "failed",
  "plan-ready",
  "completed",
  "custom-action",
] as const;

export type CodexMicroConfigurableAgentLightState =
  (typeof CODEX_MICRO_CONFIGURABLE_AGENT_LIGHT_STATES)[number];
export type CodexMicroThreadAgentLightState = Exclude<
  CodexMicroConfigurableAgentLightState,
  "custom-action"
>;

export interface CodexMicroAgentLightDefinition {
  readonly id: CodexMicroConfigurableAgentLightState;
  readonly label: string;
  readonly description: string;
  readonly defaultColor: string;
  readonly brightness: number;
}

export interface CodexMicroAgentLightPaletteOption {
  readonly id: string;
  readonly label: string;
  readonly color: string;
}

export const CODEX_MICRO_AGENT_LIGHT_PALETTE = [
  { id: "white", label: "White", color: "#ffffff" },
  { id: "codex-blue", label: "Codex blue", color: "#304ffe" },
  { id: "completion-green", label: "Completion green", color: "#00ff4c" },
  { id: "attention-orange", label: "Attention orange", color: "#ff6d00" },
  { id: "error-red", label: "Error red", color: "#ff0033" },
  { id: "slate", label: "Slate", color: "#94a3b8" },
  { id: "sky", label: "Sky", color: "#0ea5e9" },
  { id: "blue", label: "Blue", color: "#3b82f6" },
  { id: "cyan", label: "Cyan", color: "#06b6d4" },
  { id: "green", label: "Green", color: "#22c55e" },
  { id: "amber", label: "Amber", color: "#f59e0b" },
  { id: "orange", label: "Orange", color: "#f97316" },
  { id: "red", label: "Red", color: "#ef4444" },
  { id: "violet", label: "Violet", color: "#8b5cf6" },
  { id: "pink", label: "Pink", color: "#ec4899" },
] as const satisfies ReadonlyArray<CodexMicroAgentLightPaletteOption>;

const CODEX_MICRO_AGENT_LIGHT_PALETTE_COLORS: ReadonlySet<string> = new Set(
  CODEX_MICRO_AGENT_LIGHT_PALETTE.map((option) => option.color),
);

type CodexMicroAgentLightDefinitionByState = {
  readonly [State in CodexMicroConfigurableAgentLightState]: CodexMicroAgentLightDefinition & {
    readonly id: State;
  };
};

const CODEX_MICRO_AGENT_LIGHT_DEFINITION_BY_STATE = {
  ready: {
    id: "ready",
    label: "Ready",
    description: "Idle chat",
    defaultColor: "#ffffff",
    brightness: 100,
  },
  working: {
    id: "working",
    label: "Working",
    description: "Agent is running",
    defaultColor: "#304ffe",
    brightness: 100,
  },
  approval: {
    id: "approval",
    label: "Approval",
    description: "Approval required",
    defaultColor: "#ff6d00",
    brightness: 100,
  },
  input: {
    id: "input",
    label: "Question",
    description: "User input required",
    defaultColor: "#ff6d00",
    brightness: 100,
  },
  failed: {
    id: "failed",
    label: "Error",
    description: "Error remains active",
    defaultColor: "#ff0033",
    brightness: 100,
  },
  "plan-ready": {
    id: "plan-ready",
    label: "Plan ready",
    description: "Plan is ready to review",
    defaultColor: "#ff6d00",
    brightness: 100,
  },
  completed: {
    id: "completed",
    label: "Completed",
    description: "Unread completed chat",
    defaultColor: "#00ff4c",
    brightness: 100,
  },
  "custom-action": {
    id: "custom-action",
    label: "Custom action",
    description: "Assigned non-chat action (off)",
    defaultColor: "#000000",
    brightness: 0,
  },
} as const satisfies CodexMicroAgentLightDefinitionByState;

export const CODEX_MICRO_AGENT_LIGHT_CATALOG: ReadonlyArray<CodexMicroAgentLightDefinition> =
  CODEX_MICRO_CONFIGURABLE_AGENT_LIGHT_STATES.map(
    (state) => CODEX_MICRO_AGENT_LIGHT_DEFINITION_BY_STATE[state],
  );

export type CodexMicroAgentLightColorMap = Readonly<
  Record<CodexMicroConfigurableAgentLightState, string>
>;

export function createCodexMicroAgentLightMap<Value>(
  resolveValue: (definition: CodexMicroAgentLightDefinition) => Value,
): Readonly<Record<CodexMicroConfigurableAgentLightState, Value>> {
  return Object.fromEntries(
    CODEX_MICRO_AGENT_LIGHT_CATALOG.map((definition) => [definition.id, resolveValue(definition)]),
  ) as Readonly<Record<CodexMicroConfigurableAgentLightState, Value>>;
}

export const CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS: CodexMicroAgentLightColorMap =
  createCodexMicroAgentLightMap((definition) => definition.defaultColor);

export function getCodexMicroAgentLightDefinition(
  state: CodexMicroConfigurableAgentLightState,
): CodexMicroAgentLightDefinition {
  return CODEX_MICRO_AGENT_LIGHT_DEFINITION_BY_STATE[state];
}

export function normalizeCodexMicroAgentLightColor(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) return undefined;
  return value.toLowerCase();
}

export function normalizeCodexMicroAgentLightPaletteColor(value: unknown): string | undefined {
  const color = normalizeCodexMicroAgentLightColor(value);
  return color !== undefined && CODEX_MICRO_AGENT_LIGHT_PALETTE_COLORS.has(color)
    ? color
    : undefined;
}
