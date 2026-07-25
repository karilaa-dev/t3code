import {
  CODEX_MICRO_BRIDGE_VERSION,
  CODEX_MICRO_EXTENSION_SOURCE,
  isCodexMicroExtensionEnvelope,
  isCodexMicroPageEnvelope,
  type CodexMicroExtensionEnvelope,
} from "@t3tools/codex-micro/bridge";

import { chromeApi, type ChromePort } from "./chrome";

let port: ChromePort | undefined;
let reconnectTimer: number | undefined;

function postToPage(message: CodexMicroExtensionEnvelope): void {
  window.postMessage(message, window.location.origin);
}

function connect(): void {
  if (port) return;
  const nextPort = chromeApi.runtime.connect({ name: "codex-micro-page" });
  port = nextPort;
  nextPort.onMessage.addListener((message) => {
    if (isCodexMicroExtensionEnvelope(message)) postToPage(message);
  });
  nextPort.onDisconnect.addListener(() => {
    if (port !== nextPort) return;
    port = undefined;
    postToPage({
      source: CODEX_MICRO_EXTENSION_SOURCE,
      version: CODEX_MICRO_BRIDGE_VERSION,
      event: {
        type: "error",
        code: "internal",
        message: "Codex Micro extension restarted; reconnecting.",
      },
    });
    if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = undefined;
      connect();
    }, 500);
  });
}

window.addEventListener("message", (event: MessageEvent<unknown>) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  if (!isCodexMicroPageEnvelope(event.data)) return;
  connect();
  port?.postMessage(event.data);
});

connect();
