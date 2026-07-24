import { useCallback, useEffect, useRef, useState } from "react";
import * as Schema from "effect/Schema";

import {
  CODEX_MICRO_REPORT_BODY_BYTES,
  CODEX_MICRO_REPORT_ID,
  CodexMicroClient,
  CodexMicroError,
  chooseCodexMicro,
  connectCodexMicro,
  connectGrantedCodexMicro,
  getDefaultWebHidEnvironment,
  getGrantedCodexMicroDevices,
  type CodexMicroControlEvent,
  type CodexMicroClientHandlers,
  type CodexMicroDiagnostic,
  type CodexMicroLightUpdate,
  type CodexMicroParsedMessage,
  type CodexMicroRawReport,
  type HidConnectionListener,
} from "../../codex-micro";
import { useLocalStorage } from "../../hooks/useLocalStorage";
import { CodexMicroSettings } from "./CodexMicroSettings";
import {
  AutoDimOperationGate,
  DIAL_DIRECTION_CONTROLS,
  DIAL_DIRECTION_HOLD_MS,
  autoDimDelayMs,
  buildCodexMicroLightUpdate,
  hasVisibleLedPreview,
  inputMonitoringStateAfterError,
  isSensitiveDiagnosticKey,
  nextPressedControls,
  normalizeBrightness,
} from "./CodexMicroSettingsController.logic";
import {
  CODEX_MICRO_AGENT_KEYS,
  CODEX_MICRO_DIRECTION_CONTROLS,
  CODEX_MICRO_LED_PRESETS,
  type CodexMicroAgentKeyId,
  type CodexMicroAutoDimMinutes,
  type CodexMicroConnectionState,
  type CodexMicroControlId,
  type CodexMicroDeviceSummary,
  type CodexMicroDiagnosticEntry,
  type CodexMicroDiagnosticKind,
  type CodexMicroLedEffect,
  type CodexMicroLedPreset,
  type CodexMicroLedState,
  type CodexMicroInputMonitoringState,
  type CodexMicroProtocolState,
} from "./CodexMicroSettingsModel";

const MAX_DIAGNOSTIC_ENTRIES = 100;
const MAX_DIAGNOSTIC_DETAIL_CHARACTERS = 4_096;
const BRIGHTNESS_COMMIT_DELAY_MS = 120;
const OFF_LED_PRESET = CODEX_MICRO_LED_PRESETS[5] as CodexMicroLedPreset;
const KEEP_CONNECTED_STORAGE_KEY = "t3code:codex-micro:keep-connected:v1";

interface RetainedCodexMicroSession {
  readonly client: CodexMicroClient;
  readonly device: CodexMicroDeviceSummary;
  readonly protocolState: CodexMicroProtocolState;
}

let retainedCodexMicroSession: RetainedCodexMicroSession | undefined;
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

function controlId(event: CodexMicroControlEvent): CodexMicroControlId {
  switch (event.control) {
    case "agent":
      return `agent-${event.index + 1}` as CodexMicroControlId;
    case "command":
      return `command-${event.index + 1}` as CodexMicroControlId;
    case "joystick":
      return `joystick-${event.direction}`;
    case "dial":
      if (event.action === "clockwise") return "dial-clockwise";
      if (event.action === "counterclockwise") return "dial-counterclockwise";
      return "dial-press";
  }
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

function lightUpdate(
  id: CodexMicroLightUpdate["id"],
  preset: CodexMicroLedPreset,
  effect: CodexMicroLedEffect,
  globalBrightness = 100,
): CodexMicroLightUpdate {
  return buildCodexMicroLightUpdate(id, preset.color, preset.brightness, effect, globalBrightness);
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

function offLedStates(): ReadonlyArray<CodexMicroLedState> {
  return CODEX_MICRO_AGENT_KEYS.map((keyId) => ledState(keyId, OFF_LED_PRESET, "solid"));
}

function offLightUpdates(): ReadonlyArray<CodexMicroLightUpdate> {
  return CODEX_MICRO_AGENT_KEYS.map((_, index) =>
    lightUpdate(index as CodexMicroLightUpdate["id"], OFF_LED_PRESET, "solid"),
  );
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

export function CodexMicroSettingsController() {
  const [keepConnected, setKeepConnected] = useLocalStorage(
    KEEP_CONNECTED_STORAGE_KEY,
    false,
    Schema.Boolean,
  );
  const [connectionState, setConnectionState] = useState<CodexMicroConnectionState>(() =>
    webHidCapabilityError() ? "unsupported" : "disconnected",
  );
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
  const [ledStates, setLedStates] = useState<ReadonlyArray<CodexMicroLedState>>(offLedStates);
  const [ledsAutoDimmed, setLedsAutoDimmed] = useState(false);
  const [diagnostics, setDiagnostics] = useState<ReadonlyArray<CodexMicroDiagnosticEntry>>([]);
  const clientRef = useRef<CodexMicroClient | undefined>(undefined);
  const connectionInFlightRef = useRef(false);
  const mountedRef = useRef(true);
  const attemptRef = useRef(0);
  const diagnosticIdRef = useRef(0);
  const transientTimersRef = useRef(new Map<CodexMicroControlId, number>());
  const autoDimTimerRef = useRef<number | undefined>(undefined);
  const brightnessCommitTimerRef = useRef<number | undefined>(undefined);
  const ledStatesRef = useRef<ReadonlyArray<CodexMicroLedState>>(offLedStates());
  const brightnessRef = useRef(brightness);
  const autoDimMinutesRef = useRef<CodexMicroAutoDimMinutes>(autoDimMinutes);
  const previewActiveRef = useRef(false);
  const isAutoDimmedRef = useRef(false);
  const autoDimGateRef = useRef(new AutoDimOperationGate());
  const previewBeforeDimRef = useRef<ReadonlyArray<CodexMicroLedState> | undefined>(undefined);
  const resetAutoDimTimerRef = useRef<() => void>(() => undefined);
  const restoreAutoDimPreviewRef = useRef<() => void>(() => undefined);
  const reconnectRef = useRef<() => void>(() => undefined);
  const handlersRef = useRef<CodexMicroClientHandlers>({});
  const keepConnectedRef = useRef(keepConnected);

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

  const refreshGrantedDevices = useCallback(async () => {
    if (webHidCapabilityError()) {
      setGrantedDeviceCount(0);
      return;
    }
    try {
      const granted = await getGrantedCodexMicroDevices();
      if (mountedRef.current) setGrantedDeviceCount(granted.length);
    } catch {
      if (mountedRef.current) setGrantedDeviceCount(0);
    }
  }, []);

  const handleControl = useCallback((event: CodexMicroControlEvent) => {
    setInputMonitoringState("ready");
    if (isAutoDimmedRef.current) restoreAutoDimPreviewRef.current();
    else resetAutoDimTimerRef.current();

    const id = controlId(event);
    const transientDialDirection =
      event.control === "dial" && event.action !== "press" && event.action !== "release";

    if (transientDialDirection) {
      for (const directionId of DIAL_DIRECTION_CONTROLS) {
        const timer = transientTimersRef.current.get(directionId);
        if (timer !== undefined) window.clearTimeout(timer);
        transientTimersRef.current.delete(directionId);
      }
    }

    setPressedControls((current) => {
      if (transientDialDirection) {
        return nextPressedControls(current, id, true, DIAL_DIRECTION_CONTROLS);
      }

      const pressed = event.action !== "release";
      if (event.control === "joystick") {
        return nextPressedControls(current, id, pressed, CODEX_MICRO_DIRECTION_CONTROLS);
      }
      return nextPressedControls(current, id, pressed);
    });
    setLastAction(describeControl(event));
    setLastActionAt(Date.now());

    if (transientDialDirection) {
      const timer = window.setTimeout(() => {
        transientTimersRef.current.delete(id);
        setPressedControls((current) => {
          const next = new Set(current);
          next.delete(id);
          return next;
        });
      }, DIAL_DIRECTION_HOLD_MS);
      transientTimersRef.current.set(id, timer);
    }
  }, []);

  const handleMessage = useCallback(
    (message: CodexMicroParsedMessage) => {
      const label =
        message.kind === "control"
          ? "Parsed control message"
          : message.kind === "response"
            ? `RPC response ${String(message.response.id)}`
            : message.kind === "event"
              ? `Protocol event ${message.event.method}`
              : "Unknown protocol message";
      appendDiagnostic(
        message.kind === "unknown" ? "warning" : "input",
        label,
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
    retainedCodexMicroSession = undefined;
    clearTransientTimers();
    clearAutoDimTimer();
    clearBrightnessCommitTimer();
    previewActiveRef.current = false;
    isAutoDimmedRef.current = false;
    autoDimGateRef.current.invalidate();
    previewBeforeDimRef.current = undefined;
    ledStatesRef.current = offLedStates();
    setLedStates(ledStatesRef.current);
    setLedsAutoDimmed(false);
    setPressedControls(new Set());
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
    if (keepConnectedRef.current) {
      window.setTimeout(() => reconnectRef.current(), 500);
    }
  }, [
    appendDiagnostic,
    clearAutoDimTimer,
    clearBrightnessCommitTimer,
    clearTransientTimers,
    refreshGrantedDevices,
  ]);

  const closeSession = useCallback(
    async (options: { readonly turnOff: boolean; readonly resetUi: boolean }) => {
      attemptRef.current += 1;
      const client = clientRef.current;
      clientRef.current = undefined;
      if (retainedCodexMicroSession?.client === client) {
        retainedCodexMicroSession = undefined;
      }
      clearTransientTimers();
      clearAutoDimTimer();
      clearBrightnessCommitTimer();

      if (client) {
        if (options.turnOff && previewActiveRef.current && client.connected) {
          try {
            const turnedOff = await Promise.race([
              client.setThreadStatus(offLightUpdates()).then(() => true),
              new Promise<false>((resolve) => {
                window.setTimeout(() => resolve(false), 250);
              }),
            ]);
            appendDiagnostic(
              turnedOff ? "output" : "warning",
              turnedOff
                ? "Turned all Agent Key LEDs off before closing"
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

      previewActiveRef.current = false;
      isAutoDimmedRef.current = false;
      autoDimGateRef.current.invalidate();
      previewBeforeDimRef.current = undefined;
      ledStatesRef.current = offLedStates();
      if (options.resetUi && mountedRef.current) {
        setLedStates(ledStatesRef.current);
        setLedsAutoDimmed(false);
        setPressedControls(new Set());
        setConnectionState("disconnected");
        setProtocolState("idle");
        setInputMonitoringState("not-verified");
        setDevice(undefined);
        setErrorMessage(undefined);
      }
    },
    [appendDiagnostic, clearAutoDimTimer, clearBrightnessCommitTimer, clearTransientTimers],
  );

  const connectWithMode = useCallback(
    async (mode: "preferred" | "chooser" | "granted") => {
      const capabilityError = webHidCapabilityError();
      if (capabilityError) {
        setConnectionState("unsupported");
        setErrorMessage(connectionErrorMessage(capabilityError));
        return;
      }
      if (connectionInFlightRef.current) return;
      connectionInFlightRef.current = true;

      try {
        if (clientRef.current) {
          await closeSession({ turnOff: true, resetUi: true });
        }
        const attempt = ++attemptRef.current;
        setConnectionState("connecting");
        setProtocolState("idle");
        setInputMonitoringState("not-verified");
        setDevice(undefined);
        setLedsAutoDimmed(false);
        setErrorMessage(undefined);
        try {
          const connector =
            mode === "chooser"
              ? chooseCodexMicro
              : mode === "granted"
                ? connectGrantedCodexMicro
                : connectCodexMicro;
          const client = await connector(undefined, handlersRef.current);
          if (!mountedRef.current || attemptRef.current !== attempt) {
            await client.close();
            return;
          }

          clientRef.current = client;
          const info = client.deviceInfo;
          const nextDevice: CodexMicroDeviceSummary = {
            productName: info.productName,
            vendorId: info.vendorId,
            productId: info.productId,
            reportId: CODEX_MICRO_REPORT_ID,
            reportSize: CODEX_MICRO_REPORT_BODY_BYTES,
          };
          retainedCodexMicroSession = {
            client,
            device: nextDevice,
            protocolState: "checking",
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
            retainedCodexMicroSession = {
              client,
              device: probedDevice,
              protocolState: "ready",
            };
            setDevice(probedDevice);
            setProtocolState("ready");
            appendDiagnostic("info", "Protocol compatibility confirmed", safelyStringify(probe));
          } catch (error) {
            if (
              !mountedRef.current ||
              attemptRef.current !== attempt ||
              clientRef.current !== client
            ) {
              return;
            }
            retainedCodexMicroSession = {
              client,
              device: nextDevice,
              protocolState: "incompatible",
            };
            setProtocolState("incompatible");
            setErrorMessage(connectionErrorMessage(error));
            appendDiagnostic(
              "error",
              "Protocol compatibility check failed",
              errorDiagnosticDetail(error),
            );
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
        }
      } finally {
        connectionInFlightRef.current = false;
      }
    },
    [
      appendDiagnostic,
      closeSession,
      handleControl,
      handleMessage,
      handleRawReport,
      handleTransportDiagnostic,
      handleUnexpectedDisconnect,
      refreshGrantedDevices,
      updateConnectionIntent,
    ],
  );

  const disconnect = useCallback(async () => {
    updateConnectionIntent(false);
    await closeSession({ turnOff: true, resetUi: true });
    await refreshGrantedDevices();
  }, [closeSession, refreshGrantedDevices, updateConnectionIntent]);

  const applyLightUpdates = useCallback(
    async (
      updates: readonly CodexMicroLightUpdate[],
      nextStates: readonly CodexMicroLedState[],
      action: string,
      options: { readonly startAutoDim?: boolean; readonly clearPreview?: boolean } = {},
    ) => {
      const client = clientRef.current;
      if (!client) return;
      const attempt = attemptRef.current;
      const wasAutoDimmed = isAutoDimmedRef.current;
      const autoDimOperation = autoDimGateRef.current.invalidate();
      clearAutoDimTimer();
      isAutoDimmedRef.current = false;
      setLedsAutoDimmed(false);
      try {
        await client.setThreadStatus(updates);
        if (clientRef.current !== client || attemptRef.current !== attempt) return;
        const byKey = new Map(ledStatesRef.current.map((state) => [state.keyId, state]));
        for (const state of nextStates) byKey.set(state.keyId, state);
        const merged = CODEX_MICRO_AGENT_KEYS.map(
          (keyId) => byKey.get(keyId) ?? ledState(keyId, OFF_LED_PRESET, "solid"),
        );
        ledStatesRef.current = merged;
        setLedStates(merged);
        const hasPreview =
          hasVisibleLedPreview(merged, brightnessRef.current) && !options.clearPreview;
        previewActiveRef.current = hasPreview;
        isAutoDimmedRef.current = false;
        setLedsAutoDimmed(false);
        previewBeforeDimRef.current = hasPreview ? merged : undefined;
        if (options.startAutoDim !== false && hasPreview) {
          resetAutoDimTimerRef.current();
        } else if (!hasPreview) {
          clearAutoDimTimer();
        }
        appendDiagnostic("output", action, safelyStringify(updates));
      } catch (error) {
        if (!mountedRef.current || clientRef.current !== client || attemptRef.current !== attempt) {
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
      }
    },
    [appendDiagnostic, clearAutoDimTimer],
  );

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
      const preview = ledStatesRef.current;
      const autoDimOperation = autoDimGateRef.current.begin();
      previewBeforeDimRef.current = preview;
      isAutoDimmedRef.current = true;
      setLedsAutoDimmed(true);
      void client
        .setThreadStatus(offLightUpdates())
        .then(() => {
          if (
            !mountedRef.current ||
            clientRef.current !== client ||
            attemptRef.current !== attempt ||
            !autoDimGateRef.current.isCurrent(autoDimOperation)
          ) {
            return;
          }
          appendDiagnostic("output", "Auto-dim turned all Agent Key LEDs off");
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
          appendDiagnostic("warning", "Auto-dim failed", errorDiagnosticDetail(error));
          resetAutoDimTimerRef.current();
        });
    }, delay);
  }, [appendDiagnostic, clearAutoDimTimer]);

  const restoreAutoDimPreview = useCallback(() => {
    const client = clientRef.current;
    const preview = previewBeforeDimRef.current;
    if (
      !client ||
      !isAutoDimmedRef.current ||
      !preview ||
      !hasVisibleLedPreview(preview, brightnessRef.current)
    ) {
      return;
    }
    const attempt = attemptRef.current;
    const autoDimOperation = autoDimGateRef.current.tryBeginRestore();
    if (autoDimOperation === undefined) return;
    const updates = preview.map((state, index) =>
      lightUpdateFromState(index as CodexMicroLightUpdate["id"], state, brightnessRef.current),
    );
    void client
      .setThreadStatus(updates)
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
  }, [appendDiagnostic, resetAutoDimTimer]);

  const applyPreset = useCallback(
    (preset: CodexMicroLedPreset, keyId: CodexMicroAgentKeyId) => {
      const id = CODEX_MICRO_AGENT_KEYS.indexOf(keyId) as CodexMicroLightUpdate["id"];
      void applyLightUpdates(
        [lightUpdate(id, preset, ledEffect, brightnessRef.current)],
        [ledState(keyId, preset, ledEffect)],
        `Applied ${preset.label} to Agent Key ${id + 1}`,
      );
    },
    [applyLightUpdates, ledEffect],
  );

  const applyPresetToAll = useCallback(
    (preset: CodexMicroLedPreset) => {
      const updates = CODEX_MICRO_AGENT_KEYS.map((_, index) =>
        lightUpdate(index as CodexMicroLightUpdate["id"], preset, ledEffect, brightnessRef.current),
      );
      const states = CODEX_MICRO_AGENT_KEYS.map((keyId) => ledState(keyId, preset, ledEffect));
      void applyLightUpdates(updates, states, `Applied ${preset.label} to all Agent Keys`);
    },
    [applyLightUpdates, ledEffect],
  );

  const applyBoardPreview = useCallback(() => {
    const presets = CODEX_MICRO_LED_PRESETS.slice(0, 6);
    const updates = presets.map((preset, index) =>
      lightUpdate(index as CodexMicroLightUpdate["id"], preset, ledEffect, brightnessRef.current),
    );
    const states = presets.map((preset, index) =>
      ledState(CODEX_MICRO_AGENT_KEYS[index] as CodexMicroAgentKeyId, preset, ledEffect),
    );
    void applyLightUpdates(updates, states, "Applied six-state LED preview");
  }, [applyLightUpdates, ledEffect]);

  const allOff = useCallback(() => {
    const off = CODEX_MICRO_LED_PRESETS.find((preset) => preset.id === "off");
    if (!off) return;
    const updates = offLightUpdates();
    const states = CODEX_MICRO_AGENT_KEYS.map((keyId) => ledState(keyId, off, "solid"));
    void applyLightUpdates(updates, states, "Turned all Agent Key LEDs off", {
      clearPreview: true,
      startAutoDim: false,
    });
  }, [applyLightUpdates]);

  const changeBrightness = useCallback(
    (nextBrightness: number) => {
      const normalized = normalizeBrightness(nextBrightness);
      brightnessRef.current = normalized;
      setBrightness(normalized);
      clearBrightnessCommitTimer();
      brightnessCommitTimerRef.current = window.setTimeout(() => {
        brightnessCommitTimerRef.current = undefined;
        const states = ledStatesRef.current;
        const updates = states.map((state, index) =>
          lightUpdateFromState(index as CodexMicroLightUpdate["id"], state, brightnessRef.current),
        );
        void applyLightUpdates(updates, states, `Set LED brightness to ${normalized}%`);
      }, BRIGHTNESS_COMMIT_DELAY_MS);
    },
    [applyLightUpdates, clearBrightnessCommitTimer],
  );

  const changeAutoDim = useCallback(
    (minutes: CodexMicroAutoDimMinutes) => {
      autoDimMinutesRef.current = minutes;
      setAutoDimMinutes(minutes);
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
    resetAutoDimTimerRef.current = resetAutoDimTimer;
    restoreAutoDimPreviewRef.current = restoreAutoDimPreview;
  }, [resetAutoDimTimer, restoreAutoDimPreview]);

  useEffect(() => {
    handlersRef.current = {
      onControl: handleControl,
      onMessage: handleMessage,
      onRawReport: handleRawReport,
      onDiagnostic: handleTransportDiagnostic,
      onDisconnect: handleUnexpectedDisconnect,
    };
  }, [
    handleControl,
    handleMessage,
    handleRawReport,
    handleTransportDiagnostic,
    handleUnexpectedDisconnect,
  ]);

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
      void refreshGrantedDevices();
      if (keepConnectedRef.current && !clientRef.current?.connected) {
        reconnectRef.current();
      }
    };
    hid?.addEventListener("connect", handleDeviceConnectionChange);
    hid?.addEventListener("disconnect", handleDeviceConnectionChange);
    void refreshGrantedDevices();

    const retained = retainedCodexMicroSession;
    if (retained?.client.connected) {
      retained.client.replaceHandlers(handlersRef.current);
      clientRef.current = retained.client;
      setDevice(retained.device);
      setConnectionState("connected");
      setProtocolState(retained.protocolState);
      setErrorMessage(undefined);
      appendDiagnostic("info", "Reused the persistent Codex Micro HID session");
    } else {
      retainedCodexMicroSession = undefined;
      if (keepConnectedRef.current) {
        window.setTimeout(() => reconnectRef.current(), 0);
      }
    }

    return () => {
      mountedRef.current = false;
      hid?.removeEventListener("connect", handleDeviceConnectionChange);
      hid?.removeEventListener("disconnect", handleDeviceConnectionChange);
      clearTransientTimers();
      clearAutoDimTimer();
      clearBrightnessCommitTimer();
      const client = clientRef.current;
      if (client && keepConnectedRef.current && client.connected) {
        attemptRef.current += 1;
        clientRef.current = undefined;
        client.replaceHandlers({});
      } else {
        void closeSession({ turnOff: true, resetUi: false });
      }
    };
  }, [
    appendDiagnostic,
    clearAutoDimTimer,
    clearBrightnessCommitTimer,
    clearTransientTimers,
    closeSession,
    refreshGrantedDevices,
  ]);

  return (
    <CodexMicroSettings
      connectionState={connectionState}
      protocolState={protocolState}
      grantedDeviceCount={grantedDeviceCount}
      keepConnected={keepConnected}
      inputMonitoringState={inputMonitoringState}
      brightness={brightness}
      autoDimMinutes={autoDimMinutes}
      pressedControls={pressedControls}
      ledEffect={ledEffect}
      ledStates={ledStates}
      ledsAutoDimmed={ledsAutoDimmed}
      diagnostics={diagnostics}
      {...(device ? { device } : {})}
      {...(errorMessage ? { errorMessage } : {})}
      {...(lastAction ? { lastAction } : {})}
      {...(lastActionAt === undefined ? {} : { lastActionAt })}
      onConnect={() => void connectWithMode("preferred")}
      onChooseAnotherDevice={() => void connectWithMode("chooser")}
      onDisconnect={() => void disconnect()}
      onOpenInputMonitoringSettings={openInputMonitoringSettings}
      onBrightnessChange={changeBrightness}
      onAutoDimChange={changeAutoDim}
      onLedEffectChange={setLedEffect}
      onApplyPreset={applyPreset}
      onApplyPresetToAll={applyPresetToAll}
      onApplyBoardPreview={applyBoardPreview}
      onAllOff={allOff}
      onClearDiagnostics={() => setDiagnostics([])}
    />
  );
}
