import { afterEach, beforeEach, describe, expect, it } from "@effect/vitest";

import {
  CODEX_MICRO_BRIDGE_VERSION,
  CODEX_MICRO_EXTENSION_SOURCE,
  CODEX_MICRO_PAGE_SOURCE,
} from "@t3tools/codex-micro/bridge";
import { CODEX_MICRO_DEFAULT_CONFIGURATION } from "@t3tools/codex-micro/configuration";

import { CodexMicroExtensionBridge } from "./extensionBridge";

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;

beforeEach(() => {
  const events = new EventTarget();
  const fakeDocument = Object.assign(new EventTarget(), {
    visibilityState: "visible",
    hasFocus: () => true,
  });
  const fakeWindow = {
    location: { origin: "https://app.t3.codes" },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    setTimeout,
    clearTimeout,
    postMessage(data: unknown, origin: string) {
      const event = new Event("message");
      Object.defineProperties(event, {
        data: { value: data },
        origin: { value: origin },
        source: { value: fakeWindow },
      });
      events.dispatchEvent(event);
    },
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: fakeWindow });
  Object.defineProperty(globalThis, "document", { configurable: true, value: fakeDocument });
});

afterEach(() => {
  if (originalWindow === undefined) Reflect.deleteProperty(globalThis, "window");
  else Object.defineProperty(globalThis, "window", { configurable: true, value: originalWindow });
  if (originalDocument === undefined) Reflect.deleteProperty(globalThis, "document");
  else
    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: originalDocument,
    });
});

describe("CodexMicroExtensionBridge", () => {
  it("falls back when no extension content script answers", async () => {
    const bridge = await CodexMicroExtensionBridge.detect(
      {
        configuration: CODEX_MICRO_DEFAULT_CONFIGURATION,
        brightness: 100,
        autoDimMinutes: 3,
      },
      {},
    );
    expect(bridge).toBeUndefined();
  });

  it("accepts a versioned extension snapshot and seeds the bridge", async () => {
    const listener = (event: MessageEvent<unknown>): void => {
      const value = event.data;
      if (
        typeof value !== "object" ||
        value === null ||
        !("source" in value) ||
        value.source !== CODEX_MICRO_PAGE_SOURCE
      ) {
        return;
      }
      if (!("requestId" in value) || typeof value.requestId !== "string") return;
      const requestId = value.requestId;
      window.postMessage(
        {
          source: CODEX_MICRO_EXTENSION_SOURCE,
          version: CODEX_MICRO_BRIDGE_VERSION,
          event: {
            type: "snapshot",
            snapshot: {
              configuration: CODEX_MICRO_DEFAULT_CONFIGURATION,
              brightness: 100,
              autoDimMinutes: 3,
              keepConnected: false,
              initialized: true,
              connectionState: "disconnected",
              protocolState: "idle",
              grantedDeviceCount: 0,
              active: true,
            },
          },
        },
        window.location.origin,
      );
      window.postMessage(
        {
          source: CODEX_MICRO_EXTENSION_SOURCE,
          version: CODEX_MICRO_BRIDGE_VERSION,
          event: { type: "response", requestId },
        },
        window.location.origin,
      );
    };
    window.addEventListener("message", listener);
    const bridge = await CodexMicroExtensionBridge.detect(
      {
        configuration: CODEX_MICRO_DEFAULT_CONFIGURATION,
        brightness: 100,
        autoDimMinutes: 3,
      },
      {},
    );
    window.removeEventListener("message", listener);
    expect(bridge?.snapshot?.initialized).toBe(true);
    bridge?.dispose();
  });
});
