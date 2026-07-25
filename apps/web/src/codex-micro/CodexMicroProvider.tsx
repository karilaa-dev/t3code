import * as Schema from "effect/Schema";
import * as SchemaGetter from "effect/SchemaGetter";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  CODEX_MICRO_REPORT_BODY_BYTES,
  CODEX_MICRO_REPORT_ID,
  CodexMicroClient,
  CodexMicroError,
  CodexMicroLightingSnapshotWriter,
  chooseCodexMicro,
  connectCodexMicro,
  connectGrantedCodexMicro,
  getDefaultWebHidEnvironment,
  getGrantedCodexMicroDevices,
  type CodexMicroClientHandlers,
  type CodexMicroControlEvent,
  type CodexMicroDiagnostic,
  type CodexMicroLightUpdate,
  type CodexMicroLightingSnapshot,
  type CodexMicroParsedMessage,
  type CodexMicroRawReport,
  type HidConnectionListener,
} from ".";
import { dispatchCodexMicroAction } from "./actionBus";
import { subscribeCodexMicroComposerNavigation } from "./composerNavigationLighting";
import { CodexMicroExtensionBridge, type CodexMicroRuntimeClient } from "./extensionBridge";
import type { CodexMicroConfigurableAgentLightState } from "./agentLightCatalog";
import {
  CODEX_MICRO_DEFAULT_CONFIGURATION,
  normalizeCodexMicroConfiguration,
  resetCodexMicroAgentLightColor,
  resetCodexMicroAgentLightColors,
  resetCodexMicroLayout,
  resolveCodexMicroControlAction,
  setCodexMicroAgentKeyMode,
  setCodexMicroAgentLightColor,
  setCodexMicroBottomButtonMode,
  setCodexMicroCommandAssignment,
  setCodexMicroControlAction,
  setCodexMicroKnobMode,
  type CodexMicroActionId,
  type CodexMicroAgentKeyMode,
  type CodexMicroBottomButtonMode,
  type CodexMicroCommandKeyId,
  type CodexMicroConfiguration,
  type CodexMicroControlId,
  type CodexMicroKeycapId,
  type CodexMicroKnobMode,
} from "./configuration";
import {
  CODEX_MICRO_AGENT_LIGHT_PRESETS,
  CODEX_MICRO_OFF_AGENT_LIGHT_BOARD,
  resolveCodexMicroAgentLightPresets,
  type CodexMicroAgentLightBoard,
} from "./lighting";
import { useLocalStorage } from "../hooks/useLocalStorage";
import {
  AutoDimOperationGate,
  DIAL_DIRECTION_CONTROLS,
  DIAL_DIRECTION_HOLD_MS,
  autoDimDelayMs,
  buildCodexMicroLightUpdate,
  buildCodexMicroRgbZone,
  codexMicroControlWakesLighting,
  hasVisibleLedPreview,
  inputMonitoringStateAfterError,
  isRetriableCodexMicroConnectionError,
  isSensitiveDiagnosticKey,
  nextPressedControls,
  normalizeBrightness,
  retryDelayMs,
  resolveCodexMicroControlId,
  resolveCodexMicroControlTrigger,
} from "../components/settings/CodexMicroSettingsController.logic";
import {
  CODEX_MICRO_AGENT_KEYS,
  CODEX_MICRO_DIRECTION_CONTROLS,
  CODEX_MICRO_LED_PRESETS,
  codexMicroLedEffectLabel,
  codexMicroLedTargetLabel,
  resolveCodexMicroLedPresets,
  type CodexMicroAgentKeyId,
  type CodexMicroAutoDimMinutes,
  type CodexMicroConnectionState,
  type CodexMicroDeviceSummary,
  type CodexMicroDiagnosticEntry,
  type CodexMicroDiagnosticKind,
  type CodexMicroInputMonitoringState,
  type CodexMicroLedEffect,
  type CodexMicroLedTestSelection,
  type CodexMicroLedTarget,
  type CodexMicroLedPreset,
  type CodexMicroLedState,
  type CodexMicroProtocolState,
  type CodexMicroSettingsProps,
  type CodexMicroZoneState,
} from "../components/settings/CodexMicroSettingsModel";

const MAX_DIAGNOSTIC_ENTRIES = 100;
const MAX_DIAGNOSTIC_DETAIL_CHARACTERS = 4_096;
const BRIGHTNESS_COMMIT_DELAY_MS = 120;
const OPERATIONAL_RETRY_DELAYS_MS = [500, 1_500, 5_000] as const;
const RECONNECT_RETRY_DELAYS_MS = [1_000, 3_000, 10_000, 30_000] as const;
const KEEP_CONNECTED_STORAGE_KEY = "t3code:codex-micro:keep-connected:v1";
export const CODEX_MICRO_CONFIGURATION_STORAGE_KEY = "t3code:codex-micro:configuration:v1";
export const CODEX_MICRO_SELECTION_FLASH_MS = 4_000;

type CodexMicroConnectionMode = "preferred" | "chooser" | "granted";

function getLedPreset(
  presets: ReadonlyArray<CodexMicroLedPreset>,
  id: string,
): CodexMicroLedPreset {
  const preset = presets.find((candidate) => candidate.id === id);
  if (!preset) throw new Error(`Missing Codex Micro LED preset: ${id}`);
  return preset;
}

const OFF_LED_PRESET = getLedPreset(CODEX_MICRO_LED_PRESETS, "off");
const OFF_ZONE_STATE: CodexMicroZoneState = {
  color: "#000000",
  brightness: 0,
  effect: "off",
};

export interface CodexMicroLightingState {
  readonly agents: ReadonlyArray<CodexMicroLedState>;
  readonly keys: CodexMicroZoneState;
  readonly ambient: CodexMicroZoneState;
}

const CodexMicroConfigurationStorageSchema = Schema.Unknown.pipe(
  Schema.decode({
    decode: SchemaGetter.transform(normalizeCodexMicroConfiguration),
    encode: SchemaGetter.transform(normalizeCodexMicroConfiguration),
  }),
);

export interface CodexMicroContextValue extends CodexMicroSettingsProps {
  readonly configuration: CodexMicroConfiguration;
  readonly setControlAction: (controlId: CodexMicroControlId, actionId: CodexMicroActionId) => void;
  readonly setCommandAssignment: (
    commandId: CodexMicroCommandKeyId,
    keycapId: CodexMicroKeycapId,
    actionId: CodexMicroActionId,
  ) => void;
  readonly setAgentKeyMode: (mode: CodexMicroAgentKeyMode) => void;
  readonly setKnobMode: (mode: CodexMicroKnobMode) => void;
  readonly setBottomButtonMode: (mode: CodexMicroBottomButtonMode) => void;
  readonly setAgentLightColor: (
    state: CodexMicroConfigurableAgentLightState,
    color: string,
  ) => void;
  readonly resetAgentLightColor: (state: CodexMicroConfigurableAgentLightState) => void;
  readonly resetAgentLightColors: () => void;
  readonly setOperationalAgentKeyLights: (board: CodexMicroAgentLightBoard) => void;
  readonly clearManualLedPreview: () => void;
  readonly resetConfiguration: () => void;
}

export interface CodexMicroProviderProps {
  readonly children: ReactNode;
}

const CodexMicroContext = createContext<CodexMicroContextValue | undefined>(undefined);

export function useCodexMicro(): CodexMicroContextValue {
  const context = useContext(CodexMicroContext);
  if (!context) throw new Error("useCodexMicro must be used within CodexMicroProvider");
  return context;
}

function webHidCapabilityError(): CodexMicroError | undefined {
  const environment = getDefaultWebHidEnvironment();
  if (!environment.secureContext) {
    return new CodexMicroError(
      "insecure-context",
      "Codex Micro requires HTTPS or a localhost secure context",
    );
  }
  if (!environment.hid) {
    return new CodexMicroError("unsupported", "This browser does not support WebHID");
  }
  return undefined;
}

function diagnosticKind(level: CodexMicroDiagnostic["level"]): CodexMicroDiagnosticKind {
  switch (level) {
    case "error":
      return "error";
    case "warning":
      return "warning";
    default:
      return "info";
  }
}

function parsedMessageLabel(message: CodexMicroParsedMessage): string {
  switch (message.kind) {
    case "control":
      return "Parsed control message";
    case "response":
      return `RPC response ${String(message.response.id)}`;
    case "event":
      return `Protocol event ${message.event.method}`;
    case "unknown":
      return "Unknown protocol message";
  }
}

function connectCodexMicroForMode(
  mode: CodexMicroConnectionMode,
  handlers: CodexMicroClientHandlers,
): Promise<CodexMicroClient> {
  switch (mode) {
    case "chooser":
      return chooseCodexMicro(undefined, handlers);
    case "granted":
      return connectGrantedCodexMicro(undefined, handlers);
    case "preferred":
      return connectCodexMicro(undefined, handlers);
  }
}

function redactDiagnosticValue(value: unknown, depth = 0): unknown {
  if (depth > 8) return "[nested value omitted]";
  if (typeof value === "string") {
    return value
      .replace(/\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, "[redacted address]")
      .replace(
        /\b[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\b/gi,
        "[redacted UUID]",
      );
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactDiagnosticValue(item, depth + 1));
  }
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => {
        return [
          key,
          isSensitiveDiagnosticKey(key) ? "[redacted]" : redactDiagnosticValue(item, depth + 1),
        ];
      }),
    );
  }
  return value;
}

function safelyStringify(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  try {
    return JSON.stringify(redactDiagnosticValue(value))?.slice(0, MAX_DIAGNOSTIC_DETAIL_CHARACTERS);
  } catch {
    return String(value).slice(0, MAX_DIAGNOSTIC_DETAIL_CHARACTERS);
  }
}

function formatRawReport(report: CodexMicroRawReport): string {
  const declaredPayloadBytes = report.body[1] ?? 0;
  const header = Array.from(report.body.subarray(0, 2), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join(" ");
  if (report.direction === "input") {
    return `${header} · ${Math.min(declaredPayloadBytes, 61)} payload bytes redacted; see parsed message`;
  }
  const meaningfulBytes =
    report.body[0] === 2 && declaredPayloadBytes <= 61
      ? report.body.subarray(0, Math.min(report.body.byteLength, declaredPayloadBytes + 2))
      : report.body.subarray(0, Math.min(report.body.byteLength, 16));
  const hex = Array.from(meaningfulBytes, (byte) => byte.toString(16).padStart(2, "0")).join(" ");
  return meaningfulBytes.byteLength < report.body.byteLength ? `${hex} · padding omitted` : hex;
}

function probeVersion(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value !== "object" || value === null) return undefined;
  for (const key of ["version", "firmware", "firmwareVersion"] as const) {
    const candidate = (value as Record<string, unknown>)[key];
    if (typeof candidate === "string" || typeof candidate === "number") {
      return String(candidate);
    }
  }
  return undefined;
}

function connectionErrorMessage(error: unknown): string {
  if (error instanceof CodexMicroError) {
    switch (error.code) {
      case "insecure-context":
        return "Open T3 Code from HTTPS or localhost before connecting hardware.";
      case "unsupported":
        return "WebHID is unavailable in this browser. Use current Chrome on macOS.";
      case "permission-denied":
        return "Chrome has blocked this site from requesting Codex Micro. Allow HID device access for this site, then try Choose another device.";
      case "invalid-device":
        return "The selected device does not expose Codex Micro report ID 6 with 63-byte input and output reports.";
      case "open-failed":
        return "Codex Micro was granted but could not be opened. Allow Chrome in macOS Input Monitoring and close any other app using the device, then retry.";
      case "protected-report":
        return "Chrome opened Codex Micro but macOS blocked its vendor report. Allow Chrome in Input Monitoring, then reconnect.";
      case "disconnected":
        return "Codex Micro disconnected. Reconnect or power it on, then try again.";
      case "request-timeout":
        return "Codex Micro connected, but did not answer the protocol check.";
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : "An unexpected WebHID error occurred.";
}

function describeControl(event: CodexMicroControlEvent): string {
  switch (event.control) {
    case "agent":
      return `Agent Key ${event.index + 1} ${event.action === "press" ? "pressed" : "released"}`;
    case "command":
      return `Command Key ${event.index + 1} ${event.action === "press" ? "pressed" : "released"}`;
    case "joystick":
      return `Joystick ${event.direction} ${event.action === "press" ? "pressed" : "released"}`;
    case "dial":
      if (event.action === "clockwise") return "Dial turned clockwise";
      if (event.action === "counterclockwise") return "Dial turned counterclockwise";
      return `Dial ${event.action === "press" ? "pressed" : "released"}`;
  }
}

function lightUpdateFromState(
  id: CodexMicroLightUpdate["id"],
  state: CodexMicroLedState,
  globalBrightness: number,
): CodexMicroLightUpdate {
  return buildCodexMicroLightUpdate(
    id,
    state.color,
    state.brightness,
    state.effect,
    globalBrightness,
  );
}

export function lightingStateToSnapshot(
  state: CodexMicroLightingState,
  globalBrightness: number,
): CodexMicroLightingSnapshot {
  return {
    rgb: {
      keys: buildCodexMicroRgbZone(
        state.keys.color,
        state.keys.brightness,
        state.keys.effect,
        globalBrightness,
      ),
      ambient: buildCodexMicroRgbZone(
        state.ambient.color,
        state.ambient.brightness,
        state.ambient.effect,
        globalBrightness,
      ),
    },
    agents: state.agents.map((agent, index) =>
      lightUpdateFromState(index as CodexMicroLightUpdate["id"], agent, globalBrightness),
    ),
  };
}

export function ledTestSelectionToLightingState(
  current: CodexMicroLightingState,
  selection: CodexMicroLedTestSelection,
): CodexMicroLightingState {
  if (selection.target === "underglow") {
    return {
      ...current,
      keys: OFF_ZONE_STATE,
      ambient: {
        color: selection.color,
        brightness: 100,
        effect: selection.effect,
      },
    };
  }
  return {
    ...current,
    agents: CODEX_MICRO_AGENT_KEYS.map((keyId) => ({
      keyId,
      color: selection.color,
      brightness: 100,
      effect: selection.effect,
    })),
  };
}

function offLedStates(): ReadonlyArray<CodexMicroLedState> {
  return agentLightBoardToLedStates(CODEX_MICRO_OFF_AGENT_LIGHT_BOARD);
}

export function agentLightBoardToLedStates(
  board: CodexMicroAgentLightBoard,
  presets = CODEX_MICRO_AGENT_LIGHT_PRESETS,
): ReadonlyArray<CodexMicroLedState> {
  return CODEX_MICRO_AGENT_KEYS.map((keyId, index) => {
    const preset = presets[board.states[index] ?? "off"];
    return {
      keyId,
      color: preset.color,
      brightness: preset.brightness,
      effect: index === board.focusedIndex ? "breath" : "solid",
    };
  });
}

export function agentLightBoardToLightingState(
  board: CodexMicroAgentLightBoard,
  presets = CODEX_MICRO_AGENT_LIGHT_PRESETS,
  options: {
    readonly selectionChangedAt?: number;
    readonly now?: number;
    readonly composerNavigationOpen?: boolean;
  } = {},
): CodexMicroLightingState {
  if (options.composerNavigationOpen) {
    return {
      agents: CODEX_MICRO_AGENT_KEYS.map((keyId, index) => ({
        keyId,
        color: index === 0 ? presets.failed.color : "#000000",
        brightness: index === 0 ? presets.failed.brightness : 0,
        effect: index === 0 ? "solid" : "off",
      })),
      keys: OFF_ZONE_STATE,
      ambient: {
        color: presets.completed.color,
        brightness: presets.completed.brightness,
        effect: "snake",
      },
    };
  }

  const agents = agentLightBoardToLedStates(board, presets);
  const focusedState =
    board.focusedIndex === null ? "off" : (board.states[board.focusedIndex] ?? "off");
  const focusedPreset = presets[focusedState];
  const now = options.now ?? Date.now();
  const selectionFlashActive =
    board.focusedIndex !== null &&
    focusedState !== "off" &&
    options.selectionChangedAt !== undefined &&
    now - options.selectionChangedAt < CODEX_MICRO_SELECTION_FLASH_MS;

  if (selectionFlashActive) {
    const flash: CodexMicroZoneState = {
      color: focusedPreset.color,
      brightness: focusedPreset.brightness,
      effect: "solid",
    };
    return { agents, keys: flash, ambient: flash };
  }
  if (board.focusedIndex !== null && focusedState === "working") {
    return {
      agents,
      keys: OFF_ZONE_STATE,
      ambient: {
        color: presets.working.color,
        brightness: presets.working.brightness,
        effect: "snake",
      },
    };
  }
  return { agents, keys: OFF_ZONE_STATE, ambient: OFF_ZONE_STATE };
}

function ledStatesEqual(
  left: readonly CodexMicroLedState[],
  right: readonly CodexMicroLedState[],
): boolean {
  return (
    left.length === right.length &&
    left.every((state, index) => {
      const other = right[index];
      return (
        other !== undefined &&
        state.keyId === other.keyId &&
        state.color === other.color &&
        state.brightness === other.brightness &&
        state.effect === other.effect
      );
    })
  );
}

function zoneStatesEqual(left: CodexMicroZoneState, right: CodexMicroZoneState): boolean {
  return (
    left.color === right.color &&
    left.brightness === right.brightness &&
    left.effect === right.effect
  );
}

function lightingStatesEqual(
  left: CodexMicroLightingState,
  right: CodexMicroLightingState,
): boolean {
  return (
    ledStatesEqual(left.agents, right.agents) &&
    zoneStatesEqual(left.keys, right.keys) &&
    zoneStatesEqual(left.ambient, right.ambient)
  );
}

function hasVisibleLighting(state: CodexMicroLightingState, globalBrightness: number): boolean {
  return hasVisibleLedPreview([...state.agents, state.keys, state.ambient], globalBrightness);
}

function mergeLedStates(
  current: readonly CodexMicroLedState[],
  updates: readonly CodexMicroLedState[],
): ReadonlyArray<CodexMicroLedState> {
  const byKey = new Map(current.map((state) => [state.keyId, state]));
  for (const state of updates) byKey.set(state.keyId, state);
  return CODEX_MICRO_AGENT_KEYS.map(
    (keyId) => byKey.get(keyId) ?? ledState(keyId, OFF_LED_PRESET, "solid"),
  );
}

function offLightingState(): CodexMicroLightingState {
  return {
    agents: offLedStates(),
    keys: OFF_ZONE_STATE,
    ambient: OFF_ZONE_STATE,
  };
}

function errorDiagnosticDetail(error: unknown): string | undefined {
  if (!(error instanceof CodexMicroError)) return safelyStringify(error);
  return safelyStringify({
    code: error.code,
    ...error.details,
  });
}

function ledState(
  keyId: CodexMicroAgentKeyId,
  preset: CodexMicroLedPreset,
  effect: CodexMicroLedEffect,
): CodexMicroLedState {
  return {
    keyId,
    color: preset.color,
    brightness: preset.brightness,
    effect,
  };
}

export function CodexMicroProvider({ children }: CodexMicroProviderProps): ReactNode {
  const [keepConnected, setKeepConnected] = useLocalStorage(
    KEEP_CONNECTED_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  const [storedConfiguration, setStoredConfiguration] = useLocalStorage<unknown, unknown>(
    CODEX_MICRO_CONFIGURATION_STORAGE_KEY,
    CODEX_MICRO_DEFAULT_CONFIGURATION,
    CodexMicroConfigurationStorageSchema,
  );
  const configuration = useMemo(
    () => normalizeCodexMicroConfiguration(storedConfiguration),
    [storedConfiguration],
  );
  const agentLightPresets = useMemo(
    () => resolveCodexMicroAgentLightPresets(configuration.colorByAgentLightState),
    [configuration.colorByAgentLightState],
  );
  const ledPresets = useMemo(
    () => resolveCodexMicroLedPresets(configuration.colorByAgentLightState),
    [configuration.colorByAgentLightState],
  );
  const [connectionState, setConnectionState] = useState<CodexMicroConnectionState>(() =>
    webHidCapabilityError() ? "unsupported" : "disconnected",
  );
  const [connectionTransport, setConnectionTransport] = useState<"direct" | "extension">("direct");
  const [protocolState, setProtocolState] = useState<CodexMicroProtocolState>("idle");
  const [device, setDevice] = useState<CodexMicroDeviceSummary>();
  const [errorMessage, setErrorMessage] = useState<string>();
  const [grantedDeviceCount, setGrantedDeviceCount] = useState(0);
  const [inputMonitoringState, setInputMonitoringState] =
    useState<CodexMicroInputMonitoringState>("not-verified");
  const [brightness, setBrightness] = useState(100);
  const [autoDimMinutes, setAutoDimMinutes] = useState<CodexMicroAutoDimMinutes>(3);
  const [pressedControls, setPressedControls] = useState<ReadonlySet<CodexMicroControlId>>(
    () => new Set(),
  );
  const [lastAction, setLastAction] = useState<string>();
  const [lastActionAt, setLastActionAt] = useState<number>();
  const [ledEffect, setLedEffect] = useState<CodexMicroLedEffect>("solid");
  const [ledTarget, setLedTarget] = useState<CodexMicroLedTarget>("agent-keys");
  const [ledStates, setLedStates] = useState<ReadonlyArray<CodexMicroLedState>>(offLedStates);
  const [underglowState, setUnderglowState] = useState<CodexMicroZoneState>(OFF_ZONE_STATE);
  const [ledsAutoDimmed, setLedsAutoDimmed] = useState(false);
  const [diagnostics, setDiagnostics] = useState<ReadonlyArray<CodexMicroDiagnosticEntry>>([]);
  const clientRef = useRef<CodexMicroRuntimeClient | undefined>(undefined);
  const extensionBridgeRef = useRef<CodexMicroExtensionBridge | undefined>(undefined);
  const connectionInFlightRef = useRef(false);
  const protocolReadyRef = useRef(false);
  const mountedRef = useRef(true);
  const attemptRef = useRef(0);
  const diagnosticIdRef = useRef(0);
  const pressedControlsRef = useRef<ReadonlySet<CodexMicroControlId>>(new Set());
  const transientTimersRef = useRef(new Map<CodexMicroControlId, number>());
  const autoDimTimerRef = useRef<number | undefined>(undefined);
  const brightnessCommitTimerRef = useRef<number | undefined>(undefined);
  const operationalRetryTimerRef = useRef<number | undefined>(undefined);
  const operationalRetryAttemptRef = useRef(0);
  const reconnectTimerRef = useRef<number | undefined>(undefined);
  const reconnectAttemptRef = useRef(0);
  const ledStatesRef = useRef<ReadonlyArray<CodexMicroLedState>>(offLedStates());
  const lightingStateRef = useRef<CodexMicroLightingState>(offLightingState());
  const lightingWriterRef = useRef(new CodexMicroLightingSnapshotWriter());
  const brightnessRef = useRef(brightness);
  const autoDimMinutesRef = useRef<CodexMicroAutoDimMinutes>(autoDimMinutes);
  const previewActiveRef = useRef(false);
  const manualPreviewActiveRef = useRef(false);
  const manualPreviewVersionRef = useRef(0);
  const manualLedStatesRef = useRef<ReadonlyArray<CodexMicroLedState>>(offLedStates());
  const manualLightingStateRef = useRef<CodexMicroLightingState>(offLightingState());
  const operationalLedStatesRef = useRef<ReadonlyArray<CodexMicroLedState>>(
    agentLightBoardToLedStates(CODEX_MICRO_OFF_AGENT_LIGHT_BOARD),
  );
  const operationalLightingStateRef = useRef<CodexMicroLightingState>(offLightingState());
  const operationalBoardRef = useRef<CodexMicroAgentLightBoard>(CODEX_MICRO_OFF_AGENT_LIGHT_BOARD);
  const composerNavigationOpenRef = useRef(false);
  const selectionChangedAtRef = useRef<number | undefined>(undefined);
  const selectionFlashTimerRef = useRef<number | undefined>(undefined);
  const rebuildOperationalLightingRef = useRef<() => void>(() => undefined);
  const pendingOperationalLedStatesRef = useRef<ReadonlyArray<CodexMicroLedState> | undefined>(
    undefined,
  );
  const pendingOperationalLightingStateRef = useRef<CodexMicroLightingState | undefined>(undefined);
  const operationalWriteInFlightRef = useRef(false);
  const lastOperationalSignatureRef = useRef("");
  const flushOperationalLightsRef = useRef<() => void>(() => undefined);
  const isAutoDimmedRef = useRef(false);
  const autoDimGateRef = useRef(new AutoDimOperationGate());
  const previewBeforeDimRef = useRef<CodexMicroLightingState | undefined>(undefined);
  const resetAutoDimTimerRef = useRef<() => void>(() => undefined);
  const restoreAutoDimPreviewRef = useRef<() => void>(() => undefined);
  const reconnectRef = useRef<() => void>(() => undefined);
  const scheduleReconnectRef = useRef<() => void>(() => undefined);
  const handlersRef = useRef<CodexMicroClientHandlers>({});
  const keepConnectedRef = useRef(keepConnected);
  const configurationRef = useRef(configuration);
  configurationRef.current = configuration;

  const updateConfiguration = useCallback(
    (update: (current: unknown) => unknown) => {
      setStoredConfiguration((current: unknown) => {
        const next = update(current);
        extensionBridgeRef.current?.setConfiguration(normalizeCodexMicroConfiguration(next));
        return next;
      });
    },
    [setStoredConfiguration],
  );

  const setControlAction = useCallback(
    (controlId: CodexMicroControlId, actionId: CodexMicroActionId) => {
      updateConfiguration((current: unknown) =>
        setCodexMicroControlAction(current, controlId, actionId),
      );
    },
    [updateConfiguration],
  );

  const setCommandAssignment = useCallback(
    (
      commandId: CodexMicroCommandKeyId,
      keycapId: CodexMicroKeycapId,
      actionId: CodexMicroActionId,
    ) => {
      updateConfiguration((current: unknown) =>
        setCodexMicroCommandAssignment(current, commandId, keycapId, actionId),
      );
    },
    [updateConfiguration],
  );

  const setAgentKeyMode = useCallback(
    (mode: CodexMicroAgentKeyMode) => {
      updateConfiguration((current: unknown) => setCodexMicroAgentKeyMode(current, mode));
    },
    [updateConfiguration],
  );

  const setKnobMode = useCallback(
    (mode: CodexMicroKnobMode) => {
      updateConfiguration((current: unknown) => setCodexMicroKnobMode(current, mode));
    },
    [updateConfiguration],
  );

  const setBottomButtonMode = useCallback(
    (mode: CodexMicroBottomButtonMode) => {
      updateConfiguration((current: unknown) => setCodexMicroBottomButtonMode(current, mode));
    },
    [updateConfiguration],
  );

  const setAgentLightColor = useCallback(
    (state: CodexMicroConfigurableAgentLightState, color: string) => {
      updateConfiguration((current: unknown) =>
        setCodexMicroAgentLightColor(current, state, color),
      );
    },
    [updateConfiguration],
  );

  const resetAgentLightColor = useCallback(
    (state: CodexMicroConfigurableAgentLightState) => {
      updateConfiguration((current: unknown) => resetCodexMicroAgentLightColor(current, state));
    },
    [updateConfiguration],
  );

  const resetAgentLightColors = useCallback(() => {
    updateConfiguration((current: unknown) => resetCodexMicroAgentLightColors(current));
  }, [updateConfiguration]);

  const resetConfiguration = useCallback(() => {
    updateConfiguration((current: unknown) => resetCodexMicroLayout(current));
  }, [updateConfiguration]);

  const updateConnectionIntent = useCallback(
    (nextKeepConnected: boolean) => {
      keepConnectedRef.current = nextKeepConnected;
      setKeepConnected(nextKeepConnected);
    },
    [setKeepConnected],
  );

  const appendDiagnostic = useCallback(
    (kind: CodexMicroDiagnosticKind, message: string, detail?: string) => {
      if (!mountedRef.current) return;
      diagnosticIdRef.current += 1;
      const entry: CodexMicroDiagnosticEntry = {
        id: String(diagnosticIdRef.current),
        timestamp: Date.now(),
        kind,
        message,
        ...(detail === undefined ? {} : { detail }),
      };
      setDiagnostics((current) => [...current.slice(-(MAX_DIAGNOSTIC_ENTRIES - 1)), entry]);
    },
    [],
  );

  const commitDisplayedLighting = useCallback((state: CodexMicroLightingState) => {
    lightingStateRef.current = state;
    ledStatesRef.current = state.agents;
    setLedStates(state.agents);
    setUnderglowState(state.ambient);
  }, []);

  const writeLightingState = useCallback(
    (
      state: CodexMicroLightingState,
      options: {
        readonly force?: boolean;
        readonly forceRgb?: boolean;
        readonly forceAgents?: boolean;
      } = {},
    ): Promise<void> =>
      lightingWriterRef.current.write(
        lightingStateToSnapshot(state, brightnessRef.current),
        options,
      ),
    [],
  );

  const clearTransientTimers = useCallback(() => {
    for (const timer of transientTimersRef.current.values()) {
      window.clearTimeout(timer);
    }
    transientTimersRef.current.clear();
  }, []);

  const clearAutoDimTimer = useCallback(() => {
    if (autoDimTimerRef.current !== undefined) {
      window.clearTimeout(autoDimTimerRef.current);
      autoDimTimerRef.current = undefined;
    }
  }, []);

  const clearBrightnessCommitTimer = useCallback(() => {
    if (brightnessCommitTimerRef.current !== undefined) {
      window.clearTimeout(brightnessCommitTimerRef.current);
      brightnessCommitTimerRef.current = undefined;
    }
  }, []);

  const clearSelectionFlashTimer = useCallback(() => {
    if (selectionFlashTimerRef.current === undefined) return;
    window.clearTimeout(selectionFlashTimerRef.current);
    selectionFlashTimerRef.current = undefined;
  }, []);

  const clearOperationalRetryTimer = useCallback((resetAttempts = false) => {
    if (operationalRetryTimerRef.current !== undefined) {
      window.clearTimeout(operationalRetryTimerRef.current);
      operationalRetryTimerRef.current = undefined;
    }
    if (resetAttempts) operationalRetryAttemptRef.current = 0;
  }, []);

  const clearReconnectTimer = useCallback((resetAttempts = false) => {
    if (reconnectTimerRef.current !== undefined) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = undefined;
    }
    if (resetAttempts) reconnectAttemptRef.current = 0;
  }, []);

  const scheduleReconnect = useCallback(() => {
    if (
      !mountedRef.current ||
      !keepConnectedRef.current ||
      reconnectTimerRef.current !== undefined ||
      clientRef.current?.connected
    ) {
      return;
    }
    const delay = retryDelayMs(RECONNECT_RETRY_DELAYS_MS, reconnectAttemptRef.current);
    if (delay === undefined) return;
    reconnectAttemptRef.current += 1;
    reconnectTimerRef.current = window.setTimeout(() => {
      reconnectTimerRef.current = undefined;
      reconnectRef.current();
    }, delay);
  }, []);
  scheduleReconnectRef.current = scheduleReconnect;

  const refreshGrantedDevices = useCallback(async () => {
    const extensionSnapshot = extensionBridgeRef.current?.snapshot;
    if (extensionSnapshot) {
      setGrantedDeviceCount(extensionSnapshot.grantedDeviceCount);
      return;
    }
    if (webHidCapabilityError()) {
      setGrantedDeviceCount(0);
      return;
    }
    try {
      const granted = await getGrantedCodexMicroDevices();
      if (mountedRef.current) setGrantedDeviceCount(granted.length);
    } catch (error) {
      appendDiagnostic(
        "warning",
        "Could not check previously approved Codex Micro devices",
        errorDiagnosticDetail(error),
      );
    }
  }, [appendDiagnostic]);

  const handleControl = useCallback(
    (event: CodexMicroControlEvent) => {
      setInputMonitoringState("ready");
      const wakesLighting = codexMicroControlWakesLighting(event);
      if (wakesLighting) {
        if (isAutoDimmedRef.current) restoreAutoDimPreviewRef.current();
        else resetAutoDimTimerRef.current();
      }

      const description = describeControl(event);
      const id = resolveCodexMicroControlId(event);
      const trigger = resolveCodexMicroControlTrigger(event, pressedControlsRef.current);
      const isTransientDialDirection =
        id !== undefined &&
        event.control === "dial" &&
        event.action !== "press" &&
        event.action !== "release";

      if (id) {
        if (isTransientDialDirection) {
          for (const directionId of DIAL_DIRECTION_CONTROLS) {
            const timer = transientTimersRef.current.get(directionId);
            if (timer !== undefined) window.clearTimeout(timer);
            transientTimersRef.current.delete(directionId);
          }
        }

        const pressed = event.action !== "release";
        let nextPressed: ReadonlySet<CodexMicroControlId>;
        if (isTransientDialDirection) {
          nextPressed = nextPressedControls(
            pressedControlsRef.current,
            id,
            true,
            DIAL_DIRECTION_CONTROLS,
          );
        } else if (event.control === "joystick") {
          nextPressed = nextPressedControls(
            pressedControlsRef.current,
            id,
            pressed,
            CODEX_MICRO_DIRECTION_CONTROLS,
          );
        } else {
          nextPressed = nextPressedControls(pressedControlsRef.current, id, pressed);
        }
        pressedControlsRef.current = nextPressed;
        setPressedControls(nextPressed);

        if (isTransientDialDirection) {
          const timer = window.setTimeout(() => {
            transientTimersRef.current.delete(id);
            const next = new Set(pressedControlsRef.current);
            next.delete(id);
            pressedControlsRef.current = next;
            setPressedControls(next);
          }, DIAL_DIRECTION_HOLD_MS);
          transientTimersRef.current.set(id, timer);
        }
      }

      if (!trigger) {
        if (!id && event.action !== "release") {
          setLastAction(`${description} · unavailable`);
          setLastActionAt(Date.now());
          appendDiagnostic("warning", `${description} is unavailable`);
        }
        return;
      }

      const actionId = resolveCodexMicroControlAction(configurationRef.current, trigger);
      if (!protocolReadyRef.current) {
        setLastAction(`${description} · ${actionId} unavailable`);
        setLastActionAt(Date.now());
        appendDiagnostic(
          "warning",
          `${description} ignored before protocol compatibility was confirmed`,
          actionId,
        );
        return;
      }
      const result = dispatchCodexMicroAction(actionId);
      let status: string;
      let diagnosticMessage: string;
      switch (result) {
        case "suppressed":
          status = "paused while Codex Micro settings are open";
          diagnosticMessage = `${description} paused ${actionId}`;
          break;
        case "handled":
          status = "handled";
          diagnosticMessage = `${description} dispatched ${actionId}`;
          break;
        case "unhandled":
          status = "unavailable";
          diagnosticMessage = `${description} dispatched ${actionId}`;
          break;
      }
      setLastAction(`${description} · ${actionId} ${status}`);
      setLastActionAt(Date.now());
      appendDiagnostic(result === "unhandled" ? "warning" : "info", diagnosticMessage, status);
    },
    [appendDiagnostic],
  );

  const handleMessage = useCallback(
    (message: CodexMicroParsedMessage) => {
      appendDiagnostic(
        message.kind === "unknown" ? "warning" : "input",
        parsedMessageLabel(message),
        safelyStringify(message.raw),
      );
    },
    [appendDiagnostic],
  );

  const handleTransportDiagnostic = useCallback(
    (diagnostic: CodexMicroDiagnostic) => {
      appendDiagnostic(
        diagnosticKind(diagnostic.level),
        diagnostic.message,
        safelyStringify(diagnostic.details),
      );
    },
    [appendDiagnostic],
  );

  const handleRawReport = useCallback(
    (report: CodexMicroRawReport) => {
      appendDiagnostic(
        report.direction,
        `${report.direction === "input" ? "Received" : "Sent"} HID report ${report.reportId} · ${report.body.byteLength} B`,
        formatRawReport(report),
      );
    },
    [appendDiagnostic],
  );

  const handleUnexpectedDisconnect = useCallback(() => {
    attemptRef.current += 1;
    clientRef.current = undefined;
    lightingWriterRef.current.setTransport(undefined);
    protocolReadyRef.current = false;
    clearTransientTimers();
    clearAutoDimTimer();
    clearBrightnessCommitTimer();
    clearOperationalRetryTimer(true);
    clearReconnectTimer();
    previewActiveRef.current = false;
    manualPreviewActiveRef.current = false;
    manualPreviewVersionRef.current += 1;
    manualLedStatesRef.current = operationalLedStatesRef.current;
    manualLightingStateRef.current = operationalLightingStateRef.current;
    pendingOperationalLedStatesRef.current = operationalLedStatesRef.current;
    lastOperationalSignatureRef.current = "";
    isAutoDimmedRef.current = false;
    autoDimGateRef.current.invalidate();
    previewBeforeDimRef.current = undefined;
    commitDisplayedLighting(offLightingState());
    setLedsAutoDimmed(false);
    pressedControlsRef.current = new Set();
    setPressedControls(pressedControlsRef.current);
    setConnectionState("disconnected");
    setProtocolState("idle");
    setInputMonitoringState("not-verified");
    setDevice(undefined);
    setErrorMessage(
      keepConnectedRef.current
        ? "Codex Micro disconnected. Waiting for it to become available again."
        : "Codex Micro disconnected. Reconnect it, then click Connect device.",
    );
    appendDiagnostic("warning", "HID device disconnected");
    void refreshGrantedDevices();
    if (keepConnectedRef.current) scheduleReconnectRef.current();
  }, [
    appendDiagnostic,
    clearAutoDimTimer,
    clearBrightnessCommitTimer,
    clearOperationalRetryTimer,
    clearReconnectTimer,
    clearTransientTimers,
    commitDisplayedLighting,
    refreshGrantedDevices,
  ]);

  const closeSession = useCallback(
    async (options: { readonly turnOff: boolean; readonly resetUi: boolean }) => {
      attemptRef.current += 1;
      const client = clientRef.current;
      protocolReadyRef.current = false;
      clearTransientTimers();
      clearAutoDimTimer();
      clearBrightnessCommitTimer();
      clearOperationalRetryTimer(true);
      clearReconnectTimer(true);

      if (client) {
        if (options.turnOff && client.connected) {
          try {
            const turnedOff = await Promise.race([
              writeLightingState(offLightingState(), { force: true }).then(() => true),
              new Promise<false>((resolve) => {
                window.setTimeout(() => resolve(false), 250);
              }),
            ]);
            appendDiagnostic(
              turnedOff ? "output" : "warning",
              turnedOff
                ? "Turned all Codex Micro lighting zones off before closing"
                : "Timed out waiting for all-off acknowledgement before closing",
            );
          } catch (error) {
            appendDiagnostic(
              "warning",
              "Could not turn LEDs off before closing",
              errorDiagnosticDetail(error),
            );
          }
        }
        try {
          await client.close();
          appendDiagnostic("info", "HID session closed");
        } catch (error) {
          appendDiagnostic("error", "Failed to close HID session", errorDiagnosticDetail(error));
        }
      }
      clientRef.current = undefined;
      lightingWriterRef.current.setTransport(undefined);

      previewActiveRef.current = false;
      manualPreviewActiveRef.current = false;
      manualPreviewVersionRef.current += 1;
      manualLedStatesRef.current = operationalLedStatesRef.current;
      manualLightingStateRef.current = operationalLightingStateRef.current;
      manualLightingStateRef.current = operationalLightingStateRef.current;
      manualLightingStateRef.current = operationalLightingStateRef.current;
      pendingOperationalLedStatesRef.current = operationalLedStatesRef.current;
      pendingOperationalLightingStateRef.current = operationalLightingStateRef.current;
      lastOperationalSignatureRef.current = "";
      isAutoDimmedRef.current = false;
      autoDimGateRef.current.invalidate();
      previewBeforeDimRef.current = undefined;
      lightingStateRef.current = offLightingState();
      ledStatesRef.current = lightingStateRef.current.agents;
      if (options.resetUi && mountedRef.current) {
        commitDisplayedLighting(lightingStateRef.current);
        setLedsAutoDimmed(false);
        pressedControlsRef.current = new Set();
        setPressedControls(pressedControlsRef.current);
        setConnectionState("disconnected");
        setProtocolState("idle");
        setInputMonitoringState("not-verified");
        setDevice(undefined);
        setErrorMessage(undefined);
      }
    },
    [
      appendDiagnostic,
      clearAutoDimTimer,
      clearBrightnessCommitTimer,
      clearOperationalRetryTimer,
      clearReconnectTimer,
      clearTransientTimers,
      commitDisplayedLighting,
      writeLightingState,
    ],
  );

  const connectWithMode = useCallback(
    async (mode: CodexMicroConnectionMode) => {
      const extensionBridge = extensionBridgeRef.current;
      if (extensionBridge && mode === "chooser") {
        await extensionBridge.openSetup();
        return;
      }
      const capabilityError = extensionBridge ? undefined : webHidCapabilityError();
      if (capabilityError) {
        setConnectionState("unsupported");
        setErrorMessage(connectionErrorMessage(capabilityError));
        return;
      }
      if (connectionInFlightRef.current) return;
      connectionInFlightRef.current = true;

      try {
        if (clientRef.current) {
          await closeSession({ turnOff: !extensionBridge, resetUi: true });
        }
        const attempt = ++attemptRef.current;
        protocolReadyRef.current = false;
        setConnectionState("connecting");
        setProtocolState("idle");
        setInputMonitoringState("not-verified");
        setDevice(undefined);
        setLedsAutoDimmed(false);
        setErrorMessage(undefined);
        try {
          let client: CodexMicroRuntimeClient;
          if (extensionBridge) {
            setConnectionTransport("extension");
            extensionBridge.setHandlers(handlersRef.current);
            await extensionBridge.connect();
            client = extensionBridge.createClient();
          } else {
            setConnectionTransport("direct");
            client = await connectCodexMicroForMode(mode, handlersRef.current);
          }
          if (!mountedRef.current || attemptRef.current !== attempt) {
            await client.close();
            return;
          }

          clientRef.current = client;
          lightingWriterRef.current.setTransport(client);
          const info = client.deviceInfo;
          const nextDevice: CodexMicroDeviceSummary = {
            productName: info.productName,
            vendorId: info.vendorId,
            productId: info.productId,
            reportId: CODEX_MICRO_REPORT_ID,
            reportSize: CODEX_MICRO_REPORT_BODY_BYTES,
          };
          setDevice(nextDevice);
          setConnectionState("connected");
          setProtocolState("checking");
          if (mode !== "granted") updateConnectionIntent(true);
          appendDiagnostic(
            "info",
            "Validated Codex Micro HID descriptor",
            `VID 0x${info.vendorId.toString(16).toUpperCase()} · PID 0x${info.productId.toString(16).toUpperCase()} · usage 0xFF00/0x01 · report 6/63 B`,
          );
          await refreshGrantedDevices();

          try {
            const probe = await client.probe();
            if (
              !mountedRef.current ||
              attemptRef.current !== attempt ||
              clientRef.current !== client
            ) {
              return;
            }
            const version = probeVersion(probe.version) ?? probe.deviceStatus.firmware;
            const probedDevice: CodexMicroDeviceSummary = {
              ...nextDevice,
              ...(version ? { protocolVersion: version } : {}),
              deviceStatus: "Status received",
              ...(probe.deviceStatus.batteryPercent === undefined
                ? {}
                : { batteryPercentage: probe.deviceStatus.batteryPercent }),
              ...(probe.deviceStatus.charging === undefined
                ? {}
                : { charging: probe.deviceStatus.charging }),
              ...(probe.deviceStatus.profile === undefined
                ? {}
                : { profile: String(probe.deviceStatus.profile) }),
              ...(probe.deviceStatus.layer === undefined
                ? {}
                : { layer: probe.deviceStatus.layer }),
            };
            setDevice(probedDevice);
            protocolReadyRef.current = true;
            clearReconnectTimer(true);
            setProtocolState("ready");
            setErrorMessage(undefined);
            flushOperationalLightsRef.current();
            appendDiagnostic("info", "Protocol compatibility confirmed", safelyStringify(probe));
          } catch (error) {
            if (
              !mountedRef.current ||
              attemptRef.current !== attempt ||
              clientRef.current !== client
            ) {
              return;
            }
            protocolReadyRef.current = false;
            if (error instanceof CodexMicroError && error.code === "rpc-error") {
              setProtocolState("incompatible");
              setErrorMessage(connectionErrorMessage(error));
              appendDiagnostic(
                "error",
                "Protocol compatibility check failed",
                errorDiagnosticDetail(error),
              );
              return;
            }

            clientRef.current = undefined;
            lightingWriterRef.current.setTransport(undefined);
            try {
              await client.close();
            } catch (closeError) {
              appendDiagnostic(
                "warning",
                "Could not close the HID session after the protocol check failed",
                errorDiagnosticDetail(closeError),
              );
            }
            setConnectionState("error");
            setProtocolState("idle");
            const nextMonitoringState = inputMonitoringStateAfterError(error);
            if (nextMonitoringState) setInputMonitoringState(nextMonitoringState);
            setErrorMessage(connectionErrorMessage(error));
            appendDiagnostic(
              "error",
              "Protocol check failed before compatibility could be confirmed",
              errorDiagnosticDetail(error),
            );
            if (isRetriableCodexMicroConnectionError(error)) scheduleReconnectRef.current();
          }
        } catch (error) {
          if (!mountedRef.current || attemptRef.current !== attempt) return;
          if (
            mode === "granted" &&
            error instanceof CodexMicroError &&
            error.code === "no-device"
          ) {
            setConnectionState("disconnected");
            setProtocolState("idle");
            setErrorMessage(undefined);
            appendDiagnostic("info", "Persistent connection is waiting for the device");
            await refreshGrantedDevices();
            scheduleReconnectRef.current();
            return;
          }
          if (error instanceof CodexMicroError && error.code === "cancelled") {
            setConnectionState("disconnected");
            setProtocolState("idle");
            appendDiagnostic(
              "info",
              "Device chooser closed without a selection",
              errorDiagnosticDetail(error),
            );
            await refreshGrantedDevices();
            return;
          }
          const nextMonitoringState = inputMonitoringStateAfterError(error);
          if (nextMonitoringState) setInputMonitoringState(nextMonitoringState);
          setConnectionState(
            error instanceof CodexMicroError && error.code === "unsupported"
              ? "unsupported"
              : "error",
          );
          setProtocolState("idle");
          setErrorMessage(connectionErrorMessage(error));
          appendDiagnostic("error", "Connection failed", errorDiagnosticDetail(error));
          await refreshGrantedDevices();
          if (isRetriableCodexMicroConnectionError(error)) scheduleReconnectRef.current();
        }
      } finally {
        connectionInFlightRef.current = false;
      }
    },
    [
      appendDiagnostic,
      clearReconnectTimer,
      closeSession,
      refreshGrantedDevices,
      updateConnectionIntent,
    ],
  );

  const disconnect = useCallback(async () => {
    const extensionBridge = extensionBridgeRef.current;
    if (extensionBridge) {
      await extensionBridge.disconnectDevice();
      await closeSession({ turnOff: false, resetUi: true });
      await refreshGrantedDevices();
      return;
    }
    updateConnectionIntent(false);
    await closeSession({ turnOff: true, resetUi: true });
    await refreshGrantedDevices();
  }, [closeSession, refreshGrantedDevices, updateConnectionIntent]);

  const releaseFailedManualPreview = useCallback(
    (manualPreviewVersion: number) => {
      if (
        !manualPreviewActiveRef.current ||
        manualPreviewVersionRef.current !== manualPreviewVersion
      ) {
        return;
      }
      manualPreviewActiveRef.current = false;
      manualPreviewVersionRef.current += 1;
      manualLedStatesRef.current = operationalLedStatesRef.current;
      lastOperationalSignatureRef.current = "";
      clearOperationalRetryTimer(true);
      pendingOperationalLedStatesRef.current = operationalLedStatesRef.current;
      flushOperationalLightsRef.current();
    },
    [clearOperationalRetryTimer],
  );

  const applyLightUpdates = useCallback(
    async (
      nextState: CodexMicroLightingState,
      action: string,
      options: {
        readonly startAutoDim?: boolean;
        readonly clearPreview?: boolean;
        readonly manualPreviewVersion?: number;
        readonly force?: "all" | "rgb" | "agents";
      } = {},
    ) => {
      const client = clientRef.current;
      if (!client) {
        if (options.manualPreviewVersion !== undefined) {
          releaseFailedManualPreview(options.manualPreviewVersion);
        }
        return;
      }
      const attempt = attemptRef.current;
      const wasAutoDimmed = isAutoDimmedRef.current;
      const autoDimOperation = autoDimGateRef.current.invalidate();
      clearAutoDimTimer();
      isAutoDimmedRef.current = false;
      setLedsAutoDimmed(false);
      try {
        await writeLightingState(
          nextState,
          options.force === "all"
            ? { force: true }
            : options.force === "rgb"
              ? { forceRgb: true }
              : options.force === "agents"
                ? { forceAgents: true }
                : {},
        );
        if (clientRef.current !== client || attemptRef.current !== attempt) return;
        if (
          options.manualPreviewVersion !== undefined &&
          (!manualPreviewActiveRef.current ||
            manualPreviewVersionRef.current !== options.manualPreviewVersion)
        ) {
          return;
        }
        setErrorMessage(undefined);
        commitDisplayedLighting(nextState);
        const hasPreview =
          hasVisibleLighting(nextState, brightnessRef.current) && !options.clearPreview;
        previewActiveRef.current = hasPreview;
        isAutoDimmedRef.current = false;
        setLedsAutoDimmed(false);
        previewBeforeDimRef.current = hasPreview ? nextState : undefined;
        if (options.startAutoDim !== false && hasPreview) {
          resetAutoDimTimerRef.current();
        } else if (!hasPreview) {
          clearAutoDimTimer();
        }
        appendDiagnostic(
          "output",
          action,
          safelyStringify(lightingStateToSnapshot(nextState, brightnessRef.current)),
        );
      } catch (error) {
        if (!mountedRef.current || clientRef.current !== client || attemptRef.current !== attempt) {
          return;
        }
        if (
          options.manualPreviewVersion !== undefined &&
          (!manualPreviewActiveRef.current ||
            manualPreviewVersionRef.current !== options.manualPreviewVersion)
        ) {
          return;
        }
        setErrorMessage(connectionErrorMessage(error));
        const nextMonitoringState = inputMonitoringStateAfterError(error);
        if (nextMonitoringState) setInputMonitoringState(nextMonitoringState);
        if (autoDimGateRef.current.isCurrent(autoDimOperation)) {
          isAutoDimmedRef.current = wasAutoDimmed;
          setLedsAutoDimmed(wasAutoDimmed);
          if (!wasAutoDimmed && previewActiveRef.current) resetAutoDimTimerRef.current();
        }
        appendDiagnostic("error", `${action} failed`, errorDiagnosticDetail(error));
        if (options.manualPreviewVersion !== undefined) {
          releaseFailedManualPreview(options.manualPreviewVersion);
        }
      }
    },
    [
      appendDiagnostic,
      clearAutoDimTimer,
      commitDisplayedLighting,
      releaseFailedManualPreview,
      writeLightingState,
    ],
  );

  const flushOperationalLights = useCallback(() => {
    if (
      operationalWriteInFlightRef.current ||
      operationalRetryTimerRef.current !== undefined ||
      manualPreviewActiveRef.current ||
      !protocolReadyRef.current
    ) {
      return;
    }
    const client = clientRef.current;
    if (!client) return;

    if (!pendingOperationalLightingStateRef.current) {
      pendingOperationalLightingStateRef.current = operationalLightingStateRef.current;
    }
    operationalWriteInFlightRef.current = true;
    const attempt = attemptRef.current;

    void (async () => {
      try {
        while (
          pendingOperationalLightingStateRef.current &&
          !manualPreviewActiveRef.current &&
          protocolReadyRef.current &&
          clientRef.current === client &&
          attemptRef.current === attempt
        ) {
          const state = pendingOperationalLightingStateRef.current;
          pendingOperationalLightingStateRef.current = undefined;
          const snapshot = lightingStateToSnapshot(state, brightnessRef.current);
          const signature = safelyStringify(snapshot) ?? "";
          if (signature === lastOperationalSignatureRef.current) continue;

          clearAutoDimTimer();
          autoDimGateRef.current.invalidate();
          const manualPreviewVersion = manualPreviewVersionRef.current;
          await writeLightingState(state);
          if (
            clientRef.current !== client ||
            attemptRef.current !== attempt ||
            manualPreviewActiveRef.current ||
            manualPreviewVersionRef.current !== manualPreviewVersion
          ) {
            continue;
          }
          clearOperationalRetryTimer(true);
          lastOperationalSignatureRef.current = signature;
          setErrorMessage(undefined);
          isAutoDimmedRef.current = false;
          setLedsAutoDimmed(false);
          commitDisplayedLighting(state);
          const hasVisibleLights = hasVisibleLighting(state, brightnessRef.current);
          previewActiveRef.current = hasVisibleLights;
          previewBeforeDimRef.current = hasVisibleLights ? state : undefined;
          if (hasVisibleLights) resetAutoDimTimerRef.current();
          appendDiagnostic("output", "Updated Codex Micro lighting state", signature);
        }
      } catch (error) {
        if (mountedRef.current && clientRef.current === client && attemptRef.current === attempt) {
          lastOperationalSignatureRef.current = "";
          setErrorMessage(connectionErrorMessage(error));
          appendDiagnostic(
            "error",
            "Could not update Codex Micro lighting state",
            errorDiagnosticDetail(error),
          );
          if (!pendingOperationalLightingStateRef.current) {
            const delay = OPERATIONAL_RETRY_DELAYS_MS[operationalRetryAttemptRef.current];
            if (delay !== undefined) {
              operationalRetryAttemptRef.current += 1;
              pendingOperationalLightingStateRef.current = operationalLightingStateRef.current;
              operationalRetryTimerRef.current = window.setTimeout(() => {
                operationalRetryTimerRef.current = undefined;
                flushOperationalLightsRef.current();
              }, delay);
            }
          }
          if (
            !pendingOperationalLightingStateRef.current &&
            !isAutoDimmedRef.current &&
            previewActiveRef.current
          ) {
            resetAutoDimTimerRef.current();
          }
        }
      } finally {
        operationalWriteInFlightRef.current = false;
        if (
          pendingOperationalLightingStateRef.current &&
          operationalRetryTimerRef.current === undefined &&
          !manualPreviewActiveRef.current &&
          protocolReadyRef.current &&
          clientRef.current
        ) {
          window.setTimeout(() => flushOperationalLightsRef.current(), 0);
        }
      }
    })();
  }, [
    appendDiagnostic,
    clearAutoDimTimer,
    clearOperationalRetryTimer,
    commitDisplayedLighting,
    writeLightingState,
  ]);

  const rebuildOperationalLighting = useCallback(() => {
    const state = agentLightBoardToLightingState(operationalBoardRef.current, agentLightPresets, {
      ...(selectionChangedAtRef.current === undefined
        ? {}
        : { selectionChangedAt: selectionChangedAtRef.current }),
      composerNavigationOpen: composerNavigationOpenRef.current,
    });
    const changed = !lightingStatesEqual(state, operationalLightingStateRef.current);
    operationalLightingStateRef.current = state;
    operationalLedStatesRef.current = state.agents;
    pendingOperationalLightingStateRef.current = state;
    pendingOperationalLedStatesRef.current = state.agents;
    if (!changed) return;
    clearOperationalRetryTimer(true);
    if (isAutoDimmedRef.current) {
      autoDimGateRef.current.invalidate();
      isAutoDimmedRef.current = false;
      setLedsAutoDimmed(false);
    }
    if (manualPreviewActiveRef.current || operationalRetryTimerRef.current !== undefined) return;
    flushOperationalLightsRef.current();
  }, [agentLightPresets, clearOperationalRetryTimer]);
  rebuildOperationalLightingRef.current = rebuildOperationalLighting;

  const setOperationalAgentKeyLights = useCallback(
    (board: CodexMicroAgentLightBoard) => {
      const selectionChanged =
        operationalBoardRef.current.focusedThreadKey !== board.focusedThreadKey;
      operationalBoardRef.current = board;
      if (selectionChanged) {
        clearSelectionFlashTimer();
        selectionChangedAtRef.current = board.focusedIndex === null ? undefined : Date.now();
        if (selectionChangedAtRef.current !== undefined) {
          selectionFlashTimerRef.current = window.setTimeout(() => {
            selectionFlashTimerRef.current = undefined;
            rebuildOperationalLightingRef.current();
          }, CODEX_MICRO_SELECTION_FLASH_MS);
        }
      }
      rebuildOperationalLightingRef.current();
    },
    [clearSelectionFlashTimer],
  );

  const beginManualLedPreview = useCallback(
    (
      updates: readonly CodexMicroLedState[],
    ): { readonly version: number; readonly state: CodexMicroLightingState } => {
      const current = manualPreviewActiveRef.current
        ? manualLightingStateRef.current
        : lightingStateRef.current;
      const states = mergeLedStates(current.agents, updates);
      const state = { ...current, agents: states };
      manualLedStatesRef.current = states;
      manualLightingStateRef.current = state;
      manualPreviewActiveRef.current = true;
      manualPreviewVersionRef.current += 1;
      lastOperationalSignatureRef.current = "";
      return { version: manualPreviewVersionRef.current, state };
    },
    [],
  );

  const clearManualLedPreview = useCallback(() => {
    if (!manualPreviewActiveRef.current) return;
    manualPreviewActiveRef.current = false;
    manualPreviewVersionRef.current += 1;
    manualLedStatesRef.current = operationalLedStatesRef.current;
    manualLightingStateRef.current = operationalLightingStateRef.current;
    lastOperationalSignatureRef.current = "";
    clearOperationalRetryTimer(true);
    pendingOperationalLedStatesRef.current = operationalLedStatesRef.current;
    pendingOperationalLightingStateRef.current = operationalLightingStateRef.current;
    flushOperationalLightsRef.current();
  }, [clearOperationalRetryTimer]);

  const resetAutoDimTimer = useCallback(() => {
    clearAutoDimTimer();
    const delay = autoDimDelayMs(
      autoDimMinutesRef.current,
      previewActiveRef.current,
      isAutoDimmedRef.current,
    );
    if (delay === undefined || !clientRef.current) return;
    autoDimTimerRef.current = window.setTimeout(() => {
      autoDimTimerRef.current = undefined;
      const client = clientRef.current;
      if (!client || !previewActiveRef.current || isAutoDimmedRef.current) return;
      const attempt = attemptRef.current;
      const preview = lightingStateRef.current;
      const autoDimOperation = autoDimGateRef.current.begin();
      previewBeforeDimRef.current = preview;
      isAutoDimmedRef.current = true;
      setLedsAutoDimmed(true);
      void writeLightingState(offLightingState())
        .then(() => {
          if (
            !mountedRef.current ||
            clientRef.current !== client ||
            attemptRef.current !== attempt ||
            !autoDimGateRef.current.isCurrent(autoDimOperation)
          ) {
            return;
          }
          setErrorMessage(undefined);
          commitDisplayedLighting(offLightingState());
          appendDiagnostic("output", "Auto-dim turned all Codex Micro lighting zones off");
        })
        .catch((error: unknown) => {
          if (
            !mountedRef.current ||
            clientRef.current !== client ||
            attemptRef.current !== attempt ||
            !autoDimGateRef.current.isCurrent(autoDimOperation)
          ) {
            return;
          }
          isAutoDimmedRef.current = false;
          setLedsAutoDimmed(false);
          setErrorMessage(connectionErrorMessage(error));
          const nextMonitoringState = inputMonitoringStateAfterError(error);
          if (nextMonitoringState) setInputMonitoringState(nextMonitoringState);
          appendDiagnostic("warning", "Auto-dim failed", errorDiagnosticDetail(error));
        });
    }, delay);
  }, [appendDiagnostic, clearAutoDimTimer, commitDisplayedLighting, writeLightingState]);

  const restoreAutoDimPreview = useCallback(() => {
    const client = clientRef.current;
    const preview = previewBeforeDimRef.current;
    if (
      !client ||
      !isAutoDimmedRef.current ||
      !preview ||
      !hasVisibleLighting(preview, brightnessRef.current)
    ) {
      return;
    }
    const attempt = attemptRef.current;
    const autoDimOperation = autoDimGateRef.current.tryBeginRestore();
    if (autoDimOperation === undefined) return;
    void writeLightingState(preview)
      .then(() => {
        if (
          !mountedRef.current ||
          clientRef.current !== client ||
          attemptRef.current !== attempt ||
          !autoDimGateRef.current.isCurrent(autoDimOperation)
        ) {
          return;
        }
        autoDimGateRef.current.finishRestore(autoDimOperation);
        isAutoDimmedRef.current = false;
        setLedsAutoDimmed(false);
        setErrorMessage(undefined);
        commitDisplayedLighting(preview);
        appendDiagnostic("output", "Restored LED preview after device activity");
        resetAutoDimTimer();
      })
      .catch((error: unknown) => {
        if (
          !mountedRef.current ||
          clientRef.current !== client ||
          attemptRef.current !== attempt ||
          !autoDimGateRef.current.isCurrent(autoDimOperation)
        ) {
          return;
        }
        autoDimGateRef.current.finishRestore(autoDimOperation);
        setErrorMessage(connectionErrorMessage(error));
        appendDiagnostic("error", "Could not restore LED preview", errorDiagnosticDetail(error));
      });
  }, [appendDiagnostic, commitDisplayedLighting, resetAutoDimTimer, writeLightingState]);

  const applyPreset = useCallback(
    (preset: CodexMicroLedPreset, keyId: CodexMicroAgentKeyId) => {
      const manualPreview = beginManualLedPreview([ledState(keyId, preset, ledEffect)]);
      const id = CODEX_MICRO_AGENT_KEYS.indexOf(keyId) as CodexMicroLightUpdate["id"];
      void applyLightUpdates(
        manualPreview.state,
        `Applied ${preset.label} to Agent Key ${id + 1}`,
        { force: "agents", manualPreviewVersion: manualPreview.version },
      );
    },
    [applyLightUpdates, beginManualLedPreview, ledEffect],
  );

  const applyLedTest = useCallback(
    (selection: CodexMicroLedTestSelection) => {
      const current = manualPreviewActiveRef.current
        ? manualLightingStateRef.current
        : lightingStateRef.current;
      const state = ledTestSelectionToLightingState(current, selection);
      manualLightingStateRef.current = state;
      manualLedStatesRef.current = state.agents;
      manualPreviewActiveRef.current = true;
      manualPreviewVersionRef.current += 1;
      const version = manualPreviewVersionRef.current;
      lastOperationalSignatureRef.current = "";
      const target = codexMicroLedTargetLabel(selection.target);
      const effect = codexMicroLedEffectLabel(selection.effect);
      void applyLightUpdates(state, `Applied ${effect} ${selection.color} to ${target}`, {
        force: selection.target === "underglow" ? "rgb" : "agents",
        manualPreviewVersion: version,
      });
    },
    [applyLightUpdates],
  );

  const applyBoardPreview = useCallback(
    (effect: CodexMicroLedEffect) => {
      const presets = [
        getLedPreset(ledPresets, "approval"),
        getLedPreset(ledPresets, "input"),
        getLedPreset(ledPresets, "working"),
        getLedPreset(ledPresets, "failed"),
        getLedPreset(ledPresets, "plan-ready"),
        getLedPreset(ledPresets, "completed"),
      ];
      const states = presets.map((preset, index) =>
        ledState(CODEX_MICRO_AGENT_KEYS[index] as CodexMicroAgentKeyId, preset, effect),
      );
      const manualPreview = beginManualLedPreview(states);
      void applyLightUpdates(
        manualPreview.state,
        `Applied ${codexMicroLedEffectLabel(effect)} six-state LED preview`,
        { force: "agents", manualPreviewVersion: manualPreview.version },
      );
    },
    [applyLightUpdates, beginManualLedPreview, ledPresets],
  );

  const allOff = useCallback(() => {
    const state = offLightingState();
    manualLightingStateRef.current = state;
    manualLedStatesRef.current = state.agents;
    manualPreviewActiveRef.current = true;
    manualPreviewVersionRef.current += 1;
    const version = manualPreviewVersionRef.current;
    lastOperationalSignatureRef.current = "";
    void applyLightUpdates(state, "Turned all Codex Micro lighting zones off", {
      clearPreview: true,
      startAutoDim: false,
      manualPreviewVersion: version,
    });
  }, [applyLightUpdates]);

  const changeBrightness = useCallback(
    (nextBrightness: number) => {
      const normalized = normalizeBrightness(nextBrightness);
      brightnessRef.current = normalized;
      setBrightness(normalized);
      extensionBridgeRef.current?.setBrightness(normalized);
      clearBrightnessCommitTimer();
      brightnessCommitTimerRef.current = window.setTimeout(() => {
        brightnessCommitTimerRef.current = undefined;
        if (!manualPreviewActiveRef.current) {
          clearOperationalRetryTimer(true);
          pendingOperationalLedStatesRef.current = operationalLedStatesRef.current;
          pendingOperationalLightingStateRef.current = operationalLightingStateRef.current;
          flushOperationalLightsRef.current();
          return;
        }
        const manualPreview = beginManualLedPreview([]);
        void applyLightUpdates(manualPreview.state, `Set LED brightness to ${normalized}%`, {
          manualPreviewVersion: manualPreview.version,
        });
      }, BRIGHTNESS_COMMIT_DELAY_MS);
    },
    [
      applyLightUpdates,
      beginManualLedPreview,
      clearBrightnessCommitTimer,
      clearOperationalRetryTimer,
    ],
  );

  const changeAutoDim = useCallback(
    (minutes: CodexMicroAutoDimMinutes) => {
      autoDimMinutesRef.current = minutes;
      setAutoDimMinutes(minutes);
      extensionBridgeRef.current?.setAutoDim(minutes);
      clearAutoDimTimer();
      if (minutes === 0) {
        if (isAutoDimmedRef.current) restoreAutoDimPreviewRef.current();
        appendDiagnostic("info", "Auto-dim disabled");
        return;
      }
      appendDiagnostic("info", `Auto-dim set to ${minutes} minute${minutes === 1 ? "" : "s"}`);
      resetAutoDimTimerRef.current();
    },
    [appendDiagnostic, clearAutoDimTimer],
  );

  const openInputMonitoringSettings = useCallback(() => {
    window.location.assign(
      "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent",
    );
  }, []);

  useEffect(() => {
    flushOperationalLightsRef.current = flushOperationalLights;
    flushOperationalLights();
    resetAutoDimTimerRef.current = resetAutoDimTimer;
    restoreAutoDimPreviewRef.current = restoreAutoDimPreview;
  }, [flushOperationalLights, resetAutoDimTimer, restoreAutoDimPreview]);

  useEffect(() => {
    handlersRef.current = {
      onControl: handleControl,
      onMessage: handleMessage,
      onRawReport: handleRawReport,
      onDiagnostic: handleTransportDiagnostic,
      onDisconnect: handleUnexpectedDisconnect,
    };
    extensionBridgeRef.current?.setHandlers(handlersRef.current);
  }, [
    handleControl,
    handleMessage,
    handleRawReport,
    handleTransportDiagnostic,
    handleUnexpectedDisconnect,
  ]);

  useEffect(() => {
    let disposed = false;
    let detectedBridge: CodexMicroExtensionBridge | undefined;
    let unsubscribe: () => void = () => undefined;

    void CodexMicroExtensionBridge.detect(
      {
        configuration: configurationRef.current,
        brightness: brightnessRef.current,
        autoDimMinutes: autoDimMinutesRef.current,
      },
      handlersRef.current,
    ).then((bridge) => {
      if (!bridge || disposed) {
        bridge?.dispose();
        return;
      }
      detectedBridge = bridge;
      extensionBridgeRef.current = bridge;
      setConnectionTransport("extension");
      appendDiagnostic("info", "Using the Codex Micro Chrome extension bridge");
      unsubscribe = bridge.subscribe((snapshot) => {
        if (!mountedRef.current || extensionBridgeRef.current !== bridge) return;
        keepConnectedRef.current = snapshot.keepConnected;
        setKeepConnected(snapshot.keepConnected);
        configurationRef.current = normalizeCodexMicroConfiguration(snapshot.configuration);
        setStoredConfiguration(snapshot.configuration);
        brightnessRef.current = snapshot.brightness;
        setBrightness(snapshot.brightness);
        autoDimMinutesRef.current = snapshot.autoDimMinutes;
        setAutoDimMinutes(snapshot.autoDimMinutes);
        setGrantedDeviceCount(snapshot.grantedDeviceCount);
        setConnectionState(snapshot.connectionState);
        setProtocolState(snapshot.protocolState);
        setErrorMessage(snapshot.errorMessage);
        setDevice(
          snapshot.device
            ? {
                productName: snapshot.device.productName,
                vendorId: snapshot.device.vendorId,
                productId: snapshot.device.productId,
                reportId: snapshot.device.reportId,
                reportSize: snapshot.device.reportSize,
                ...(snapshot.device.protocolVersion
                  ? { protocolVersion: snapshot.device.protocolVersion }
                  : {}),
                deviceStatus: "Status received",
                ...(snapshot.device.batteryPercentage === undefined
                  ? {}
                  : { batteryPercentage: snapshot.device.batteryPercentage }),
                ...(snapshot.device.charging === undefined
                  ? {}
                  : { charging: snapshot.device.charging }),
                ...(snapshot.device.profile === undefined
                  ? {}
                  : { profile: snapshot.device.profile }),
                ...(snapshot.device.layer === undefined ? {} : { layer: snapshot.device.layer }),
              }
            : undefined,
        );

        if (snapshot.protocolState === "ready") {
          protocolReadyRef.current = true;
          const extensionClient = bridge.createClient();
          clientRef.current = extensionClient;
          lightingWriterRef.current.setTransport(extensionClient);
          flushOperationalLightsRef.current();
        } else {
          protocolReadyRef.current = false;
          clientRef.current = undefined;
          lightingWriterRef.current.setTransport(undefined);
          pressedControlsRef.current = new Set();
          setPressedControls(pressedControlsRef.current);
        }
      });
    });

    return () => {
      disposed = true;
      unsubscribe();
      detectedBridge?.dispose();
    };
  }, [appendDiagnostic, setKeepConnected, setStoredConfiguration]);

  useEffect(
    () =>
      subscribeCodexMicroComposerNavigation((open) => {
        if (composerNavigationOpenRef.current === open) return;
        composerNavigationOpenRef.current = open;
        rebuildOperationalLightingRef.current();
      }),
    [],
  );

  useEffect(() => {
    keepConnectedRef.current = keepConnected;
  }, [keepConnected]);

  useEffect(() => {
    reconnectRef.current = () => {
      if (!keepConnectedRef.current || clientRef.current?.connected) return;
      void connectWithMode("granted");
    };
  }, [connectWithMode]);

  useEffect(() => {
    mountedRef.current = true;
    const hid = getDefaultWebHidEnvironment().hid;
    const handleDeviceConnectionChange: HidConnectionListener = () => {
      if (extensionBridgeRef.current) return;
      void refreshGrantedDevices();
      if (keepConnectedRef.current && !clientRef.current?.connected) {
        reconnectRef.current();
      }
    };
    hid?.addEventListener("connect", handleDeviceConnectionChange);
    hid?.addEventListener("disconnect", handleDeviceConnectionChange);
    void refreshGrantedDevices();

    if (keepConnectedRef.current) {
      window.setTimeout(() => reconnectRef.current(), 700);
    }

    return () => {
      mountedRef.current = false;
      hid?.removeEventListener("connect", handleDeviceConnectionChange);
      hid?.removeEventListener("disconnect", handleDeviceConnectionChange);
      clearTransientTimers();
      clearAutoDimTimer();
      clearBrightnessCommitTimer();
      clearSelectionFlashTimer();
      void closeSession({ turnOff: !extensionBridgeRef.current, resetUi: false });
    };
  }, [
    appendDiagnostic,
    clearAutoDimTimer,
    clearBrightnessCommitTimer,
    clearSelectionFlashTimer,
    clearTransientTimers,
    closeSession,
    refreshGrantedDevices,
  ]);

  const value = useMemo<CodexMicroContextValue>(
    () => ({
      configuration,
      setControlAction,
      setCommandAssignment,
      setAgentKeyMode,
      setKnobMode,
      setBottomButtonMode,
      setAgentLightColor,
      resetAgentLightColor,
      resetAgentLightColors,
      setOperationalAgentKeyLights,
      clearManualLedPreview,
      resetConfiguration,
      connectionState,
      connectionTransport,
      protocolState,
      grantedDeviceCount,
      keepConnected,
      inputMonitoringState,
      brightness,
      autoDimMinutes,
      pressedControls,
      ledEffect,
      ledTarget,
      ledStates,
      underglowState,
      ledPresets,
      ledsAutoDimmed,
      diagnostics,
      ...(device ? { device } : {}),
      ...(errorMessage ? { errorMessage } : {}),
      ...(lastAction ? { lastAction } : {}),
      ...(lastActionAt === undefined ? {} : { lastActionAt }),
      onConnect: () => void connectWithMode("preferred"),
      onChooseAnotherDevice: () => void connectWithMode("chooser"),
      onDisconnect: () => void disconnect(),
      onOpenInputMonitoringSettings: openInputMonitoringSettings,
      onBrightnessChange: changeBrightness,
      onAutoDimChange: changeAutoDim,
      onLedEffectChange: setLedEffect,
      onLedTargetChange: setLedTarget,
      onApplyPreset: applyPreset,
      onApplyLedTest: applyLedTest,
      onApplyBoardPreview: applyBoardPreview,
      onAllOff: allOff,
      onClearDiagnostics: () => setDiagnostics([]),
    }),
    [
      allOff,
      applyBoardPreview,
      applyLedTest,
      applyPreset,
      autoDimMinutes,
      brightness,
      changeAutoDim,
      changeBrightness,
      clearManualLedPreview,
      configuration,
      connectWithMode,
      connectionState,
      connectionTransport,
      device,
      diagnostics,
      disconnect,
      errorMessage,
      grantedDeviceCount,
      inputMonitoringState,
      keepConnected,
      lastAction,
      lastActionAt,
      ledEffect,
      ledTarget,
      ledPresets,
      ledStates,
      underglowState,
      ledsAutoDimmed,
      openInputMonitoringSettings,
      pressedControls,
      protocolState,
      resetAgentLightColor,
      resetAgentLightColors,
      resetConfiguration,
      setAgentKeyMode,
      setAgentLightColor,
      setBottomButtonMode,
      setCommandAssignment,
      setControlAction,
      setKnobMode,
      setOperationalAgentKeyLights,
    ],
  );

  return <CodexMicroContext.Provider value={value}>{children}</CodexMicroContext.Provider>;
}
