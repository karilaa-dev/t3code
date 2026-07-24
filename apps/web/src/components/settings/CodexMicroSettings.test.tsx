import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { CodexMicroSettings } from "./CodexMicroSettings";

describe("CodexMicroSettings", () => {
  it("renders the disconnected reference rows with hardware writes disabled", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings connectionState="disconnected" grantedDeviceCount={1} />,
    );

    expect(markup).toContain("One previously approved Codex Micro is ready to reconnect.");
    expect(markup).toContain("Not verified");
    expect(markup).toContain('aria-label="Codex Micro brightness"');
    expect(markup).toContain('aria-label="Codex Micro auto-dim"');
    expect(markup).toContain("Connect to enable");
    expect(markup).toContain("disabled");
  });

  it("renders parsed battery and inferred Input Monitoring attention state", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings
        connectionState="error"
        inputMonitoringState="needs-attention"
        device={{
          productName: "Codex Micro",
          vendorId: 0x303a,
          productId: 0x8360,
          reportId: 6,
          reportSize: 63,
          batteryPercentage: 84,
          charging: true,
          profile: "0",
          layer: 1,
        }}
        onOpenInputMonitoringSettings={() => undefined}
      />,
    );

    expect(markup).toContain("84%");
    expect(markup).toContain('aria-label="Charging"');
    expect(markup).toContain("Profile 0 · Layer 1");
    expect(markup).toContain("Needs attention");
    expect(markup).toContain("Open Settings");
  });

  it("shows persistent auto-reconnect intent without reopening a chooser", () => {
    const waitingMarkup = renderToStaticMarkup(
      <CodexMicroSettings connectionState="disconnected" keepConnected grantedDeviceCount={0} />,
    );
    const connectedMarkup = renderToStaticMarkup(
      <CodexMicroSettings connectionState="connected" protocolState="ready" keepConnected />,
    );

    expect(waitingMarkup).toContain("It will reconnect automatically.");
    expect(connectedMarkup).toContain("Auto-reconnect on");
  });

  it("marks pressed physical controls in the board visualization", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings
        pressedControls={
          new Set(["agent-1", "command-2", "command-7", "joystick-up", "dial-clockwise"])
        }
        lastAction="Dial turned clockwise"
        lastActionAt={Date.UTC(2026, 6, 23, 12, 0, 0)}
      />,
    );

    expect(markup).toContain('aria-label="Change Agent Key 1 color"');
    expect(markup).toContain("Dial turned clockwise");
    expect(markup).toContain("Edit APPR command key");
    expect(markup).toContain("Edit CODEX command key");
    expect(markup).toContain("Edit analog stick mappings");
    expect(markup).toContain("rotate-[38deg]");
    expect(markup).toContain("duration-250");
  });

  it("keeps the LED panel all-at-once and exposes per-key color menus", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings connectionState="connected" protocolState="ready" />,
    );

    expect(markup).toContain('aria-label="Change Agent Key 1 color"');
    expect(markup).toContain('aria-label="Change Agent Key 6 color"');
    expect(markup).toContain("Apply to all");
    expect(markup).not.toContain("Apply one");
    expect(markup).not.toContain("Select Agent Key");
  });

  it("defaults to one wide Voice bottom button", () => {
    const markup = renderToStaticMarkup(<CodexMicroSettings />);

    expect(markup).toContain('aria-label="Bottom button mode"');
    expect(markup).not.toContain("Edit APPS command key");
    expect(markup).toContain("col-span-2 aspect-auto");
  });

  it("renders logical LED colors as dark while the physical preview is auto-dimmed", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings
        connectionState="connected"
        protocolState="ready"
        brightness={100}
        ledsAutoDimmed
        ledStates={[{ keyId: "agent-1", color: "#22c55e", brightness: 100, effect: "solid" }]}
      />,
    );

    expect(markup).toContain("background-color:#1f2026");
    expect(markup).not.toContain("0 0 10px #22c55e");
  });
});
