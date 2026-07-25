/** Versioned Codex Micro control and light configuration shared across T3 Code origins. */
import {
  CODEX_MICRO_CONFIGURABLE_AGENT_LIGHT_STATES,
  CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
  normalizeCodexMicroAgentLightColor,
  type CodexMicroAgentLightColorMap,
  type CodexMicroConfigurableAgentLightState,
} from "./agentLightCatalog";

export const CODEX_MICRO_AGENT_KEYS = [
  "agent-1",
  "agent-2",
  "agent-3",
  "agent-4",
  "agent-5",
  "agent-6",
] as const;

export const CODEX_MICRO_COMMAND_KEYS = [
  "command-1",
  "command-2",
  "command-3",
  "command-4",
  "command-5",
  "command-6",
  "command-7",
] as const;

export const CODEX_MICRO_DIRECTION_CONTROLS = [
  "joystick-up",
  "joystick-right",
  "joystick-down",
  "joystick-left",
] as const;

export const CODEX_MICRO_DIAL_CONTROLS = [
  "dial-press",
  "dial-clockwise",
  "dial-counterclockwise",
] as const;

export const CODEX_MICRO_CONTROLS = [
  ...CODEX_MICRO_AGENT_KEYS,
  ...CODEX_MICRO_COMMAND_KEYS,
  ...CODEX_MICRO_DIRECTION_CONTROLS,
  ...CODEX_MICRO_DIAL_CONTROLS,
] as const;

export type CodexMicroAgentKeyId = (typeof CODEX_MICRO_AGENT_KEYS)[number];
export type CodexMicroCommandKeyId = (typeof CODEX_MICRO_COMMAND_KEYS)[number];
export type CodexMicroDirectionControlId = (typeof CODEX_MICRO_DIRECTION_CONTROLS)[number];
export type CodexMicroDialControlId = (typeof CODEX_MICRO_DIAL_CONTROLS)[number];
export type CodexMicroControlId = (typeof CODEX_MICRO_CONTROLS)[number];
export type CodexMicroDirection = CodexMicroDirectionControlId extends `joystick-${infer Direction}`
  ? Direction
  : never;

export function codexMicroCommandKeyHardwareLabel(
  commandId: CodexMicroCommandKeyId,
): `ACT${string}` {
  const commandNumber = Number(commandId.replace("command-", ""));
  return `ACT${String(commandNumber + 5).padStart(2, "0")}`;
}

/** Visual legends are deliberately independent from the actions controls execute. */
export const CODEX_MICRO_KEYCAP_CATALOG = [
  { id: "fast", label: "FAST", description: "Set fast mode" },
  { id: "approve", label: "APPR", description: "Approve current action" },
  { id: "reject", label: "REJ", description: "Reject current action" },
  { id: "fork", label: "FORK", description: "Fork task" },
  { id: "codex", label: "CODEX", description: "Open Codex actions" },
  { id: "bug", label: "BUG", description: "Report an issue" },
  { id: "oai", label: "OAI", description: "Open OpenAI actions" },
  { id: "terminal", label: "TERM", description: "Toggle terminal" },
  { id: "download", label: "DWN", description: "Download artifact" },
  { id: "delete", label: "DEL", description: "Delete item" },
  { id: "new", label: "NEW", description: "Start a new task" },
  { id: "navigate", label: "NAV", description: "Navigate" },
  { id: "magic", label: "MAGIC", description: "Run a suggested action" },
  { id: "diff", label: "DIFF", description: "Open changes" },
  { id: "play", label: "PLAY", description: "Run project" },
  { id: "git", label: "GIT", description: "Commit or push" },
  { id: "draft", label: "DRAFT", description: "Toggle plan mode" },
  { id: "branch", label: "BRANCH", description: "Switch branch" },
  { id: "merge", label: "MRG", description: "Merge branch" },
  { id: "pull-request", label: "PR", description: "Open pull requests" },
  { id: "paint", label: "PAINT", description: "Open preview" },
  { id: "lab", label: "LAB", description: "Open experiments" },
  { id: "sparkles", label: "PARTY", description: "Celebrate completion" },
  { id: "time", label: "TIME", description: "Open task history" },
  { id: "reasoning", label: "MIND+", description: "Increase reasoning" },
  { id: "reasoning-decrease", label: "MIND−", description: "Decrease reasoning" },
  { id: "empty-1", label: "EMPT1", description: "Blank keycap 1" },
  { id: "empty-2", label: "EMPT2", description: "Blank keycap 2" },
  { id: "empty-3", label: "EMPT3", description: "Blank keycap 3" },
  { id: "empty-4", label: "EMPT4", description: "Blank keycap 4" },
  { id: "settings", label: "SETUP", description: "Open settings" },
  { id: "folder", label: "FOLD", description: "Start a local task" },
  { id: "upload", label: "UPL", description: "Upload an artifact" },
  { id: "apps", label: "APPS", description: "Open apps" },
  { id: "yolo", label: "YOLO", description: "Run without confirmation" },
  { id: "yeet", label: "YEET", description: "Commit and push" },
] as const;

export type CodexMicroKeycap = (typeof CODEX_MICRO_KEYCAP_CATALOG)[number];
export type CodexMicroVisualKeycapId = CodexMicroKeycap["id"];
export type CodexMicroKeycapId = "none" | "voice" | CodexMicroVisualKeycapId;

const CODEX_MICRO_DEFAULT_ACTION_BY_KEYCAP: Partial<
  Readonly<Record<CodexMicroVisualKeycapId, CodexMicroActionId>>
> = {
  approve: "approve-current-action",
  reject: "reject-current-action",
  fork: "start-new-thread",
  codex: "open-command-palette",
  oai: "open-command-palette",
  terminal: "toggle-terminal",
  new: "start-new-thread",
  magic: "open-command-palette",
  diff: "toggle-diff",
  play: "toggle-preview",
  draft: "toggle-plan-mode",
  paint: "toggle-preview",
  reasoning: "reasoning-increase",
  "reasoning-decrease": "reasoning-decrease",
  settings: "open-settings",
  folder: "start-new-local-thread",
  apps: "toggle-right-panel",
};

export function resolveCodexMicroKeycapDefaultAction(
  keycapId: CodexMicroKeycapId,
): CodexMicroActionId {
  if (keycapId === "none" || keycapId === "voice") return "none";
  return CODEX_MICRO_DEFAULT_ACTION_BY_KEYCAP[keycapId] ?? "none";
}

/**
 * Fixed app intents that may be dispatched by the device. Entries never contain
 * user-provided commands, URLs, prompts, or shell input.
 */
export const CODEX_MICRO_ACTION_CATALOG = [
  { id: "none", label: "No action", description: "Ignore this control" },
  {
    id: "open-command-palette",
    label: "Command palette",
    description: "Open the command palette",
  },
  { id: "open-settings", label: "Settings", description: "Open settings" },
  { id: "toggle-sidebar", label: "Sidebar", description: "Toggle the sidebar" },
  { id: "navigate-back", label: "Browser back", description: "Go back in browser history" },
  {
    id: "navigate-forward",
    label: "Browser forward",
    description: "Go forward in browser history",
  },
  { id: "start-new-thread", label: "New thread", description: "Start a contextual thread" },
  {
    id: "start-new-local-thread",
    label: "New local thread",
    description: "Start a thread in the local checkout",
  },
  { id: "previous-thread", label: "Previous thread", description: "Open the previous thread" },
  { id: "next-thread", label: "Next thread", description: "Open the next thread" },
  { id: "jump-to-thread-1", label: "Thread 1", description: "Open visible thread 1" },
  { id: "jump-to-thread-2", label: "Thread 2", description: "Open visible thread 2" },
  { id: "jump-to-thread-3", label: "Thread 3", description: "Open visible thread 3" },
  { id: "jump-to-thread-4", label: "Thread 4", description: "Open visible thread 4" },
  { id: "jump-to-thread-5", label: "Thread 5", description: "Open visible thread 5" },
  { id: "jump-to-thread-6", label: "Thread 6", description: "Open visible thread 6" },
  { id: "focus-composer", label: "Focus composer", description: "Focus the chat composer" },
  {
    id: "toggle-model-picker",
    label: "Model picker",
    description: "Toggle the composer model picker",
  },
  { id: "toggle-terminal", label: "Terminal", description: "Toggle the terminal drawer" },
  { id: "new-terminal", label: "New terminal", description: "Create a new terminal" },
  {
    id: "toggle-right-panel",
    label: "Right panel",
    description: "Toggle the active right panel",
  },
  { id: "toggle-diff", label: "Diff", description: "Toggle the current diff" },
  { id: "toggle-plan-mode", label: "Plan mode", description: "Toggle plan mode" },
  {
    id: "approve-current-action",
    label: "Approve",
    description: "Approve the current pending action",
  },
  {
    id: "reject-current-action",
    label: "Reject",
    description: "Reject the current pending action",
  },
  { id: "toggle-preview", label: "Preview", description: "Toggle the preview panel" },
  { id: "refresh-preview", label: "Refresh preview", description: "Refresh the active preview" },
  {
    id: "focus-preview-url",
    label: "Preview URL",
    description: "Focus the active preview URL field",
  },
  { id: "preview-zoom-in", label: "Preview zoom in", description: "Zoom the preview in" },
  { id: "preview-zoom-out", label: "Preview zoom out", description: "Zoom the preview out" },
  {
    id: "reset-preview-zoom",
    label: "Reset preview zoom",
    description: "Reset the preview zoom level",
  },
  {
    id: "composer-previous-option",
    label: "Previous composer option",
    description: "Move to the previous composer option",
  },
  {
    id: "composer-next-option",
    label: "Next composer option",
    description: "Move to the next composer option",
  },
  {
    id: "composer-select-option",
    label: "Select composer option",
    description: "Choose the highlighted composer option",
  },
  {
    id: "reasoning-decrease",
    label: "Decrease reasoning",
    description: "Use a lower reasoning effort",
  },
  {
    id: "reasoning-increase",
    label: "Increase reasoning",
    description: "Use a higher reasoning effort",
  },
  {
    id: "conversation-scroll-up",
    label: "Scroll conversation up",
    description: "Scroll upward through the active conversation",
  },
  {
    id: "conversation-scroll-down",
    label: "Scroll conversation down",
    description: "Scroll downward through the active conversation",
  },
  {
    id: "conversation-scroll-end",
    label: "Latest message",
    description: "Jump to the latest message",
  },
] as const;

export type CodexMicroActionDefinition = (typeof CODEX_MICRO_ACTION_CATALOG)[number];
export type CodexMicroActionId = CodexMicroActionDefinition["id"];
export type CodexMicroAgentKeyMode = "recent-chats" | "priority-chats" | "custom-assignments";
export type CodexMicroKnobMode = "reasoning-only" | "conversation-scrolling";
export type CodexMicroBottomButtonMode = "wide-voice" | "split-buttons";

export const CODEX_MICRO_CONFIGURATION_VERSION = 3 as const;
export const CODEX_MICRO_DEFAULT_AGENT_KEY_MODE: CodexMicroAgentKeyMode = "priority-chats";
export const CODEX_MICRO_DEFAULT_KNOB_MODE: CodexMicroKnobMode = "reasoning-only";
export const CODEX_MICRO_DEFAULT_BOTTOM_BUTTON_MODE: CodexMicroBottomButtonMode = "wide-voice";

export interface CodexMicroConfigurationV2 {
  readonly version: 2;
  readonly actionByControl: Readonly<Record<CodexMicroControlId, CodexMicroActionId>>;
  readonly keycapByCommand: Readonly<Record<CodexMicroCommandKeyId, CodexMicroKeycapId>>;
  readonly agentKeyMode: CodexMicroAgentKeyMode;
  readonly knobMode: CodexMicroKnobMode;
  readonly bottomButtonMode: CodexMicroBottomButtonMode;
}

export interface CodexMicroConfigurationV3 {
  readonly version: typeof CODEX_MICRO_CONFIGURATION_VERSION;
  readonly actionByControl: Readonly<Record<CodexMicroControlId, CodexMicroActionId>>;
  readonly keycapByCommand: Readonly<Record<CodexMicroCommandKeyId, CodexMicroKeycapId>>;
  readonly agentKeyMode: CodexMicroAgentKeyMode;
  readonly knobMode: CodexMicroKnobMode;
  readonly bottomButtonMode: CodexMicroBottomButtonMode;
  readonly colorByAgentLightState: CodexMicroAgentLightColorMap;
}

export type CodexMicroConfiguration = CodexMicroConfigurationV3;

export const CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL: Readonly<
  Record<CodexMicroControlId, CodexMicroActionId>
> = {
  "agent-1": "jump-to-thread-1",
  "agent-2": "jump-to-thread-2",
  "agent-3": "jump-to-thread-3",
  "agent-4": "jump-to-thread-4",
  "agent-5": "jump-to-thread-5",
  "agent-6": "jump-to-thread-6",
  "command-1": "open-command-palette",
  "command-2": "approve-current-action",
  "command-3": "reject-current-action",
  "command-4": "start-new-thread",
  "command-5": "toggle-terminal",
  "command-6": "toggle-right-panel",
  "command-7": "toggle-diff",
  "joystick-up": "previous-thread",
  "joystick-right": "navigate-forward",
  "joystick-down": "next-thread",
  "joystick-left": "navigate-back",
  "dial-press": "toggle-model-picker",
  "dial-clockwise": "reasoning-increase",
  "dial-counterclockwise": "reasoning-decrease",
};

const CODEX_MICRO_V1_DEFAULT_KEYCAP_BY_COMMAND: Readonly<
  Record<CodexMicroCommandKeyId, CodexMicroKeycapId>
> = {
  "command-1": "fast",
  "command-2": "approve",
  "command-3": "reject",
  "command-4": "fork",
  "command-5": "voice",
  "command-6": "apps",
  "command-7": "codex",
};

export const CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND: Readonly<
  Record<CodexMicroCommandKeyId, CodexMicroKeycapId>
> = {
  "command-1": "none",
  "command-2": "none",
  "command-3": "none",
  "command-4": "none",
  "command-5": "none",
  "command-6": "none",
  "command-7": "none",
};

export const CODEX_MICRO_DEFAULT_CONFIGURATION: CodexMicroConfiguration = {
  version: CODEX_MICRO_CONFIGURATION_VERSION,
  actionByControl: CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL,
  keycapByCommand: CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND,
  agentKeyMode: CODEX_MICRO_DEFAULT_AGENT_KEY_MODE,
  knobMode: CODEX_MICRO_DEFAULT_KNOB_MODE,
  bottomButtonMode: CODEX_MICRO_DEFAULT_BOTTOM_BUTTON_MODE,
  colorByAgentLightState: CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
};

const ACTION_IDS: ReadonlySet<string> = new Set(
  CODEX_MICRO_ACTION_CATALOG.map((action) => action.id),
);
const KEYCAP_IDS: ReadonlySet<string> = new Set([
  "none",
  "voice",
  ...CODEX_MICRO_KEYCAP_CATALOG.map((keycap) => keycap.id),
]);

function asRecord(value: unknown): Readonly<Record<string, unknown>> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Readonly<Record<string, unknown>>;
}

export function isCodexMicroActionId(value: unknown): value is CodexMicroActionId {
  return typeof value === "string" && ACTION_IDS.has(value);
}

export function isCodexMicroKeycapId(value: unknown): value is CodexMicroKeycapId {
  return typeof value === "string" && KEYCAP_IDS.has(value);
}

export function isCodexMicroAgentKeyMode(value: unknown): value is CodexMicroAgentKeyMode {
  return value === "recent-chats" || value === "priority-chats" || value === "custom-assignments";
}

export function isCodexMicroKnobMode(value: unknown): value is CodexMicroKnobMode {
  return value === "reasoning-only" || value === "conversation-scrolling";
}

export function isCodexMicroBottomButtonMode(value: unknown): value is CodexMicroBottomButtonMode {
  return value === "wide-voice" || value === "split-buttons";
}

function hasUntouchedV1DefaultKeycaps(
  source: Readonly<Record<string, unknown>> | undefined,
  sourceKeycaps: Readonly<Record<string, unknown>> | undefined,
): boolean {
  return (
    source?.version === 1 &&
    sourceKeycaps !== undefined &&
    CODEX_MICRO_COMMAND_KEYS.every(
      (commandId) =>
        sourceKeycaps[commandId] === CODEX_MICRO_V1_DEFAULT_KEYCAP_BY_COMMAND[commandId],
    )
  );
}

/** Normalizes untrusted persisted data to the latest complete configuration. */
export function normalizeCodexMicroConfiguration(value: unknown): CodexMicroConfiguration {
  const source = asRecord(value);
  const sourceActions = asRecord(source?.actionByControl);
  const sourceKeycaps = asRecord(source?.keycapByCommand);
  const sourceColors = asRecord(source?.colorByAgentLightState);
  const actionByControl = { ...CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL };
  const keycapByCommand = { ...CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND };
  const colorByAgentLightState = { ...CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS };

  for (const controlId of CODEX_MICRO_CONTROLS) {
    const actionId = sourceActions?.[controlId];
    if (isCodexMicroActionId(actionId)) actionByControl[controlId] = actionId;
  }
  if (!hasUntouchedV1DefaultKeycaps(source, sourceKeycaps)) {
    for (const commandId of CODEX_MICRO_COMMAND_KEYS) {
      const keycapId = sourceKeycaps?.[commandId];
      if (isCodexMicroKeycapId(keycapId)) keycapByCommand[commandId] = keycapId;
    }
  }
  for (const state of CODEX_MICRO_CONFIGURABLE_AGENT_LIGHT_STATES) {
    const color = normalizeCodexMicroAgentLightColor(sourceColors?.[state]);
    if (color) colorByAgentLightState[state] = color;
  }

  return {
    version: CODEX_MICRO_CONFIGURATION_VERSION,
    actionByControl,
    keycapByCommand,
    agentKeyMode: isCodexMicroAgentKeyMode(source?.agentKeyMode)
      ? source.agentKeyMode
      : CODEX_MICRO_DEFAULT_AGENT_KEY_MODE,
    knobMode: isCodexMicroKnobMode(source?.knobMode)
      ? source.knobMode
      : CODEX_MICRO_DEFAULT_KNOB_MODE,
    bottomButtonMode: isCodexMicroBottomButtonMode(source?.bottomButtonMode)
      ? source.bottomButtonMode
      : CODEX_MICRO_DEFAULT_BOTTOM_BUTTON_MODE,
    colorByAgentLightState,
  };
}

export function setCodexMicroControlAction(
  configuration: unknown,
  controlId: CodexMicroControlId,
  actionId: CodexMicroActionId,
): CodexMicroConfiguration {
  const current = normalizeCodexMicroConfiguration(configuration);
  return {
    ...current,
    actionByControl: { ...current.actionByControl, [controlId]: actionId },
  };
}

export function resetCodexMicroControlAction(
  configuration: unknown,
  controlId: CodexMicroControlId,
): CodexMicroConfiguration {
  return setCodexMicroControlAction(
    configuration,
    controlId,
    CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL[controlId],
  );
}

export function setCodexMicroCommandKeycap(
  configuration: unknown,
  commandId: CodexMicroCommandKeyId,
  keycapId: CodexMicroKeycapId,
): CodexMicroConfiguration {
  const current = normalizeCodexMicroConfiguration(configuration);
  return {
    ...current,
    keycapByCommand: { ...current.keycapByCommand, [commandId]: keycapId },
  };
}

export function resetCodexMicroCommandKeycap(
  configuration: unknown,
  commandId: CodexMicroCommandKeyId,
): CodexMicroConfiguration {
  return setCodexMicroCommandKeycap(
    configuration,
    commandId,
    CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND[commandId],
  );
}

export function setCodexMicroCommandAssignment(
  configuration: unknown,
  commandId: CodexMicroCommandKeyId,
  keycapId: CodexMicroKeycapId,
  actionId: CodexMicroActionId,
): CodexMicroConfiguration {
  const current = normalizeCodexMicroConfiguration(configuration);
  return {
    ...current,
    actionByControl: { ...current.actionByControl, [commandId]: actionId },
    keycapByCommand: { ...current.keycapByCommand, [commandId]: keycapId },
  };
}

export function setCodexMicroAgentKeyMode(
  configuration: unknown,
  agentKeyMode: CodexMicroAgentKeyMode,
): CodexMicroConfiguration {
  return {
    ...normalizeCodexMicroConfiguration(configuration),
    agentKeyMode,
  };
}

export function setCodexMicroKnobMode(
  configuration: unknown,
  knobMode: CodexMicroKnobMode,
): CodexMicroConfiguration {
  return {
    ...normalizeCodexMicroConfiguration(configuration),
    knobMode,
  };
}

export function resolveCodexMicroKnobAction(
  knobMode: CodexMicroKnobMode,
  controlId: CodexMicroDialControlId,
): CodexMicroActionId {
  if (knobMode === "reasoning-only") {
    if (controlId === "dial-clockwise") return "reasoning-increase";
    if (controlId === "dial-counterclockwise") return "reasoning-decrease";
    return "toggle-model-picker";
  }
  if (controlId === "dial-clockwise") return "conversation-scroll-down";
  if (controlId === "dial-counterclockwise") return "conversation-scroll-up";
  return "conversation-scroll-end";
}

export function resolveCodexMicroControlAction(
  configuration: CodexMicroConfiguration,
  controlId: CodexMicroControlId,
): CodexMicroActionId {
  if (configuration.agentKeyMode !== "custom-assignments") {
    switch (controlId) {
      case "agent-1":
      case "agent-2":
      case "agent-3":
      case "agent-4":
      case "agent-5":
      case "agent-6":
        return CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL[controlId];
    }
  }
  switch (controlId) {
    case "dial-press":
    case "dial-clockwise":
    case "dial-counterclockwise":
      return resolveCodexMicroKnobAction(configuration.knobMode, controlId);
    default:
      return configuration.actionByControl[controlId];
  }
}

export function setCodexMicroBottomButtonMode(
  configuration: unknown,
  bottomButtonMode: CodexMicroBottomButtonMode,
): CodexMicroConfiguration {
  return {
    ...normalizeCodexMicroConfiguration(configuration),
    bottomButtonMode,
  };
}

export function setCodexMicroAgentLightColor(
  configuration: unknown,
  state: CodexMicroConfigurableAgentLightState,
  color: string,
): CodexMicroConfiguration {
  const current = normalizeCodexMicroConfiguration(configuration);
  const normalizedColor = normalizeCodexMicroAgentLightColor(color);
  if (!normalizedColor) return current;
  return {
    ...current,
    colorByAgentLightState: {
      ...current.colorByAgentLightState,
      [state]: normalizedColor,
    },
  };
}

export function resetCodexMicroAgentLightColor(
  configuration: unknown,
  state: CodexMicroConfigurableAgentLightState,
): CodexMicroConfiguration {
  return setCodexMicroAgentLightColor(
    configuration,
    state,
    CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS[state],
  );
}

export function resetCodexMicroAgentLightColors(configuration: unknown): CodexMicroConfiguration {
  return {
    ...normalizeCodexMicroConfiguration(configuration),
    colorByAgentLightState: { ...CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS },
  };
}

function createDefaultCodexMicroConfiguration(): CodexMicroConfiguration {
  return {
    ...CODEX_MICRO_DEFAULT_CONFIGURATION,
    actionByControl: { ...CODEX_MICRO_DEFAULT_ACTION_BY_CONTROL },
    keycapByCommand: { ...CODEX_MICRO_DEFAULT_KEYCAP_BY_COMMAND },
    colorByAgentLightState: { ...CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS },
  };
}

export function resetCodexMicroLayout(configuration: unknown): CodexMicroConfiguration {
  const current = normalizeCodexMicroConfiguration(configuration);
  return {
    ...createDefaultCodexMicroConfiguration(),
    colorByAgentLightState: { ...current.colorByAgentLightState },
  };
}

export function resetCodexMicroConfiguration(): CodexMicroConfiguration {
  return createDefaultCodexMicroConfiguration();
}
