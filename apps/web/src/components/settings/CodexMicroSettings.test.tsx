import { describe, expect, it } from "@effect/vitest";
import { renderToStaticMarkup } from "react-dom/server";

import {
  CODEX_MICRO_DEFAULT_CONFIGURATION,
  normalizeCodexMicroConfiguration,
  setCodexMicroBottomButtonMode,
  setCodexMicroCommandKeycap,
  setCodexMicroControlAction,
} from "../../codex-micro/configuration";
import { CodexMicroLedTestColorGrid, CodexMicroSettings } from "./CodexMicroSettings";
import {
  codexMicroAutoDimLabel,
  codexMicroLedEffectLabel,
  codexMicroLedTargetLabel,
} from "./CodexMicroSettingsModel";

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

  it("renders persistent status color choices while disconnected", () => {
    const configuration = normalizeCodexMicroConfiguration({
      ...CODEX_MICRO_DEFAULT_CONFIGURATION,
      colorByAgentLightState: {
        ...CODEX_MICRO_DEFAULT_CONFIGURATION.colorByAgentLightState,
        ready: "#123456",
      },
    });
    const markup = renderToStaticMarkup(
      <CodexMicroSettings connectionState="disconnected" configuration={configuration} />,
    );

    expect(markup).toContain("Status colors");
    expect(markup).toContain("Change hue only");
    expect(markup).toContain('aria-label="Choose Ready status color"');
    expect(markup).toContain("background-color:#123456");
    expect(markup).toContain('aria-label="Reset Ready status color to default"');
    expect(markup).toContain('aria-label="Choose Approval status color"');
    expect(markup).toContain('aria-label="Choose Question status color"');
    expect(markup).toContain("Reset colors");
    expect(markup).toContain("Reset layout");
    expect(markup).toContain("Application actions are paused while configuring Codex Micro");
    expect(markup).toContain("lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)]");
    expect(markup).toContain("max-w-[22rem] lg:mx-0");
    expect(markup).toContain("Temporary hardware preview");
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

    expect(markup).toContain('aria-label="Preview a color on Agent Key 1"');
    expect(markup).toContain("Dial turned clockwise");
    expect(markup).toContain("Edit Command Key 2, no visual keycap, action Approve");
    expect(markup).toContain("Edit Command Key 7, no visual keycap, action Diff");
    expect(markup).toContain("Edit analog stick assignments");
    expect(markup).toContain("Knob mode: reasoning-only");
    expect(markup).toContain("rotate-[38deg]");
    expect(markup).toContain("duration-250");
  });

  it("keeps the LED panel all-at-once and exposes per-key color menus", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings connectionState="connected" protocolState="ready" />,
    );

    expect(markup).toContain('aria-label="Preview a color on Agent Key 1"');
    expect(markup).toContain('aria-label="Preview a color on Agent Key 6"');
    expect(markup).toContain('aria-label="Choose LED test color"');
    expect(markup).toContain("Apply to all Agent keys");
    expect(markup).toContain('aria-label="LED test target"');
    expect(markup).toContain('aria-label="LED effect"');
    expect(markup).not.toContain('aria-label="Working: Agent is running"');
    expect(markup).not.toContain("Apply one");
    expect(markup).not.toContain("Select Agent Key");
  });

  it("renders friendly selected labels instead of stored Select values", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings
        connectionState="connected"
        protocolState="ready"
        autoDimMinutes={3}
        ledTarget="agent-keys"
        ledEffect="gradient"
      />,
    );

    expect(codexMicroAutoDimLabel(3)).toBe("3 minutes");
    expect(codexMicroLedTargetLabel("agent-keys")).toBe("Agent keys");
    expect(codexMicroLedEffectLabel("gradient")).toBe("Gradient");
    expect(([0, 1, 3, 5, 10] as const).map(codexMicroAutoDimLabel)).toEqual([
      "Off",
      "1 minute",
      "3 minutes",
      "5 minutes",
      "10 minutes",
    ]);
    expect((["agent-keys", "underglow"] as const).map(codexMicroLedTargetLabel)).toEqual([
      "Agent keys",
      "Underglow",
    ]);
    expect(
      (["off", "solid", "snake", "rainbow", "breath", "gradient", "shallow-breath"] as const).map(
        codexMicroLedEffectLabel,
      ),
    ).toEqual(["Off", "Solid", "Snake", "Rainbow", "Breathe", "Gradient", "Shallow breath"]);
    expect(markup).toMatch(/data-slot="select-value"[^>]*>3 minutes</);
    expect(markup).toMatch(/data-slot="select-value"[^>]*>Agent keys</);
    expect(markup).toMatch(/data-slot="select-value"[^>]*>Gradient</);
  });

  it("orders Custom first in the compact LED-test swatch grid without visible names", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroLedTestColorGrid
        value="#304ffe"
        customColor="#123456"
        onChooseCustom={() => undefined}
        onChoosePaletteColor={() => undefined}
      />,
    );

    expect(markup.indexOf('aria-label="Custom LED test color"')).toBeLessThan(
      markup.indexOf('aria-label="Use White for LED test"'),
    );
    expect(markup.match(/aria-label="Use [^"]+ for LED test"/g)).toHaveLength(15);
    expect(markup).not.toContain(">White<");
    expect(markup).not.toContain(">Codex blue<");
    expect(markup).toContain("background-color:#123456");
  });

  it("defaults to one wide Voice bottom button", () => {
    const markup = renderToStaticMarkup(<CodexMicroSettings />);

    expect(markup).toContain('aria-label="Bottom button mode"');
    expect(markup).not.toContain("Edit Command Key 6, no visual keycap");
    expect(markup).toContain("col-span-2 aspect-auto");
  });

  it("renders a persisted split layout and independent custom keycap and action", () => {
    const configuration = setCodexMicroBottomButtonMode(
      setCodexMicroCommandKeycap(
        setCodexMicroControlAction(CODEX_MICRO_DEFAULT_CONFIGURATION, "command-1", "open-settings"),
        "command-1",
        "sparkles",
      ),
      "split-buttons",
    );
    const markup = renderToStaticMarkup(<CodexMicroSettings configuration={configuration} />);

    expect(markup).toContain("Edit Command Key 1, visual keycap PARTY, action Settings");
    expect(markup).toContain("Edit Command Key 6, no visual keycap, action Right panel");
    expect(markup).not.toContain("col-span-2 aspect-auto");
  });

  it("renders the simplified desktop-style layout controls", () => {
    const markup = renderToStaticMarkup(<CodexMicroSettings />);

    expect(markup).toContain("Codex Micro Layout");
    expect(markup).toContain('aria-label="Agent keys mode"');
    expect(markup).toContain("Priority chats");
    expect(markup).toContain('aria-label="Knob mode"');
    expect(markup).toContain("Reasoning only");
    expect(markup).not.toContain("Composer navigation");
    expect(markup).not.toContain("Pinned chats");
    expect(markup).toContain("Wide button");
    expect(markup).not.toContain("Control assignments");
    expect(markup.toLowerCase()).not.toContain("demo only");
    expect(markup.toLowerCase()).not.toContain("preview only");
    expect(markup.toLowerCase()).not.toContain("interactive demo");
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

  it("renders an Off Agent effect as dark even when its test color remains selected", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings
        connectionState="connected"
        protocolState="ready"
        brightness={100}
        ledStates={[{ keyId: "agent-1", color: "#22c55e", brightness: 100, effect: "off" }]}
      />,
    );

    expect(markup).toContain("background-color:#1f2026");
    expect(markup).not.toContain("0 0 10px #22c55e");
  });

  it("shows a manual underglow preview around the board", () => {
    const markup = renderToStaticMarkup(
      <CodexMicroSettings
        connectionState="connected"
        protocolState="ready"
        underglowState={{
          color: "#304ffe",
          brightness: 100,
          effect: "snake",
        }}
      />,
    );

    expect(markup).toContain('aria-label="Underglow preview #304ffe"');
    expect(markup).toContain("background-color:#304ffe");
  });
});
