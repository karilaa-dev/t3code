/** Shared WebHID client coverage. */
import { describe, expect, it, vi } from "@effect/vitest";

import { CODEX_MICRO_FILTER, CODEX_MICRO_REPORT_ID, encodeJsonReports } from "./protocol";
import type {
  CodexMicroLightUpdate,
  HidCollectionInfoLike,
  HidConnectionListener,
  HidDeviceLike,
  HidInputReportListener,
  HidLike,
} from "./types";
import {
  CodexMicroClient,
  CodexMicroError,
  chooseCodexMicro,
  classifyWebHidError,
  connectCodexMicro,
  connectGrantedCodexMicro,
  getGrantedCodexMicroDevices,
  getGrantedCodexMicroDeviceHandles,
  isCodexMicroDevice,
} from "./webhid";

const validCollection: HidCollectionInfoLike = {
  usagePage: 0xff00,
  usage: 0x01,
  inputReports: [{ reportId: 6, items: [{ reportSize: 8, reportCount: 63 }] }],
  outputReports: [{ reportId: 6, items: [{ reportSize: 8, reportCount: 63 }] }],
  children: [],
};

class FakeDevice implements HidDeviceLike {
  opened = false;
  readonly vendorId = 0x303a;
  readonly productId = 0x8360;
  readonly productName = "Codex Micro by Work Louder";
  readonly collections: readonly HidCollectionInfoLike[] = [validCollection];
  readonly open = vi.fn(async () => {
    this.opened = true;
  });
  readonly close = vi.fn(async () => {
    this.opened = false;
  });
  readonly sendReport = vi.fn(async (_reportId: number, _data: BufferSource) => undefined);
  readonly #inputListeners = new Set<HidInputReportListener>();

  addEventListener(_type: "inputreport", listener: HidInputReportListener): void {
    this.#inputListeners.add(listener);
  }

  removeEventListener(_type: "inputreport", listener: HidInputReportListener): void {
    this.#inputListeners.delete(listener);
  }

  emit(message: unknown): void {
    for (const report of encodeJsonReports(message)) {
      const view = new DataView(report.buffer, report.byteOffset, report.byteLength);
      for (const listener of this.#inputListeners) {
        listener({ device: this, reportId: CODEX_MICRO_REPORT_ID, data: view });
      }
    }
  }

  get inputListenerCount(): number {
    return this.#inputListeners.size;
  }
}

class FakeHid implements HidLike {
  readonly requestDevice = vi.fn(async () => [this.device] as const);
  readonly getDevices = vi.fn(
    async (): Promise<readonly HidDeviceLike[]> => [this.device] as const,
  );
  readonly #disconnectListeners = new Set<HidConnectionListener>();

  constructor(readonly device: FakeDevice) {}

  addEventListener(_type: "connect" | "disconnect", listener: HidConnectionListener): void {
    this.#disconnectListeners.add(listener);
  }

  removeEventListener(_type: "connect" | "disconnect", listener: HidConnectionListener): void {
    this.#disconnectListeners.delete(listener);
  }

  disconnect(): void {
    this.device.opened = false;
    for (const listener of this.#disconnectListeners) listener({ device: this.device });
  }

  get disconnectListenerCount(): number {
    return this.#disconnectListeners.size;
  }
}

const toBytes = (source: BufferSource): Uint8Array => {
  if (source instanceof ArrayBuffer) return new Uint8Array(source);
  return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
};

const decodeSentMessage = (call: readonly unknown[]): unknown => {
  const body = toBytes(call[1] as BufferSource);
  const text = new TextDecoder().decode(body.slice(2, 2 + (body[1] ?? 0)));
  return JSON.parse(text.trim()) as unknown;
};

const decodeSentCalls = (calls: readonly (readonly unknown[])[]): unknown => {
  const bytes = calls.flatMap((call) => {
    const body = toBytes(call[1] as BufferSource);
    return Array.from(body.slice(2, 2 + (body[1] ?? 0)));
  });
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bytes)).trim()) as unknown;
};

describe("Codex Micro WebHID discovery", () => {
  it("opens exactly one granted valid device without invoking the chooser", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const client = await connectCodexMicro({ hid, secureContext: true });

    expect(hid.getDevices).toHaveBeenCalledOnce();
    expect(hid.requestDevice).not.toHaveBeenCalled();
    expect(device.open).toHaveBeenCalledOnce();
    expect(client.deviceInfo).toEqual({
      productName: "Codex Micro by Work Louder",
      vendorId: 0x303a,
      productId: 0x8360,
      opened: true,
    });
    expect(device.inputListenerCount).toBe(1);
    expect(hid.disconnectListenerCount).toBe(1);
    await client.close();
  });

  it("uses the narrowed chooser when no valid grant exists", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    hid.getDevices.mockResolvedValueOnce([]);

    const client = await connectCodexMicro({ hid, secureContext: true });

    expect(hid.requestDevice).toHaveBeenCalledWith({ filters: [CODEX_MICRO_FILTER] });
    await client.close();
  });

  it("treats chooser cancellation as a neutral failure", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    hid.getDevices.mockResolvedValueOnce([]);
    hid.requestDevice.mockRejectedValueOnce(new DOMException("cancelled", "NotFoundError"));

    await expect(connectCodexMicro({ hid, secureContext: true })).rejects.toMatchObject({
      code: "cancelled",
      details: { phase: "request", nativeName: "NotFoundError" },
    });
    expect(device.open).not.toHaveBeenCalled();
  });

  it("uses the chooser when multiple valid grants exist", async () => {
    const first = new FakeDevice();
    const second = new FakeDevice();
    const hid = new FakeHid(first);
    hid.getDevices.mockResolvedValueOnce([first, second]);

    const client = await connectCodexMicro({ hid, secureContext: true });

    expect(hid.requestDevice).toHaveBeenCalledWith({ filters: [CODEX_MICRO_FILTER] });
    await client.close();
  });

  it("can explicitly choose another device even when one grant exists", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);

    const client = await chooseCodexMicro({ hid, secureContext: true });

    expect(hid.getDevices).not.toHaveBeenCalled();
    expect(hid.requestDevice).toHaveBeenCalledWith({ filters: [CODEX_MICRO_FILTER] });
    await client.close();
  });

  it("returns only sanitized metadata for previously granted valid devices", async () => {
    const device = new FakeDevice() as FakeDevice & { serialNumber: string };
    device.serialNumber = "must-not-leak";
    const hid = new FakeHid(device);

    const devices = await getGrantedCodexMicroDevices({ hid, secureContext: true });

    expect(devices).toEqual([
      {
        productName: "Codex Micro by Work Louder",
        vendorId: 0x303a,
        productId: 0x8360,
        opened: false,
      },
    ]);
    expect(JSON.stringify(devices)).not.toContain("must-not-leak");
  });

  it("explicitly reconnects a previously granted device", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const client = await connectGrantedCodexMicro({ hid, secureContext: true });

    expect(hid.getDevices).toHaveBeenCalledOnce();
    expect(device.open).toHaveBeenCalledOnce();
    await client.close();
  });

  it("provides an opaque granted-device handle with sanitized display info", async () => {
    const device = new FakeDevice() as FakeDevice & { serialNumber: string };
    device.serialNumber = "hidden";
    const hid = new FakeHid(device);
    const [handle] = await getGrantedCodexMicroDeviceHandles({ hid, secureContext: true });

    expect(handle?.info).toEqual({
      productName: "Codex Micro by Work Louder",
      vendorId: 0x303a,
      productId: 0x8360,
      opened: false,
    });
    expect(JSON.stringify(handle?.info)).not.toContain("hidden");
    const client = await handle?.connect();
    expect(client?.connected).toBe(true);
    await client?.close();
  });

  it("rejects incorrect report descriptors", () => {
    const device = new FakeDevice();
    Object.defineProperty(device, "collections", {
      value: [{ ...validCollection, outputReports: [] }],
    });
    expect(isCodexMicroDevice(device)).toBe(false);
  });

  it("classifies unsupported contexts and phase-specific WebHID failures", async () => {
    await expect(connectCodexMicro({ secureContext: false })).rejects.toMatchObject({
      code: "insecure-context",
    });
    await expect(connectCodexMicro({ secureContext: true })).rejects.toMatchObject({
      code: "unsupported",
    });
    expect(classifyWebHidError(new DOMException("", "NotFoundError"), "request").code).toBe(
      "cancelled",
    );
    expect(classifyWebHidError(new DOMException("", "NotAllowedError"), "request").code).toBe(
      "permission-denied",
    );
    expect(
      classifyWebHidError(new DOMException("blocked", "NotAllowedError"), "open"),
    ).toMatchObject({
      code: "open-failed",
      details: {
        phase: "open",
        nativeName: "NotAllowedError",
        nativeMessage: "blocked",
      },
    });
    expect(
      classifyWebHidError(new DOMException("protected", "NotAllowedError"), "report"),
    ).toMatchObject({
      code: "protected-report",
      details: { phase: "report", nativeName: "NotAllowedError" },
    });

    const device = new FakeDevice();
    device.open.mockRejectedValueOnce(new DOMException("claimed", "NetworkError"));
    const hid = new FakeHid(device);
    await expect(connectCodexMicro({ hid, secureContext: true })).rejects.toMatchObject({
      code: "open-failed",
      details: { phase: "open", nativeName: "NetworkError", nativeMessage: "claimed" },
    });
  });

  it("sanitizes native error metadata before exposing it", () => {
    const error = classifyWebHidError(
      new DOMException(
        "serial number: SECRET-123\npath AA:BB:CC:DD:EE:FF id 123e4567-e89b-12d3-a456-426614174000",
        "NetworkError",
      ),
      "open",
    );

    expect(error.details?.nativeMessage).toBe(
      "serial number: [redacted] path [identifier] id [identifier]",
    );
  });
});

describe("CodexMicroClient", () => {
  it("serializes fragmented writes with a four millisecond inter-report delay", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const events: string[] = [];
    device.sendReport.mockImplementation(async (_id, data) => {
      const body = toBytes(data);
      events.push(`write:${String(body[1])}`);
    });
    const client = await CodexMicroClient.open(device, hid, {
      sleep: async (milliseconds) => {
        events.push(`sleep:${milliseconds}`);
      },
    });

    const first = client.send({ text: "🙂".repeat(50) });
    const second = client.send({ text: "second" });
    await Promise.all([first, second]);

    expect(events.filter((event) => event.startsWith("write"))).toHaveLength(5);
    expect(events.slice(0, 7)).toEqual([
      "write:61",
      "sleep:4",
      "write:61",
      "sleep:4",
      "write:61",
      "sleep:4",
      "write:28",
    ]);
    expect(events.at(-1)).toBe("write:17");
    await client.close();
  });

  it("sends bare JSON requests to physical hardware", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const client = await CodexMicroClient.open(device, hid);

    await client.send({ method: "sys.version", id: 1 });

    expect(decodeSentMessage(device.sendReport.mock.calls[0] as unknown[])).toEqual({
      method: "sys.version",
      id: 1,
    });
    const sentBytes = device.sendReport.mock.calls.flatMap(([, data]) => Array.from(toBytes(data)));
    expect(sentBytes).not.toContain(0x0a);
    await client.close();
  });

  it("probes status before version and dispatches controls", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const controls = vi.fn();
    const client = await CodexMicroClient.open(device, hid, {
      onControl: controls,
      requestTimeoutMs: 100,
    });

    const probe = client.probe();
    await vi.waitFor(() => expect(device.sendReport).toHaveBeenCalledTimes(1));
    expect(decodeSentMessage(device.sendReport.mock.calls[0] as unknown[])).toEqual({
      method: "device.status",
      id: 1,
    });

    device.emit({ id: 1, result: { battery: 90 } });
    device.emit({ m: "v.oai.hid", p: { k: "AG01", act: 1 } });
    await vi.waitFor(() => expect(device.sendReport).toHaveBeenCalledTimes(2));
    expect(decodeSentMessage(device.sendReport.mock.calls[1] as unknown[])).toEqual({
      method: "sys.version",
      id: 2,
    });

    device.emit({ id: 2, result: { version: "1.0.0" } });

    await expect(probe).resolves.toEqual({
      version: { version: "1.0.0" },
      status: { battery: 90 },
      deviceStatus: { batteryPercent: 90 },
    });
    expect(controls).toHaveBeenCalledWith({
      control: "agent",
      id: "AG01",
      index: 1,
      action: "press",
    });
    await client.close();
  });

  it("replaces input handlers when a persistent session changes routes", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const firstControls = vi.fn();
    const secondControls = vi.fn();
    const client = await CodexMicroClient.open(device, hid, {
      onControl: firstControls,
    });

    device.emit({ m: "v.oai.hid", p: { k: "AG00", act: 1 } });
    client.replaceHandlers({ onControl: secondControls });
    device.emit({ m: "v.oai.hid", p: { k: "AG01", act: 1 } });

    expect(firstControls).toHaveBeenCalledOnce();
    expect(secondControls).toHaveBeenCalledOnce();
    expect(secondControls).toHaveBeenCalledWith({
      control: "agent",
      id: "AG01",
      index: 1,
      action: "press",
    });
    await client.close();
  });

  it("reports cloned input and output report bodies without device identifiers", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const rawReports = vi.fn();
    const client = await CodexMicroClient.open(device, hid, { onRawReport: rawReports });

    await client.send({ method: "example" });
    device.emit({ method: "v.oai.hid", params: { k: "ENC_CW", act: 2 } });

    expect(rawReports).toHaveBeenCalledTimes(2);
    expect(rawReports.mock.calls[0]?.[0]).toMatchObject({
      direction: "output",
      reportId: 6,
    });
    expect(rawReports.mock.calls[0]?.[0].body).toBeInstanceOf(Uint8Array);
    expect(rawReports.mock.calls[0]?.[0].body).toHaveLength(63);
    expect(rawReports.mock.calls[1]?.[0]).toMatchObject({
      direction: "input",
      reportId: 6,
    });
    expect(JSON.stringify(rawReports.mock.calls)).not.toContain("productName");
    await client.close();
  });

  it("sends all six mixed thread statuses with stable physical ids", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const client = await CodexMicroClient.open(device, hid, { requestTimeoutMs: 100 });
    const statuses = [
      { id: 0 as const, c: 0x94a3b8, b: 0.2, e: 1 as const, s: 0, sk: 0, sa: 0 },
      { id: 1 as const, c: 0x0ea5e9, b: 1, e: 4 as const, s: 0.4, sk: 0, sa: 0 },
      { id: 2 as const, c: 0xf59e0b, b: 1, e: 1 as const, s: 0, sk: 0, sa: 0 },
      { id: 3 as const, c: 0x6366f1, b: 1, e: 1 as const, s: 0, sk: 0, sa: 0 },
      { id: 4 as const, c: 0xef4444, b: 1, e: 1 as const, s: 0, sk: 0, sa: 0 },
      { id: 5 as const, c: 0x8b5cf6, b: 1, e: 1 as const, s: 0, sk: 0, sa: 0 },
    ];

    const result = client.setThreadStatus(statuses);
    const observedError = result.catch((error: unknown) => error);
    await vi.waitFor(() => {
      expect(decodeSentCalls(device.sendReport.mock.calls as unknown[][])).toEqual({
        method: "v.oai.thstatus",
        id: 1,
        params: statuses,
      });
    });
    device.emit({ id: 1, error: { code: -32601, message: "Method not found" } });

    expect(await observedError).toMatchObject({
      code: "rpc-error",
      message: "Method not found",
    });
    await client.close();
  });

  it("sends every documented effect to all six Agent LEDs", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const client = await CodexMicroClient.open(device, hid, { requestTimeoutMs: 100 });

    for (const effect of [0, 1, 2, 3, 4, 5, 6] as const) {
      const requestId = effect + 1;
      const callStart = device.sendReport.mock.calls.length;
      const illuminated = effect !== 0;
      const updates: readonly CodexMicroLightUpdate[] = Array.from({ length: 6 }, (_, id) => ({
        id: id as CodexMicroLightUpdate["id"],
        c: illuminated ? 0x12ab34 : 0,
        b: illuminated ? 1 : 0,
        e: effect,
        s: effect < 2 ? 0 : 0.4,
        sk: 0,
        sa: 0,
      }));

      const result = client.setThreadStatus(updates);
      await vi.waitFor(() => {
        expect(
          decodeSentCalls(device.sendReport.mock.calls.slice(callStart) as unknown[][]),
        ).toEqual({
          method: "v.oai.thstatus",
          id: requestId,
          params: updates,
        });
      });
      device.emit({ id: requestId, result: { ok: 1 } });
      await expect(result).resolves.toEqual({ ok: 1 });
    }

    await client.close();
  });

  it("sends long-form grouped key and ambient RGB configuration", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const client = await CodexMicroClient.open(device, hid, { requestTimeoutMs: 100 });
    const config = {
      keys: { e: 1 as const, b: 0.5, s: 0, m: 0 as const, c: 0xff6d00 },
      ambient: { e: 2 as const, b: 1, s: 0.4, m: 0 as const, c: 0x304ffe },
    };

    const result = client.setRgbConfig(config);
    await vi.waitFor(() => {
      expect(decodeSentCalls(device.sendReport.mock.calls as unknown[][])).toEqual({
        method: "v.oai.rgbcfg",
        id: 1,
        params: config,
      });
    });
    device.emit({ id: 1, result: true });
    await expect(result).resolves.toBe(true);

    await expect(
      client.setRgbConfig({
        ...config,
        ambient: { ...config.ambient, e: 7 as never },
      }),
    ).rejects.toBeInstanceOf(RangeError);
    await expect(
      client.setThreadStatus([{ id: 0, c: 0, b: 0, e: 6, s: 1.1 }]),
    ).rejects.toBeInstanceOf(RangeError);
    await client.close();
  });

  it("classifies protected output reports without breaking later cleanup", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const client = await CodexMicroClient.open(device, hid);
    device.sendReport.mockRejectedValueOnce(new DOMException("blocked report", "NotAllowedError"));

    await expect(client.send({ ok: true })).rejects.toMatchObject({
      code: "protected-report",
      details: { phase: "report", nativeName: "NotAllowedError" },
    });
    await client.close();
  });

  it("times out unanswered requests", async () => {
    vi.useFakeTimers();
    try {
      const device = new FakeDevice();
      const hid = new FakeHid(device);
      const client = await CodexMicroClient.open(device, hid, { requestTimeoutMs: 20 });
      const request = client.request("sys.version");
      const observedError = request.catch((error: unknown) => error);

      await vi.advanceTimersByTimeAsync(20);
      expect(await observedError).toMatchObject({ code: "request-timeout" });
      await client.close();
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects pending work on unplug and cleans up idempotently", async () => {
    const device = new FakeDevice();
    const hid = new FakeHid(device);
    const disconnected = vi.fn();
    const client = await CodexMicroClient.open(device, hid, {
      onDisconnect: disconnected,
      requestTimeoutMs: 100,
    });
    const request = client.request("sys.version");
    await vi.waitFor(() => expect(device.sendReport).toHaveBeenCalledOnce());

    hid.disconnect();
    await expect(request).rejects.toMatchObject({ code: "disconnected" });
    expect(disconnected).toHaveBeenCalledOnce();
    expect(device.inputListenerCount).toBe(0);
    expect(hid.disconnectListenerCount).toBe(0);
    await client.close();
    await client.close();
    expect(device.close).not.toHaveBeenCalled();
    await expect(client.send({ ok: true })).rejects.toBeInstanceOf(CodexMicroError);
  });
});
