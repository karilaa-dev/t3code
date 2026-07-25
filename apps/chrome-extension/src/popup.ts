import {
  CODEX_MICRO_EXTENSION_SOURCE,
  isCodexMicroExtensionEnvelope,
  type CodexMicroExtensionSnapshot,
} from "@t3tools/codex-micro/bridge";
import { CODEX_MICRO_FILTER } from "@t3tools/codex-micro/protocol";
import type { HidLike } from "@t3tools/codex-micro/types";

import { chromeApi } from "./chrome";
import {
  customContentScriptId,
  extensionHostPattern,
  isBuiltInT3Origin,
  parseHttpUrl,
} from "./origin";

function element<T extends HTMLElement>(id: string): T {
  const value = document.querySelector<T>(`#${id}`);
  if (!value) throw new Error(`Missing popup element #${id}`);
  return value;
}

const connectionChip = element<HTMLSpanElement>("connection-chip");
const connectionLabel = element<HTMLSpanElement>("connection-label");
const deviceCard = document.querySelector<HTMLElement>(".device-card");
const deviceName = element<HTMLElement>("device-name");
const deviceMeta = element<HTMLElement>("device-meta");
const deviceDetail = element<HTMLElement>("device-detail");
const primaryAction = element<HTMLButtonElement>("primary-action");
const disconnectAction = element<HTMLButtonElement>("disconnect-action");
const siteName = element<HTMLElement>("site-name");
const siteDetail = element<HTMLElement>("site-detail");
const siteAction = element<HTMLButtonElement>("site-action");
const openT3Settings = element<HTMLButtonElement>("open-t3-settings");
const message = element<HTMLElement>("message");

const port = chromeApi.runtime.connect({ name: "codex-micro-popup" });
let currentSnapshot: CodexMicroExtensionSnapshot | undefined;
let activeUrl: URL | undefined;
let activeTabId: number | undefined;
let activeSiteEnabled = false;

function showMessage(text: string): void {
  message.textContent = text;
  message.hidden = false;
}

function clearMessage(): void {
  message.hidden = true;
  message.textContent = "";
}

function renderSnapshot(snapshot: CodexMicroExtensionSnapshot): void {
  currentSnapshot = snapshot;
  connectionChip.dataset.state = snapshot.connectionState;
  connectionLabel.textContent =
    snapshot.protocolState === "ready"
      ? "Connected"
      : snapshot.connectionState === "connecting"
        ? "Linking"
        : snapshot.connectionState === "error"
          ? "Attention"
          : "Offline";
  deviceCard?.setAttribute("data-connected", String(snapshot.protocolState === "ready"));
  deviceName.textContent = snapshot.device?.productName ?? "Codex Micro";
  deviceMeta.textContent = snapshot.device
    ? [
        snapshot.device.protocolVersion && `Firmware ${snapshot.device.protocolVersion}`,
        snapshot.device.batteryPercentage === undefined
          ? undefined
          : `${String(snapshot.device.batteryPercentage)}% battery`,
      ]
        .filter(Boolean)
        .join(" · ") || "Official hardware detected"
    : snapshot.grantedDeviceCount > 0
      ? "Approved in Chrome · ready to reconnect"
      : "No extension grant yet";
  deviceDetail.textContent =
    snapshot.errorMessage ??
    (snapshot.protocolState === "ready"
      ? "The focused T3 Code tab now owns controls and lighting."
      : "Select your official Codex Micro once. The focused T3 Code tab takes control.");
  primaryAction.textContent =
    snapshot.protocolState === "ready"
      ? "Choose another Codex Micro"
      : snapshot.grantedDeviceCount > 0
        ? "Connect approved device"
        : "Select Codex Micro";
  primaryAction.disabled = snapshot.connectionState === "connecting";
  primaryAction.hidden = false;
  disconnectAction.hidden = snapshot.protocolState !== "ready";
}

async function refreshActiveSite(): Promise<void> {
  const [tab] = await chromeApi.tabs.query({ active: true, currentWindow: true });
  activeTabId = tab?.id;
  activeUrl = parseHttpUrl(tab?.url);
  if (!activeUrl) {
    siteName.textContent = "No web page selected";
    siteDetail.textContent = "Open a T3 Code tab to use the device.";
    siteAction.hidden = true;
    openT3Settings.disabled = true;
    return;
  }

  siteName.textContent = activeUrl.host;
  const pattern = extensionHostPattern(activeUrl);
  activeSiteEnabled =
    isBuiltInT3Origin(activeUrl) ||
    (await chromeApi.permissions.contains({
      origins: [pattern],
    }));
  siteDetail.textContent = activeSiteEnabled
    ? "Codex Micro bridge enabled for this host."
    : "Self-hosted site access is not approved.";
  siteAction.hidden = activeSiteEnabled;
  siteAction.textContent = "Enable";
  openT3Settings.disabled = !activeSiteEnabled;
}

async function selectDevice(): Promise<void> {
  clearMessage();
  const hid = (navigator as Navigator & { readonly hid?: HidLike }).hid;
  if (!hid) {
    showMessage("WebHID is unavailable. Use desktop Chrome 117 or newer.");
    return;
  }
  primaryAction.disabled = true;
  try {
    const selected = await hid.requestDevice({ filters: [CODEX_MICRO_FILTER] });
    if (selected.length === 0) return;
    port.postMessage({ type: "device-granted" });
    showMessage("Permission granted. Opening and checking Codex Micro…");
  } catch (error) {
    const name =
      typeof error === "object" && error !== null && "name" in error ? String(error.name) : "Error";
    if (name !== "NotFoundError" && name !== "AbortError") {
      showMessage("Chrome could not grant Codex Micro. Check browser device permissions.");
    }
  } finally {
    primaryAction.disabled = currentSnapshot?.connectionState === "connecting";
  }
}

async function enableCurrentSite(): Promise<void> {
  if (!activeUrl || activeTabId === undefined || activeSiteEnabled) return;
  clearMessage();
  const pattern = extensionHostPattern(activeUrl);
  const granted = await chromeApi.permissions.request({ origins: [pattern] });
  if (!granted) {
    showMessage("Site access was not granted.");
    return;
  }
  const id = customContentScriptId(pattern);
  const existing = await chromeApi.scripting.getRegisteredContentScripts({ ids: [id] });
  if (existing.length === 0) {
    await chromeApi.scripting.registerContentScripts([
      {
        id,
        js: ["content-script.js"],
        matches: [pattern],
        allFrames: false,
        persistAcrossSessions: true,
        runAt: "document_start",
      },
    ]);
  }
  await chromeApi.tabs.reload(activeTabId);
  activeSiteEnabled = true;
  await refreshActiveSite();
  showMessage("Site enabled and reloaded. Open Codex Micro settings to finish.");
}

port.onMessage.addListener((value) => {
  if (
    !isCodexMicroExtensionEnvelope(value) ||
    value.source !== CODEX_MICRO_EXTENSION_SOURCE ||
    value.event.type !== "snapshot"
  ) {
    return;
  }
  renderSnapshot(value.event.snapshot);
});

primaryAction.addEventListener("click", () => {
  if (currentSnapshot?.protocolState === "ready") void selectDevice();
  else if ((currentSnapshot?.grantedDeviceCount ?? 0) > 0) port.postMessage({ type: "connect" });
  else void selectDevice();
});

disconnectAction.addEventListener("click", () => {
  clearMessage();
  port.postMessage({ type: "disconnect" });
});

siteAction.addEventListener("click", () => void enableCurrentSite());
openT3Settings.addEventListener("click", () => {
  if (!activeUrl) return;
  void chromeApi.tabs.create({
    url: new URL("/settings/codex-micro", activeUrl.origin).toString(),
    active: true,
  });
});

void refreshActiveSite();
port.postMessage({ type: "refresh" });
