import {
  CODEX_MICRO_AGENT_LIGHT_CATALOG,
  CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
  type CodexMicroAgentLightColorMap,
  type CodexMicroConfigurableAgentLightState,
} from "../../codex-micro/agentLightCatalog";
import type {
  CodexMicroActionId,
  CodexMicroAgentKeyId,
  CodexMicroAgentKeyMode,
  CodexMicroBottomButtonMode,
  CodexMicroCommandKeyId,
  CodexMicroConfiguration,
  CodexMicroControlId,
  CodexMicroKeycapId,
  CodexMicroKnobMode,
} from "../../codex-micro/configuration";

export {
  CODEX_MICRO_AGENT_KEYS,
  CODEX_MICRO_COMMAND_KEYS,
  CODEX_MICRO_CONTROLS,
  CODEX_MICRO_DIAL_CONTROLS,
  CODEX_MICRO_DIRECTION_CONTROLS,
} from "../../codex-micro/configuration";
export type {
  CodexMicroActionDefinition,
  CodexMicroActionId,
  CodexMicroAgentKeyId,
  CodexMicroAgentKeyMode,
  CodexMicroBottomButtonMode,
  CodexMicroCommandKeyId,
  CodexMicroConfiguration,
  CodexMicroConfigurationV2,
  CodexMicroConfigurationV3,
  CodexMicroControlId,
  CodexMicroDialControlId,
  CodexMicroDirection,
  CodexMicroDirectionControlId,
  CodexMicroKeycap,
  CodexMicroKeycapId,
  CodexMicroKnobMode,
} from "../../codex-micro/configuration";
export type {
  CodexMicroAgentLightColorMap,
  CodexMicroConfigurableAgentLightState,
} from "../../codex-micro/agentLightCatalog";

export type CodexMicroConnectionState =
  | "unsupported"
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export type CodexMicroProtocolState = "idle" | "checking" | "ready" | "incompatible";
export type CodexMicroConnectionTransport = "direct" | "extension";
export type CodexMicroLedEffect =
  | "off"
  | "solid"
  | "snake"
  | "rainbow"
  | "breath"
  | "gradient"
  | "shallow-breath";
export type CodexMicroLedTarget = "agent-keys" | "underglow";
export type CodexMicroDiagnosticKind = "info" | "input" | "output" | "warning" | "error";
export type CodexMicroInputMonitoringState = "not-verified" | "ready" | "needs-attention";
export type CodexMicroAutoDimMinutes = 0 | 1 | 3 | 5 | 10;

export interface CodexMicroLedPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly color: string;
  readonly brightness: number;
}

export interface CodexMicroLedState {
  readonly keyId: CodexMicroAgentKeyId;
  readonly color: string;
  readonly brightness: number;
  readonly effect: CodexMicroLedEffect;
}

export interface CodexMicroZoneState {
  readonly color: string;
  readonly brightness: number;
  readonly effect: CodexMicroLedEffect;
}

export interface CodexMicroLedTestSelection {
  readonly target: CodexMicroLedTarget;
  readonly color: string;
  readonly effect: CodexMicroLedEffect;
}

export interface CodexMicroDiagnosticEntry {
  readonly id: string;
  readonly timestamp: string | number | Date;
  readonly kind: CodexMicroDiagnosticKind;
  readonly message: string;
  readonly detail?: string;
}

export interface CodexMicroDeviceSummary {
  readonly productName: string;
  readonly vendorId: number;
  readonly productId: number;
  readonly reportId: number;
  readonly reportSize: number;
  readonly protocolVersion?: string;
  readonly deviceStatus?: string;
  readonly batteryPercentage?: number;
  readonly charging?: boolean;
  readonly profile?: string;
  readonly layer?: string | number;
}

export interface CodexMicroSettingsProps {
  readonly connectionState?: CodexMicroConnectionState;
  readonly connectionTransport?: CodexMicroConnectionTransport;
  readonly protocolState?: CodexMicroProtocolState;
  readonly device?: CodexMicroDeviceSummary;
  readonly errorMessage?: string;
  readonly grantedDeviceCount?: number;
  readonly keepConnected?: boolean;
  readonly inputMonitoringState?: CodexMicroInputMonitoringState;
  readonly brightness?: number;
  readonly autoDimMinutes?: CodexMicroAutoDimMinutes;
  readonly pressedControls?: ReadonlySet<CodexMicroControlId> | ReadonlyArray<CodexMicroControlId>;
  readonly lastAction?: string;
  readonly lastActionAt?: string | number | Date;
  readonly ledEffect?: CodexMicroLedEffect;
  readonly ledTarget?: CodexMicroLedTarget;
  readonly ledStates?: ReadonlyArray<CodexMicroLedState>;
  readonly underglowState?: CodexMicroZoneState;
  readonly ledsAutoDimmed?: boolean;
  readonly ledPresets?: ReadonlyArray<CodexMicroLedPreset>;
  readonly diagnostics?: ReadonlyArray<CodexMicroDiagnosticEntry>;
  readonly configuration?: CodexMicroConfiguration;
  readonly setControlAction?: (
    controlId: CodexMicroControlId,
    actionId: CodexMicroActionId,
  ) => void;
  readonly setCommandAssignment?: (
    commandId: CodexMicroCommandKeyId,
    keycapId: CodexMicroKeycapId,
    actionId: CodexMicroActionId,
  ) => void;
  readonly setAgentKeyMode?: (mode: CodexMicroAgentKeyMode) => void;
  readonly setKnobMode?: (mode: CodexMicroKnobMode) => void;
  readonly setBottomButtonMode?: (mode: CodexMicroBottomButtonMode) => void;
  readonly setAgentLightColor?: (
    state: CodexMicroConfigurableAgentLightState,
    color: string,
  ) => void;
  readonly resetAgentLightColor?: (state: CodexMicroConfigurableAgentLightState) => void;
  readonly resetAgentLightColors?: () => void;
  readonly resetConfiguration?: () => void;
  readonly onConnect?: () => void;
  readonly onChooseAnotherDevice?: () => void;
  readonly onDisconnect?: () => void;
  readonly onOpenInputMonitoringSettings?: () => void;
  readonly onBrightnessChange?: (brightness: number) => void;
  readonly onAutoDimChange?: (minutes: CodexMicroAutoDimMinutes) => void;
  readonly onLedEffectChange?: (effect: CodexMicroLedEffect) => void;
  readonly onLedTargetChange?: (target: CodexMicroLedTarget) => void;
  readonly onApplyPreset?: (preset: CodexMicroLedPreset, keyId: CodexMicroAgentKeyId) => void;
  readonly onApplyLedTest?: (selection: CodexMicroLedTestSelection) => void;
  readonly onApplyBoardPreview?: (effect: CodexMicroLedEffect) => void;
  readonly onAllOff?: () => void;
  readonly onClearDiagnostics?: () => void;
}

const CODEX_MICRO_LED_EFFECT_LABELS = {
  off: "Off",
  solid: "Solid",
  snake: "Snake",
  rainbow: "Rainbow",
  breath: "Breathe",
  gradient: "Gradient",
  "shallow-breath": "Shallow breath",
} as const satisfies Readonly<Record<CodexMicroLedEffect, string>>;

const CODEX_MICRO_LED_TARGET_LABELS = {
  "agent-keys": "Agent keys",
  underglow: "Underglow",
} as const satisfies Readonly<Record<CodexMicroLedTarget, string>>;

const CODEX_MICRO_AUTO_DIM_LABELS = {
  0: "Off",
  1: "1 minute",
  3: "3 minutes",
  5: "5 minutes",
  10: "10 minutes",
} as const satisfies Readonly<Record<CodexMicroAutoDimMinutes, string>>;

export function codexMicroLedEffectLabel(effect: CodexMicroLedEffect): string {
  return CODEX_MICRO_LED_EFFECT_LABELS[effect];
}

export function codexMicroLedTargetLabel(target: CodexMicroLedTarget): string {
  return CODEX_MICRO_LED_TARGET_LABELS[target];
}

export function codexMicroAutoDimLabel(minutes: CodexMicroAutoDimMinutes): string {
  return CODEX_MICRO_AUTO_DIM_LABELS[minutes];
}

export function resolveCodexMicroLedPresets(
  colors: CodexMicroAgentLightColorMap,
): ReadonlyArray<CodexMicroLedPreset> {
  return [
    ...CODEX_MICRO_AGENT_LIGHT_CATALOG.map((definition) => ({
      id: definition.id,
      label: definition.label,
      description: definition.description,
      color: colors[definition.id],
      brightness: definition.brightness,
    })),
    {
      id: "off",
      label: "Unassigned",
      description: "LED off",
      color: "#000000",
      brightness: 0,
    },
  ];
}

export const CODEX_MICRO_LED_PRESETS = resolveCodexMicroLedPresets(
  CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
);
