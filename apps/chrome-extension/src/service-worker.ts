import {
  CODEX_MICRO_BRIDGE_VERSION,
  CODEX_MICRO_EXTENSION_SOURCE,
  isCodexMicroPageEnvelope,
  type CodexMicroBridgeEvent,
  type CodexMicroExtensionDevice,
  type CodexMicroExtensionEnvelope,
  type CodexMicroExtensionSnapshot,
  type CodexMicroPageEnvelope,
} from "@t3tools/codex-micro/bridge";
import {
  CodexMicroLightingSnapshotWriter,
  type CodexMicroLightingSnapshot,
} from "@t3tools/codex-micro/lightingWriter";
import {
  CODEX_MICRO_REPORT_BODY_BYTES,
  CODEX_MICRO_REPORT_ID,
} from "@t3tools/codex-micro/protocol";
import type {
  CodexMicroClientHandlers,
  CodexMicroControlEvent,
  CodexMicroDiagnostic,
} from "@t3tools/codex-micro/types";
import {
  CodexMicroClient,
  CodexMicroError,
  connectGrantedCodexMicro,
  getDefaultWebHidEnvironment,
  getGrantedCodexMicroDevices,
} from "@t3tools/codex-micro/webhid";

import { chromeApi, type ChromePort } from "./chrome";
import { extensionHostPattern, isBuiltInT3Origin } from "./origin";
import {
  CODEX_MICRO_EXTENSION_STORAGE_KEY,
  CodexMicroTabRegistry,
  DEFAULT_STORED_CODEX_MICRO_STATE,
  normalizeStoredCodexMicroState,
  seedStoredCodexMicroState,
  withAutoDim,
  withBrightness,
  withConfiguration,
  withKeepConnected,
  type StoredCodexMicroStateV1,
} from "./runtime";

interface PageConnection {
  readonly id: string;
  readonly port: ChromePort;
  readonly tabId: number;
  readonly windowId: number;
  readonly url: string;
}

const OFF_LIGHTING: CodexMicroLightingSnapshot = {
  rgb: {
    keys: { e: 0, b: 0, s: 1, m: 0, c: 0 },
    ambient: { e: 0, b: 0, s: 1, m: 0, c: 0 },
  },
  agents: [0, 1, 2, 3, 4, 5].map((id) => ({
    id: id as 0 | 1 | 2 | 3 | 4 | 5,
    c: 0,
    b: 0,
    e: 0,
  })),
};

const pageConnections = new Map<string, PageConnection>();
const popupPorts = new Set<ChromePort>();
const registry = new CodexMicroTabRegistry();
const lightingWriter = new CodexMicroLightingSnapshotWriter();

let storedState: StoredCodexMicroStateV1 = DEFAULT_STORED_CODEX_MICRO_STATE;
let connectionState: CodexMicroExtensionSnapshot["connectionState"] = "disconnected";
let protocolState: CodexMicroExtensionSnapshot["protocolState"] = "idle";
let grantedDeviceCount = 0;
let device: CodexMicroExtensionDevice | undefined;
let errorMessage: string | undefined;
let client: CodexMicroClient | undefined;
let initialization: Promise<void> | undefined;
let connectionAttempt: Promise<void> | undefined;
let previousActiveClientId: string | undefined;
let nextConnectionId = 1;

function envelope(event: CodexMicroBridgeEvent): CodexMicroExtensionEnvelope {
  return {
    source: CODEX_MICRO_EXTENSION_SOURCE,
    version: CODEX_MICRO_BRIDGE_VERSION,
    event,
  };
}

function safelyPost(port: ChromePort, event: CodexMicroBridgeEvent): void {
  try {
    port.postMessage(envelope(event));
  } catch {
    // The disconnect event owns cleanup. A closing tab can race this broadcast.
  }
}

function snapshot(active: boolean): CodexMicroExtensionSnapshot {
  return {
    configuration: storedState.configuration,
    brightness: storedState.brightness,
    autoDimMinutes: storedState.autoDimMinutes,
    keepConnected: storedState.keepConnected,
    initialized: storedState.initialized,
    connectionState,
    protocolState,
    grantedDeviceCount,
    active,
    ...(device ? { device } : {}),
    ...(errorMessage ? { errorMessage } : {}),
  };
}

function broadcastState(): void {
  const activeId = registry.active?.id;
  for (const connection of pageConnections.values()) {
    safelyPost(connection.port, {
      type: "snapshot",
      snapshot: snapshot(connection.id === activeId),
    });
  }
  for (const port of popupPorts) {
    safelyPost(port, { type: "snapshot", snapshot: snapshot(false) });
  }
}

function sendDiagnostic(diagnostic: CodexMicroDiagnostic): void {
  const activeConnection = pageConnections.get(registry.active?.id ?? "");
  if (activeConnection) safelyPost(activeConnection.port, { type: "diagnostic", diagnostic });
}

function sendControl(event: CodexMicroControlEvent): void {
  const activeConnection = pageConnections.get(registry.active?.id ?? "");
  if (activeConnection) safelyPost(activeConnection.port, { type: "control", event });
}

async function persistState(): Promise<void> {
  await chromeApi.storage.local.set({ [CODEX_MICRO_EXTENSION_STORAGE_KEY]: storedState });
}

async function refreshGrantedDevices(): Promise<void> {
  try {
    grantedDeviceCount = (await getGrantedCodexMicroDevices()).length;
  } catch {
    grantedDeviceCount = 0;
  }
  broadcastState();
}

function probeVersion(value: unknown): string | undefined {
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (typeof value !== "object" || value === null) return undefined;
  for (const key of ["version", "firmware", "firmwareVersion"] as const) {
    const candidate = (value as Record<string, unknown>)[key];
    if (typeof candidate === "string" || typeof candidate === "number") return String(candidate);
  }
  return undefined;
}

function userFacingError(error: unknown): string {
  if (error instanceof CodexMicroError) {
    switch (error.code) {
      case "no-device":
        return "Select Codex Micro from the extension before connecting.";
      case "open-failed":
      case "protected-report":
        return "Chrome could not open Codex Micro. Allow Chrome in macOS Input Monitoring and close other apps using the device.";
      case "request-timeout":
        return "Codex Micro connected but did not answer the compatibility check.";
      default:
        return error.message;
    }
  }
  return error instanceof Error ? error.message : "Could not connect Codex Micro.";
}

const handlers: CodexMicroClientHandlers = {
  onControl: sendControl,
  onDiagnostic: sendDiagnostic,
  onMessage(message) {
    if (message.kind === "unknown") {
      sendDiagnostic({
        level: "warning",
        code: "unknown-message",
        message: message.reason,
      });
    }
  },
  onDisconnect() {
    client = undefined;
    lightingWriter.setTransport(undefined);
    connectionState = "disconnected";
    protocolState = "idle";
    device = undefined;
    errorMessage = storedState.keepConnected
      ? "Codex Micro disconnected. Waiting for it to become available."
      : undefined;
    broadcastState();
  },
};

async function applyLighting(lighting: CodexMicroLightingSnapshot): Promise<void> {
  if (!client?.connected || protocolState !== "ready") return;
  await lightingWriter.write(lighting);
}

async function synchronizeOwnershipAndLighting(): Promise<void> {
  const active = registry.active;
  if (previousActiveClientId === active?.id) {
    broadcastState();
    return;
  }
  previousActiveClientId = active?.id;
  for (const connection of pageConnections.values()) {
    safelyPost(connection.port, { type: "ownership", active: connection.id === active?.id });
  }
  try {
    await applyLighting(active?.lighting ?? OFF_LIGHTING);
  } catch (error) {
    sendDiagnostic({
      level: "warning",
      code: "lighting-owner-switch-failed",
      message: userFacingError(error),
    });
  }
  broadcastState();
}

async function connectGranted(): Promise<void> {
  if (connectionAttempt) return connectionAttempt;
  if (client?.connected && protocolState === "ready") return;
  connectionAttempt = (async () => {
    connectionState = "connecting";
    protocolState = "idle";
    errorMessage = undefined;
    broadcastState();
    try {
      const nextClient = await connectGrantedCodexMicro(undefined, { ...handlers });
      client = nextClient;
      lightingWriter.setTransport(nextClient);
      connectionState = "connected";
      protocolState = "checking";
      const info = nextClient.deviceInfo;
      device = {
        productName: info.productName,
        vendorId: info.vendorId,
        productId: info.productId,
        reportId: CODEX_MICRO_REPORT_ID,
        reportSize: CODEX_MICRO_REPORT_BODY_BYTES,
      };
      broadcastState();
      const probe = await nextClient.probe();
      const version = probeVersion(probe.version) ?? probe.deviceStatus.firmware;
      device = {
        ...device,
        ...(version ? { protocolVersion: version } : {}),
        ...(probe.deviceStatus.batteryPercent === undefined
          ? {}
          : { batteryPercentage: probe.deviceStatus.batteryPercent }),
        ...(probe.deviceStatus.charging === undefined
          ? {}
          : { charging: probe.deviceStatus.charging }),
        ...(probe.deviceStatus.profile === undefined
          ? {}
          : { profile: String(probe.deviceStatus.profile) }),
        ...(probe.deviceStatus.layer === undefined ? {} : { layer: probe.deviceStatus.layer }),
      };
      protocolState = "ready";
      storedState = withKeepConnected(storedState, true);
      await persistState();
      await refreshGrantedDevices();
      await applyLighting(registry.active?.lighting ?? OFF_LIGHTING);
      errorMessage = undefined;
    } catch (error) {
      lightingWriter.setTransport(undefined);
      if (client) {
        try {
          await client.close();
        } catch {
          // The original connection error is more useful.
        }
      }
      client = undefined;
      device = undefined;
      connectionState =
        error instanceof CodexMicroError && error.code === "no-device" ? "disconnected" : "error";
      protocolState =
        error instanceof CodexMicroError && error.code === "rpc-error" ? "incompatible" : "idle";
      errorMessage = userFacingError(error);
      throw error;
    } finally {
      connectionAttempt = undefined;
      broadcastState();
    }
  })();
  return connectionAttempt;
}

async function closeCurrentDevice(keepConnected: boolean): Promise<void> {
  storedState = withKeepConnected(storedState, keepConnected);
  await persistState();
  const current = client;
  client = undefined;
  if (current?.connected) {
    try {
      await current.setRgbConfig(OFF_LIGHTING.rgb);
    } catch {
      // Closing the transport still takes priority over an all-off failure.
    }
    try {
      await current.setThreadStatus(OFF_LIGHTING.agents);
    } catch {
      // Closing the transport still takes priority over an all-off failure.
    }
    try {
      await current.close();
    } catch {
      // Chrome can report a disconnect while USB removal is already in progress.
    }
  }
  lightingWriter.setTransport(undefined);
  connectionState = "disconnected";
  protocolState = "idle";
  device = undefined;
  errorMessage = undefined;
  broadcastState();
}

async function disconnectDevice(): Promise<void> {
  await closeCurrentDevice(false);
}

async function reconnectAfterGrant(): Promise<void> {
  await closeCurrentDevice(true);
  await refreshGrantedDevices();
  await connectGranted();
}

async function openSetup(): Promise<void> {
  await chromeApi.tabs.create({
    url: chromeApi.runtime.getURL("popup.html?setup=1"),
    active: true,
  });
}

async function isAllowedPage(urlText: string): Promise<boolean> {
  try {
    const url = new URL(urlText);
    if (isBuiltInT3Origin(url)) return true;
    return chromeApi.permissions.contains({ origins: [extensionHostPattern(url)] });
  } catch {
    return false;
  }
}

function requestError(
  connection: PageConnection,
  requestId: string,
  code: Extract<CodexMicroBridgeEvent, { type: "error" }>["code"],
  message: string,
): void {
  safelyPost(connection.port, { type: "error", code, message, requestId });
}

function requireActive(connection: PageConnection, requestId: string): boolean {
  if (registry.active?.id === connection.id) return true;
  requestError(
    connection,
    requestId,
    "not-active",
    "Focus this T3 Code tab before changing Codex Micro.",
  );
  return false;
}

async function handlePageRequest(
  connection: PageConnection,
  message: CodexMicroPageEnvelope,
): Promise<void> {
  const { request, requestId } = message;
  try {
    switch (request.type) {
      case "hello":
        storedState = seedStoredCodexMicroState(storedState, request.seed);
        await persistState();
        break;
      case "connect":
        try {
          await connectGranted();
        } catch (error) {
          if (error instanceof CodexMicroError && error.code === "no-device") {
            await openSetup();
            requestError(
              connection,
              requestId,
              "permission-required",
              "Select Codex Micro in the extension setup tab.",
            );
            return;
          }
          throw error;
        }
        break;
      case "open-setup":
        await openSetup();
        break;
      case "disconnect":
        if (!requireActive(connection, requestId)) return;
        await disconnectDevice();
        break;
      case "set-configuration":
        if (!requireActive(connection, requestId)) return;
        storedState = withConfiguration(storedState, request.configuration);
        await persistState();
        break;
      case "set-brightness":
        if (!requireActive(connection, requestId)) return;
        storedState = withBrightness(storedState, request.brightness);
        await persistState();
        break;
      case "set-auto-dim":
        if (!requireActive(connection, requestId)) return;
        storedState = withAutoDim(storedState, request.minutes);
        await persistState();
        break;
      case "set-lighting":
        registry.updateLighting(connection.id, request.snapshot);
        if (registry.active?.id === connection.id) await applyLighting(request.snapshot);
        break;
      case "all-off":
        if (!requireActive(connection, requestId)) return;
        registry.updateLighting(connection.id, OFF_LIGHTING);
        await applyLighting(OFF_LIGHTING);
        break;
      case "clear-diagnostics":
        break;
      case "client-activity":
        registry.updateActivity(connection.id, request.visible, request.focused);
        await synchronizeOwnershipAndLighting();
        break;
    }
    safelyPost(connection.port, { type: "response", requestId });
    broadcastState();
  } catch (error) {
    requestError(connection, requestId, "internal", userFacingError(error));
  }
}

async function attachPagePort(port: ChromePort): Promise<void> {
  await initialize();
  const sender = port.sender;
  const tabId = sender?.tab?.id;
  const windowId = sender?.tab?.windowId;
  const url = sender?.url ?? sender?.tab?.url;
  if (
    sender?.frameId !== 0 ||
    tabId === undefined ||
    windowId === undefined ||
    !url ||
    !(await isAllowedPage(url))
  ) {
    port.disconnect();
    return;
  }

  const id = `${String(tabId)}:${sender.documentId ?? String(nextConnectionId++)}`;
  const connection: PageConnection = { id, port, tabId, windowId, url };
  pageConnections.set(id, connection);
  registry.upsert({ id, tabId, windowId, visible: false, focused: false });
  port.onMessage.addListener((message) => {
    if (!isCodexMicroPageEnvelope(message)) {
      requestError(connection, "unknown", "invalid-message", "Invalid Codex Micro bridge message.");
      return;
    }
    void handlePageRequest(connection, message);
  });
  port.onDisconnect.addListener(() => {
    pageConnections.delete(id);
    registry.remove(id);
    void synchronizeOwnershipAndLighting();
  });
  safelyPost(port, { type: "snapshot", snapshot: snapshot(false) });
}

async function attachPopupPort(port: ChromePort): Promise<void> {
  await initialize();
  popupPorts.add(port);
  port.onMessage.addListener((message) => {
    if (typeof message !== "object" || message === null || !("type" in message)) return;
    const type = (message as { readonly type?: unknown }).type;
    if (type === "device-granted") {
      void reconnectAfterGrant().catch(() => undefined);
    } else if (type === "connect") {
      void connectGranted().catch(() => undefined);
    } else if (type === "disconnect") {
      void disconnectDevice();
    } else if (type === "refresh") {
      void refreshGrantedDevices();
    }
  });
  port.onDisconnect.addListener(() => popupPorts.delete(port));
  safelyPost(port, { type: "snapshot", snapshot: snapshot(false) });
}

async function initialize(): Promise<void> {
  if (initialization) return initialization;
  initialization = (async () => {
    const stored = await chromeApi.storage.local.get(CODEX_MICRO_EXTENSION_STORAGE_KEY);
    storedState = normalizeStoredCodexMicroState(stored[CODEX_MICRO_EXTENSION_STORAGE_KEY]);
    await refreshGrantedDevices();
    const activeTabs = await chromeApi.tabs.query({ active: true, currentWindow: true });
    const activeTab = activeTabs[0];
    registry.setBrowserFocus(activeTab?.id, activeTab?.windowId);
    if (storedState.keepConnected) await connectGranted().catch(() => undefined);
  })();
  return initialization;
}

chromeApi.runtime.onConnect.addListener((port) => {
  if (port.name === "codex-micro-page") void attachPagePort(port);
  else if (port.name === "codex-micro-popup") void attachPopupPort(port);
});

chromeApi.tabs.onActivated.addListener(({ tabId, windowId }) => {
  registry.setActiveTab(tabId, windowId);
  void synchronizeOwnershipAndLighting();
});

chromeApi.tabs.onRemoved.addListener((tabId) => {
  registry.removeTab(tabId);
  void synchronizeOwnershipAndLighting();
});

chromeApi.windows.onFocusChanged.addListener((windowId) => {
  if (windowId === chromeApi.windows.WINDOW_ID_NONE) {
    registry.setFocusedWindow(undefined);
    void synchronizeOwnershipAndLighting();
    return;
  }
  void chromeApi.tabs.query({ active: true, windowId }).then(([activeTab]) => {
    registry.setBrowserFocus(activeTab?.id, windowId);
    return synchronizeOwnershipAndLighting();
  });
});

const hid = getDefaultWebHidEnvironment().hid;
hid?.addEventListener("connect", () => {
  void refreshGrantedDevices();
  if (storedState.keepConnected && !client?.connected) void connectGranted().catch(() => undefined);
});
hid?.addEventListener("disconnect", () => {
  void refreshGrantedDevices();
});

void initialize();
