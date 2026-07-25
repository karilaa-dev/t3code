/** WebHID client shared by T3 Code web pages and the Chrome extension. */
import {
  CODEX_MICRO_FILTER,
  CODEX_MICRO_INTER_REPORT_DELAY_MS,
  CODEX_MICRO_REPORT_BODY_BYTES,
  CODEX_MICRO_REPORT_ID,
  CODEX_MICRO_USAGE,
  CODEX_MICRO_USAGE_PAGE,
  JsonMessageAssembler,
  buildRpcRequest,
  decodeReportFragment,
  encodeJsonReports,
  parseDeviceMessage,
  parseDeviceStatus,
} from "./protocol";
import type {
  CodexMicroClientHandlers,
  CodexMicroDeviceInfo,
  CodexMicroDiagnostic,
  CodexMicroLightUpdate,
  CodexMicroProbeResult,
  CodexMicroRgbConfig,
  CodexMicroRgbZone,
  CodexMicroRpcResponse,
  HidCollectionInfoLike,
  HidConnectionListener,
  HidDeviceLike,
  HidInputReportListener,
  HidLike,
  HidReportInfoLike,
} from "./types";

export type CodexMicroFailureCode =
  | "unsupported"
  | "insecure-context"
  | "cancelled"
  | "permission-denied"
  | "no-device"
  | "invalid-device"
  | "open-failed"
  | "protected-report"
  | "disconnected"
  | "request-timeout"
  | "rpc-error"
  | "io-error";

export type CodexMicroOperationPhase = "request" | "enumerate" | "open" | "report" | "close" | "io";

export interface CodexMicroErrorDetails {
  readonly phase: CodexMicroOperationPhase;
  readonly nativeName?: string;
  readonly nativeMessage?: string;
}

export class CodexMicroError extends Error {
  readonly code: CodexMicroFailureCode;
  override readonly cause?: unknown;
  readonly details: CodexMicroErrorDetails | undefined;

  constructor(
    code: CodexMicroFailureCode,
    message: string,
    options?: { cause?: unknown; details?: CodexMicroErrorDetails },
  ) {
    super(message);
    this.name = "CodexMicroError";
    this.code = code;
    this.cause = options?.cause;
    this.details = options?.details;
  }
}

export interface CodexMicroWebHidEnvironment {
  readonly hid?: HidLike;
  readonly secureContext: boolean;
}

export interface CodexMicroClientOptions extends CodexMicroClientHandlers {
  readonly sleep?: (milliseconds: number) => Promise<void>;
  readonly requestTimeoutMs?: number;
  readonly setTimer?: (callback: () => void, milliseconds: number) => unknown;
  readonly clearTimer?: (timer: unknown) => void;
}

export interface CodexMicroGrantedDeviceHandle {
  readonly info: CodexMicroDeviceInfo;
  connect(options?: CodexMicroClientOptions): Promise<CodexMicroClient>;
}

interface PendingRequest {
  readonly resolve: (value: unknown) => void;
  readonly reject: (error: unknown) => void;
  readonly timer: unknown;
}

const defaultSleep = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => {
    globalThis.setTimeout(resolve, milliseconds);
  });

const defaultSetTimer = (callback: () => void, milliseconds: number): unknown =>
  globalThis.setTimeout(callback, milliseconds);

const defaultClearTimer = (timer: unknown): void => {
  globalThis.clearTimeout(timer as ReturnType<typeof globalThis.setTimeout>);
};

function reportBits(report: HidReportInfoLike): number {
  return report.items.reduce((total, item) => total + item.reportSize * item.reportCount, 0);
}

function collectionHasRequiredReports(collection: HidCollectionInfoLike): boolean {
  if (collection.usagePage === CODEX_MICRO_USAGE_PAGE && collection.usage === CODEX_MICRO_USAGE) {
    const input = collection.inputReports.find(
      ({ reportId }) => reportId === CODEX_MICRO_REPORT_ID,
    );
    const output = collection.outputReports.find(
      ({ reportId }) => reportId === CODEX_MICRO_REPORT_ID,
    );
    if (
      input &&
      output &&
      reportBits(input) === CODEX_MICRO_REPORT_BODY_BYTES * 8 &&
      reportBits(output) === CODEX_MICRO_REPORT_BODY_BYTES * 8
    ) {
      return true;
    }
  }
  return collection.children.some(collectionHasRequiredReports);
}

export function isCodexMicroDevice(device: HidDeviceLike): boolean {
  return (
    device.vendorId === CODEX_MICRO_FILTER.vendorId &&
    device.productId === CODEX_MICRO_FILTER.productId &&
    device.collections.some(collectionHasRequiredReports)
  );
}

export function toCodexMicroDeviceInfo(device: HidDeviceLike): CodexMicroDeviceInfo {
  return {
    productName: device.productName || "Codex Micro",
    vendorId: device.vendorId,
    productId: device.productId,
    opened: device.opened,
  };
}

function errorName(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null || !("name" in error)) return undefined;
  return typeof error.name === "string" ? error.name : undefined;
}

function sanitizedNativeText(value: string | undefined, maxLength: number): string | undefined {
  if (!value) return undefined;
  const withoutControlCharacters = Array.from(value, (character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 0x20 || codePoint === 0x7f ? " " : character;
  }).join("");
  const sanitized = withoutControlCharacters
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, "[identifier]")
    .replace(/\b(?:[0-9a-f]{2}:){5}[0-9a-f]{2}\b/gi, "[identifier]")
    .replace(/(\bserial(?: number)?\s*[:=]?\s*)\S+/gi, "$1[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  return sanitized ? sanitized.slice(0, maxLength) : undefined;
}

function webHidErrorDetails(
  error: unknown,
  phase: CodexMicroOperationPhase,
): CodexMicroErrorDetails {
  const nativeName = sanitizedNativeText(errorName(error), 64);
  const nativeMessage = sanitizedNativeText(
    error instanceof Error ? error.message : undefined,
    240,
  );
  return {
    phase,
    ...(nativeName ? { nativeName } : {}),
    ...(nativeMessage ? { nativeMessage } : {}),
  };
}

export function classifyWebHidError(
  error: unknown,
  phase: CodexMicroOperationPhase,
): CodexMicroError {
  if (error instanceof CodexMicroError) return error;

  const name = errorName(error);
  const details = webHidErrorDetails(error, phase);
  const message = details.nativeMessage ?? "WebHID operation failed";
  if (phase === "request" && (name === "NotFoundError" || name === "AbortError")) {
    return new CodexMicroError("cancelled", "No Codex Micro was selected", {
      cause: error,
      details,
    });
  }
  if (phase === "open") {
    return new CodexMicroError(
      "open-failed",
      `Could not open Codex Micro${message ? `: ${message}` : ""}`,
      { cause: error, details },
    );
  }
  if (phase === "report" && (name === "NotAllowedError" || name === "SecurityError")) {
    return new CodexMicroError(
      "protected-report",
      "Chrome blocked access to the Codex Micro vendor report",
      { cause: error, details },
    );
  }
  if (name === "NotAllowedError" || name === "SecurityError") {
    return new CodexMicroError(
      "permission-denied",
      phase === "request"
        ? "Chrome blocked the Codex Micro chooser; check site device permissions and retry from a click"
        : "Chrome blocked access to Codex Micro for this site",
      { cause: error, details },
    );
  }
  return new CodexMicroError("io-error", message, { cause: error, details });
}

export function getDefaultWebHidEnvironment(): CodexMicroWebHidEnvironment {
  const navigatorWithHid = globalThis.navigator as Navigator & { readonly hid?: HidLike };
  return {
    ...(navigatorWithHid?.hid ? { hid: navigatorWithHid.hid } : {}),
    secureContext: globalThis.isSecureContext,
  };
}

function requireHid(environment: CodexMicroWebHidEnvironment): HidLike {
  if (!environment.secureContext) {
    throw new CodexMicroError(
      "insecure-context",
      "Codex Micro requires HTTPS or a localhost secure context",
    );
  }
  if (!environment.hid) {
    throw new CodexMicroError(
      "unsupported",
      "This browser does not support WebHID; use current Chrome or Edge",
    );
  }
  return environment.hid;
}

export async function getGrantedCodexMicroDevices(
  environment = getDefaultWebHidEnvironment(),
): Promise<readonly CodexMicroDeviceInfo[]> {
  const hid = requireHid(environment);
  let devices: readonly HidDeviceLike[];
  try {
    devices = await hid.getDevices();
  } catch (error) {
    throw classifyWebHidError(error, "enumerate");
  }
  return devices.filter(isCodexMicroDevice).map(toCodexMicroDeviceInfo);
}

export async function getGrantedCodexMicroDeviceHandles(
  environment = getDefaultWebHidEnvironment(),
): Promise<readonly CodexMicroGrantedDeviceHandle[]> {
  const hid = requireHid(environment);
  let devices: readonly HidDeviceLike[];
  try {
    devices = await hid.getDevices();
  } catch (error) {
    throw classifyWebHidError(error, "enumerate");
  }
  return devices.filter(isCodexMicroDevice).map((device) => ({
    info: toCodexMicroDeviceInfo(device),
    connect: (options = {}) => CodexMicroClient.open(device, hid, options),
  }));
}

export async function requestCodexMicroDevice(
  environment = getDefaultWebHidEnvironment(),
): Promise<HidDeviceLike> {
  const hid = requireHid(environment);
  let devices: readonly HidDeviceLike[];
  try {
    devices = await hid.requestDevice({ filters: [CODEX_MICRO_FILTER] });
  } catch (error) {
    throw classifyWebHidError(error, "request");
  }

  const device = devices[0];
  if (!device) {
    throw new CodexMicroError("cancelled", "No Codex Micro was selected");
  }
  if (!isCodexMicroDevice(device)) {
    throw new CodexMicroError(
      "invalid-device",
      "The selected HID device does not expose the expected Codex Micro report",
    );
  }
  return device;
}

export class CodexMicroClient {
  readonly #device: HidDeviceLike;
  readonly #hid: HidLike;
  #handlers: CodexMicroClientHandlers;
  readonly #sleep: (milliseconds: number) => Promise<void>;
  readonly #requestTimeoutMs: number;
  readonly #setTimer: (callback: () => void, milliseconds: number) => unknown;
  readonly #clearTimer: (timer: unknown) => void;
  readonly #assembler = new JsonMessageAssembler();
  readonly #pending = new Map<number, PendingRequest>();
  readonly #inputListener: HidInputReportListener;
  readonly #disconnectListener: HidConnectionListener;
  #nextRequestId = 1;
  #writeTail: Promise<void> = Promise.resolve();
  #closed = false;

  private constructor(device: HidDeviceLike, hid: HidLike, options: CodexMicroClientOptions) {
    this.#device = device;
    this.#hid = hid;
    this.#handlers = options;
    this.#sleep = options.sleep ?? defaultSleep;
    this.#requestTimeoutMs = options.requestTimeoutMs ?? 5_000;
    this.#setTimer = options.setTimer ?? defaultSetTimer;
    this.#clearTimer = options.clearTimer ?? defaultClearTimer;
    this.#inputListener = (event) => this.#handleInputReport(event.reportId, event.data);
    this.#disconnectListener = (event) => {
      if (event.device !== this.#device) return;
      this.#finishDisconnect();
      this.#handlers.onDisconnect?.();
    };
  }

  static async open(
    device: HidDeviceLike,
    hid: HidLike,
    options: CodexMicroClientOptions = {},
  ): Promise<CodexMicroClient> {
    if (!isCodexMicroDevice(device)) {
      throw new CodexMicroError(
        "invalid-device",
        "The HID device does not expose the expected Codex Micro report",
      );
    }

    const client = new CodexMicroClient(device, hid, options);
    try {
      if (!device.opened) await device.open();
    } catch (error) {
      throw classifyWebHidError(error, "open");
    }

    device.addEventListener("inputreport", client.#inputListener);
    hid.addEventListener("disconnect", client.#disconnectListener);
    return client;
  }

  get deviceInfo(): CodexMicroDeviceInfo {
    return toCodexMicroDeviceInfo(this.#device);
  }

  get connected(): boolean {
    return !this.#closed && this.#device.opened;
  }

  replaceHandlers(handlers: CodexMicroClientHandlers): void {
    this.#handlers = handlers;
  }

  async probe(): Promise<CodexMicroProbeResult> {
    const status = await this.request("device.status");
    const version = await this.request("sys.version");
    return { version, status, deviceStatus: parseDeviceStatus(status) };
  }

  async setThreadStatus(updates: readonly CodexMicroLightUpdate[]): Promise<unknown> {
    if (
      updates.some(
        ({ id, c, b, e, s, sk, sa }) =>
          !Number.isInteger(id) ||
          id < 0 ||
          id > 5 ||
          !Number.isInteger(c) ||
          c < 0 ||
          c > 0xffffff ||
          !Number.isFinite(b) ||
          b < 0 ||
          b > 1 ||
          !Number.isInteger(e) ||
          e < 0 ||
          e > 6 ||
          (s !== undefined && (!Number.isFinite(s) || s < 0 || s > 1)) ||
          (sk !== undefined && sk !== 0 && sk !== 1) ||
          (sa !== undefined && sa !== 0 && sa !== 1),
      )
    ) {
      throw new RangeError("Invalid Codex Micro light update");
    }
    return this.request("v.oai.thstatus", updates);
  }

  async setRgbConfig(config: CodexMicroRgbConfig): Promise<unknown> {
    const isValidZone = ({ e, b, s, m, c }: CodexMicroRgbZone): boolean =>
      Number.isInteger(e) &&
      e >= 0 &&
      e <= 6 &&
      Number.isFinite(b) &&
      b >= 0 &&
      b <= 1 &&
      Number.isFinite(s) &&
      s >= 0 &&
      s <= 1 &&
      m === 0 &&
      Number.isInteger(c) &&
      c >= 0 &&
      c <= 0xffffff;
    if (!isValidZone(config.keys) || !isValidZone(config.ambient)) {
      throw new RangeError("Invalid Codex Micro RGB zone configuration");
    }
    return this.request("v.oai.rgbcfg", config);
  }

  async request(method: string, params?: unknown): Promise<unknown> {
    this.#assertConnected();
    const id = this.#nextRequestId;
    this.#nextRequestId += 1;
    const request = buildRpcRequest(id, method, params);

    const response = new Promise<unknown>((resolve, reject) => {
      const timer = this.#setTimer(() => {
        this.#pending.delete(id);
        reject(
          new CodexMicroError(
            "request-timeout",
            `Codex Micro did not respond to ${method} within ${this.#requestTimeoutMs} ms`,
          ),
        );
      }, this.#requestTimeoutMs);
      this.#pending.set(id, { resolve, reject, timer });
    });
    // A physical device can answer synchronously from the final sendReport().
    // Mark the inner response promise as handled before sending so an RPC error
    // cannot briefly surface as an unhandled rejection before this method
    // returns the same promise to its caller.
    void response.catch(() => undefined);

    try {
      await this.send(request);
    } catch (error) {
      const pending = this.#pending.get(id);
      if (pending) {
        this.#clearTimer(pending.timer);
        this.#pending.delete(id);
        pending.reject(error);
      }
    }
    return response;
  }

  send(message: unknown): Promise<void> {
    const operation = this.#writeTail.then(async () => {
      this.#assertConnected();
      // Official physical-device requests are bare JSON. Newlines are reserved
      // for device-to-host and virtual-device message framing.
      const reports = encodeJsonReports(message, { newlineTerminated: false });
      for (let index = 0; index < reports.length; index += 1) {
        const report = reports[index] as Uint8Array;
        try {
          await this.#device.sendReport(CODEX_MICRO_REPORT_ID, Uint8Array.from(report).buffer);
          this.#handlers.onRawReport?.({
            direction: "output",
            reportId: CODEX_MICRO_REPORT_ID,
            body: report.slice(),
          });
        } catch (error) {
          throw classifyWebHidError(error, "report");
        }
        if (index < reports.length - 1) {
          await this.#sleep(CODEX_MICRO_INTER_REPORT_DELAY_MS);
        }
      }
    });
    this.#writeTail = operation.catch(() => undefined);
    return operation;
  }

  async close(): Promise<void> {
    if (this.#closed) return;
    this.#finishDisconnect();
    if (!this.#device.opened) return;
    try {
      await this.#device.close();
    } catch (error) {
      throw classifyWebHidError(error, "close");
    }
  }

  #assertConnected(): void {
    if (this.#closed || !this.#device.opened) {
      throw new CodexMicroError("disconnected", "Codex Micro is disconnected");
    }
  }

  #finishDisconnect(): void {
    if (this.#closed) return;
    this.#closed = true;
    this.#device.removeEventListener("inputreport", this.#inputListener);
    this.#hid.removeEventListener("disconnect", this.#disconnectListener);
    this.#assembler.reset();
    const error = new CodexMicroError("disconnected", "Codex Micro disconnected");
    for (const pending of this.#pending.values()) {
      this.#clearTimer(pending.timer);
      pending.reject(error);
    }
    this.#pending.clear();
  }

  #diagnostic(diagnostic: CodexMicroDiagnostic): void {
    this.#handlers.onDiagnostic?.(diagnostic);
  }

  #handleInputReport(reportId: number, data: DataView): void {
    this.#handlers.onRawReport?.({
      direction: "input",
      reportId,
      body: new Uint8Array(data.buffer, data.byteOffset, data.byteLength).slice(),
    });
    const fragment = decodeReportFragment(reportId, data);
    if (!fragment.ok) {
      this.#diagnostic({
        level: "warning",
        code: "invalid-report",
        message: fragment.reason,
        details: { reportId, byteLength: data.byteLength },
      });
      return;
    }

    const assembled = this.#assembler.push(fragment.payload);
    for (const message of assembled.errors) {
      this.#diagnostic({
        level: "warning",
        code: assembled.overflowed ? "receive-overflow" : "invalid-json",
        message,
      });
    }

    for (const raw of assembled.messages) {
      const parsed = parseDeviceMessage(raw);
      this.#handlers.onMessage?.(parsed);
      if (parsed.kind === "control") {
        this.#handlers.onControl?.(parsed.event);
      } else if (parsed.kind === "response") {
        this.#handleResponse(parsed.response);
      } else if (parsed.kind === "unknown") {
        this.#diagnostic({
          level: "warning",
          code: "unknown-message",
          message: parsed.reason,
        });
      }
    }
  }

  #handleResponse(response: CodexMicroRpcResponse): void {
    if (typeof response.id !== "number") {
      this.#diagnostic({
        level: "warning",
        code: "unknown-response",
        message: `Received a response with unsupported ID ${String(response.id)}`,
      });
      return;
    }
    const pending = this.#pending.get(response.id);
    if (!pending) {
      this.#diagnostic({
        level: "warning",
        code: "unknown-response",
        message: `Received an unexpected response for request ${response.id}`,
      });
      return;
    }

    this.#clearTimer(pending.timer);
    this.#pending.delete(response.id);
    if (response.error) {
      pending.reject(
        new CodexMicroError(
          "rpc-error",
          response.error.message ?? `Codex Micro RPC error ${String(response.error.code ?? "")}`,
        ),
      );
    } else {
      pending.resolve(response.result);
    }
  }
}

export async function connectCodexMicro(
  environment = getDefaultWebHidEnvironment(),
  options: CodexMicroClientOptions = {},
): Promise<CodexMicroClient> {
  const hid = requireHid(environment);
  let grantedDevices: readonly HidDeviceLike[];
  try {
    grantedDevices = (await hid.getDevices()).filter(isCodexMicroDevice);
  } catch (error) {
    throw classifyWebHidError(error, "enumerate");
  }
  const device =
    grantedDevices.length === 1
      ? (grantedDevices[0] as HidDeviceLike)
      : await requestCodexMicroDevice(environment);
  return CodexMicroClient.open(device, hid, options);
}

export async function chooseCodexMicro(
  environment = getDefaultWebHidEnvironment(),
  options: CodexMicroClientOptions = {},
): Promise<CodexMicroClient> {
  const hid = requireHid(environment);
  const device = await requestCodexMicroDevice(environment);
  return CodexMicroClient.open(device, hid, options);
}

export async function reconnectGrantedCodexMicro(
  device: HidDeviceLike,
  environment = getDefaultWebHidEnvironment(),
  options: CodexMicroClientOptions = {},
): Promise<CodexMicroClient> {
  const hid = requireHid(environment);
  return CodexMicroClient.open(device, hid, options);
}

export async function connectGrantedCodexMicro(
  environment = getDefaultWebHidEnvironment(),
  options: CodexMicroClientOptions = {},
  deviceIndex = 0,
): Promise<CodexMicroClient> {
  const hid = requireHid(environment);
  let devices: readonly HidDeviceLike[];
  try {
    devices = (await hid.getDevices()).filter(isCodexMicroDevice);
  } catch (error) {
    throw classifyWebHidError(error, "enumerate");
  }
  const device = devices[deviceIndex];
  if (!device) {
    throw new CodexMicroError("no-device", "No previously granted Codex Micro is available");
  }
  return CodexMicroClient.open(device, hid, options);
}
