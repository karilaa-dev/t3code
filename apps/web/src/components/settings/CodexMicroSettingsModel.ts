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

export type CodexMicroAgentKeyId = (typeof CODEX_MICRO_AGENT_KEYS)[number];
export type CodexMicroCommandKeyId = (typeof CODEX_MICRO_COMMAND_KEYS)[number];
export type CodexMicroControlId =
  | CodexMicroAgentKeyId
  | CodexMicroCommandKeyId
  | (typeof CODEX_MICRO_DIRECTION_CONTROLS)[number]
  | (typeof CODEX_MICRO_DIAL_CONTROLS)[number];

export type CodexMicroConnectionState =
  | "unsupported"
  | "disconnected"
  | "connecting"
  | "connected"
  | "error";

export type CodexMicroProtocolState = "idle" | "checking" | "ready" | "incompatible";
export type CodexMicroLedEffect = "solid" | "breath";
export type CodexMicroDiagnosticKind = "info" | "input" | "output" | "warning" | "error";
export type CodexMicroInputMonitoringState = "not-verified" | "ready" | "needs-attention";
export type CodexMicroAutoDimMinutes = 0 | 1 | 3 | 5 | 10;
export type CodexMicroDialMode = "composer-navigation" | "reasoning-only";
export type CodexMicroAgentSource = "priority-chats" | "recent-chats";
export type CodexMicroDirection = "up" | "right" | "down" | "left";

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
  readonly selectedAgentKey?: CodexMicroAgentKeyId;
  readonly ledEffect?: CodexMicroLedEffect;
  readonly ledStates?: ReadonlyArray<CodexMicroLedState>;
  readonly ledsAutoDimmed?: boolean;
  readonly ledPresets?: ReadonlyArray<CodexMicroLedPreset>;
  readonly diagnostics?: ReadonlyArray<CodexMicroDiagnosticEntry>;
  readonly onConnect?: () => void;
  readonly onChooseAnotherDevice?: () => void;
  readonly onDisconnect?: () => void;
  readonly onOpenInputMonitoringSettings?: () => void;
  readonly onBrightnessChange?: (brightness: number) => void;
  readonly onAutoDimChange?: (minutes: CodexMicroAutoDimMinutes) => void;
  readonly onSelectAgentKey?: (keyId: CodexMicroAgentKeyId) => void;
  readonly onLedEffectChange?: (effect: CodexMicroLedEffect) => void;
  readonly onApplyPreset?: (preset: CodexMicroLedPreset, keyId: CodexMicroAgentKeyId) => void;
  readonly onApplyPresetToAll?: (preset: CodexMicroLedPreset) => void;
  readonly onApplyBoardPreview?: () => void;
  readonly onAllOff?: () => void;
  readonly onClearDiagnostics?: () => void;
}

export const CODEX_MICRO_LED_PRESETS: ReadonlyArray<CodexMicroLedPreset> = [
  {
    id: "idle",
    label: "Idle",
    description: "Available",
    color: "#ffffff",
    brightness: 100,
  },
  {
    id: "thinking",
    label: "Thinking",
    description: "Working",
    color: "#3b82f6",
    brightness: 100,
  },
  {
    id: "complete",
    label: "Complete",
    description: "Finished",
    color: "#22c55e",
    brightness: 100,
  },
  {
    id: "input",
    label: "Needs input",
    description: "Waiting",
    color: "#f59e0b",
    brightness: 100,
  },
  {
    id: "error",
    label: "Error",
    description: "Attention",
    color: "#ef4444",
    brightness: 100,
  },
  {
    id: "off",
    label: "Unassigned",
    description: "LED off",
    color: "#000000",
    brightness: 0,
  },
];
