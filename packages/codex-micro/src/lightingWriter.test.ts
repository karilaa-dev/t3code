/** Shared lighting writer coverage. */
import { describe, expect, it, vi } from "@effect/vitest";

import {
  CodexMicroLightingSnapshotWriter,
  type CodexMicroLightingSnapshot,
  type CodexMicroLightingTransport,
} from "./lightingWriter";

function snapshot(
  color: number,
  agentEffect: 0 | 1 | 2 | 3 | 4 | 5 | 6 = 1,
): CodexMicroLightingSnapshot {
  return {
    rgb: {
      keys: { e: color === 0 ? 0 : 1, b: color === 0 ? 0 : 1, s: 0, m: 0, c: color },
      ambient: {
        e: color === 0 ? 0 : 2,
        b: color === 0 ? 0 : 1,
        s: color === 0 ? 0 : 0.4,
        m: 0,
        c: color,
      },
    },
    agents: Array.from({ length: 6 }, (_, id) => ({
      id: id as 0 | 1 | 2 | 3 | 4 | 5,
      c: color === 0 || agentEffect === 0 ? 0 : color,
      b: color === 0 || agentEffect === 0 ? 0 : 1,
      e: color === 0 ? 0 : agentEffect,
      s: color === 0 || agentEffect < 2 ? 0 : 0.4,
      sk: 0,
      sa: 0,
    })),
  };
}

function transport(log: string[]): CodexMicroLightingTransport {
  return {
    setRgbConfig: vi.fn(async (config) => {
      log.push(`rgb:${config.ambient.c}:${config.ambient.e}`);
      return true;
    }),
    setThreadStatus: vi.fn(async (agents) => {
      log.push(`agents:${agents[0]?.c ?? -1}:${agents[0]?.e ?? -1}`);
      return true;
    }),
  };
}

describe("Codex Micro lighting snapshot writer", () => {
  it("writes changed RGB zones before Agent LEDs and deduplicates unchanged payloads", async () => {
    const log: string[] = [];
    const device = transport(log);
    const writer = new CodexMicroLightingSnapshotWriter();
    writer.setTransport(device);

    await writer.write(snapshot(0x304ffe));
    await writer.write(snapshot(0x304ffe));
    const agentsChanged = {
      ...snapshot(0x304ffe),
      agents: snapshot(0xff6d00).agents,
    };
    await writer.write(agentsChanged);
    await writer.write(snapshot(0x00ff4c));

    expect(log).toEqual([
      "rgb:3166206:2",
      "agents:3166206:1",
      "agents:16739584:1",
      "rgb:65356:2",
      "agents:65356:1",
    ]);
  });

  it("writes changed Agent effects and force-reapplies an identical manual animation", async () => {
    const log: string[] = [];
    const writer = new CodexMicroLightingSnapshotWriter();
    writer.setTransport(transport(log));

    await writer.write(snapshot(0x304ffe, 2));
    await writer.write(snapshot(0x304ffe, 5));
    await writer.write(snapshot(0x304ffe, 5), { forceAgents: true });

    expect(log).toEqual([
      "rgb:3166206:2",
      "agents:3166206:2",
      "agents:3166206:5",
      "agents:3166206:5",
    ]);
  });

  it("force-reapplies only the selected manual-test target", async () => {
    const log: string[] = [];
    const writer = new CodexMicroLightingSnapshotWriter();
    writer.setTransport(transport(log));
    const current = snapshot(0x304ffe, 5);

    await writer.write(current);
    await writer.write(current, { forceRgb: true });
    await writer.write(current, { forceAgents: true });

    expect(log).toEqual(["rgb:3166206:2", "agents:3166206:5", "rgb:3166206:2", "agents:3166206:5"]);
  });

  it("does not lose a forced target while an older snapshot is in flight", async () => {
    const log: string[] = [];
    let releaseFirstRgb: (() => void) | undefined;
    const firstRgb = new Promise<void>((resolve) => {
      releaseFirstRgb = resolve;
    });
    let rgbCalls = 0;
    const writer = new CodexMicroLightingSnapshotWriter();
    writer.setTransport({
      setRgbConfig: async (config) => {
        rgbCalls += 1;
        log.push(`rgb:${config.ambient.c}:${config.ambient.e}`);
        if (rgbCalls === 1) await firstRgb;
      },
      setThreadStatus: async (agents) => {
        log.push(`agents:${agents[0]?.c ?? -1}:${agents[0]?.e ?? -1}`);
      },
    });

    const initial = writer.write(snapshot(0x304ffe, 5));
    const forced = writer.write(snapshot(0x304ffe, 5), { forceAgents: true });
    releaseFirstRgb?.();
    await Promise.all([initial, forced]);

    expect(log).toEqual(["rgb:3166206:2", "agents:3166206:5", "agents:3166206:5"]);
  });

  it("serializes in-flight work and coalesces pending snapshots to the latest state", async () => {
    const log: string[] = [];
    let releaseFirstRgb: (() => void) | undefined;
    const firstRgb = new Promise<void>((resolve) => {
      releaseFirstRgb = resolve;
    });
    let rgbCalls = 0;
    const writer = new CodexMicroLightingSnapshotWriter();
    writer.setTransport({
      setRgbConfig: async (config) => {
        rgbCalls += 1;
        log.push(`rgb:${config.ambient.c}:${config.ambient.e}`);
        if (rgbCalls === 1) await firstRgb;
      },
      setThreadStatus: async (agents) => {
        log.push(`agents:${agents[0]?.c ?? -1}:${agents[0]?.e ?? -1}`);
      },
    });

    const first = writer.write(snapshot(1));
    const skipped = writer.write(snapshot(2));
    const latest = writer.write(snapshot(3));
    releaseFirstRgb?.();
    await Promise.all([first, skipped, latest]);

    expect(log).toEqual(["rgb:1:2", "agents:1:1", "rgb:3:2", "agents:3:1"]);
  });

  it("replays the complete desired state after reconnect and sends complete all-off", async () => {
    const firstLog: string[] = [];
    const secondLog: string[] = [];
    const writer = new CodexMicroLightingSnapshotWriter();
    writer.setTransport(transport(firstLog));
    await writer.write(snapshot(0x304ffe));

    writer.setTransport(undefined);
    writer.setTransport(transport(secondLog));
    await writer.write(snapshot(0x304ffe), { force: true });
    await writer.write(snapshot(0));

    expect(firstLog).toEqual(["rgb:3166206:2", "agents:3166206:1"]);
    expect(secondLog).toEqual(["rgb:3166206:2", "agents:3166206:1", "rgb:0:0", "agents:0:0"]);
  });
});
