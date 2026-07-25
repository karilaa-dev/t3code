/** Official Codex Micro report framing and protocol parsing shared by T3 clients. */
import type {
  CodexMicroControlEvent,
  CodexMicroDeviceStatus,
  CodexMicroLightUpdate,
  CodexMicroParsedMessage,
  CodexMicroRpcRequest,
} from "./types";

export const CODEX_MICRO_VENDOR_ID = 0x303a;
export const CODEX_MICRO_PRODUCT_ID = 0x8360;
export const CODEX_MICRO_USAGE_PAGE = 0xff00;
export const CODEX_MICRO_USAGE = 0x01;
export const CODEX_MICRO_REPORT_ID = 6;
export const CODEX_MICRO_REPORT_BODY_BYTES = 63;
export const CODEX_MICRO_FRAGMENT_BYTES = 61;
export const CODEX_MICRO_MESSAGE_TYPE = 2;
export const CODEX_MICRO_INTER_REPORT_DELAY_MS = 4;
export const CODEX_MICRO_MAX_RECEIVE_BYTES = 16_384;
export const CODEX_MICRO_JOYSTICK_DEADZONE = 0.12;

export const CODEX_MICRO_FILTER = Object.freeze({
  vendorId: CODEX_MICRO_VENDOR_ID,
  productId: CODEX_MICRO_PRODUCT_ID,
  usagePage: CODEX_MICRO_USAGE_PAGE,
  usage: CODEX_MICRO_USAGE,
});

export const CODEX_MICRO_COMMAND_IDS = Object.freeze([
  "ACT06",
  "ACT07",
  "ACT08",
  "ACT09",
  "ACT10",
  "ACT11",
  "ACT12",
] as const);

export const CODEX_MICRO_LED_PRESETS = Object.freeze({
  idle: { c: 0xffffff, b: 1, e: 1, sk: 0, sa: 0 },
  thinking: { c: 0x3b82f6, b: 1, e: 4, s: 0.4, sk: 0, sa: 0 },
  complete: { c: 0x22c55e, b: 1, e: 1, sk: 0, sa: 0 },
  requiresInput: { c: 0xf59e0b, b: 1, e: 4, s: 0.4, sk: 0, sa: 0 },
  error: { c: 0xef4444, b: 1, e: 4, s: 0.4, sk: 0, sa: 0 },
  off: { c: 0x000000, b: 0, e: 0, sk: 0, sa: 0 },
} satisfies Readonly<Record<string, Omit<CodexMicroLightUpdate, "id">>>);

const textEncoder = new TextEncoder();

export interface DecodedReportFragment {
  readonly ok: true;
  readonly payload: Uint8Array;
}

export interface InvalidReportFragment {
  readonly ok: false;
  readonly reason: string;
}

export function encodeJsonReports(
  message: unknown,
  options: { readonly newlineTerminated?: boolean } = {},
): readonly Uint8Array[] {
  const json = JSON.stringify(message);
  const bytes = textEncoder.encode(options.newlineTerminated === false ? json : `${json}\n`);
  const reports: Uint8Array[] = [];

  for (let offset = 0; offset < bytes.length; offset += CODEX_MICRO_FRAGMENT_BYTES) {
    const chunk = bytes.subarray(offset, offset + CODEX_MICRO_FRAGMENT_BYTES);
    const report = new Uint8Array(CODEX_MICRO_REPORT_BODY_BYTES);
    report[0] = CODEX_MICRO_MESSAGE_TYPE;
    report[1] = chunk.length;
    report.set(chunk, 2);
    reports.push(report);
  }

  return reports;
}

export function decodeReportFragment(
  reportId: number,
  reportBody: DataView | Uint8Array,
): DecodedReportFragment | InvalidReportFragment {
  if (reportId !== CODEX_MICRO_REPORT_ID) {
    return { ok: false, reason: `Unexpected report ID ${reportId}` };
  }

  const bytes =
    reportBody instanceof Uint8Array
      ? reportBody
      : new Uint8Array(reportBody.buffer, reportBody.byteOffset, reportBody.byteLength);

  if (bytes.byteLength !== CODEX_MICRO_REPORT_BODY_BYTES) {
    return {
      ok: false,
      reason: `Expected ${CODEX_MICRO_REPORT_BODY_BYTES} report bytes, received ${bytes.byteLength}`,
    };
  }
  if (bytes[0] !== CODEX_MICRO_MESSAGE_TYPE) {
    return { ok: false, reason: `Unexpected message type ${String(bytes[0])}` };
  }

  const payloadLength = bytes[1] ?? 0;
  if (payloadLength > CODEX_MICRO_FRAGMENT_BYTES) {
    return { ok: false, reason: `Invalid payload length ${payloadLength}` };
  }

  return { ok: true, payload: bytes.slice(2, 2 + payloadLength) };
}

export interface JsonMessageAssemblerResult {
  readonly messages: readonly unknown[];
  readonly errors: readonly string[];
  readonly overflowed: boolean;
}

export class JsonMessageAssembler {
  readonly #maxBytes: number;
  #buffer = new Uint8Array(0);
  readonly #decoder = new TextDecoder("utf-8", { fatal: true });

  constructor(maxBytes = CODEX_MICRO_MAX_RECEIVE_BYTES) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
      throw new RangeError("maxBytes must be a positive integer");
    }
    this.#maxBytes = maxBytes;
  }

  get bufferedBytes(): number {
    return this.#buffer.byteLength;
  }

  reset(): void {
    this.#buffer = new Uint8Array(0);
  }

  push(fragment: Uint8Array): JsonMessageAssemblerResult {
    if (this.#buffer.byteLength + fragment.byteLength > this.#maxBytes) {
      this.reset();
      return {
        messages: [],
        errors: [`Receive buffer exceeded ${this.#maxBytes} bytes and was cleared`],
        overflowed: true,
      };
    }

    const combined = new Uint8Array(this.#buffer.byteLength + fragment.byteLength);
    combined.set(this.#buffer);
    combined.set(fragment, this.#buffer.byteLength);
    this.#buffer = combined;

    const messages: unknown[] = [];
    const errors: string[] = [];
    let consumed = 0;

    for (let index = 0; index < this.#buffer.byteLength; index += 1) {
      if (this.#buffer[index] !== 0x0a) continue;

      const line = this.#buffer.subarray(consumed, index);
      consumed = index + 1;
      if (line.byteLength === 0) continue;

      try {
        messages.push(JSON.parse(this.#decoder.decode(line)) as unknown);
      } catch (error) {
        errors.push(
          error instanceof Error
            ? `Invalid JSON message: ${error.message}`
            : "Invalid JSON message",
        );
      }
    }

    if (consumed > 0) {
      this.#buffer = this.#buffer.slice(consumed);
    }

    return { messages, errors, overflowed: false };
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

function firstValue(record: Readonly<Record<string, unknown>>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (key in record) return record[key];
  }
  return undefined;
}

function statusIndex(value: unknown): string | number | undefined {
  if (typeof value === "string") return value;
  return isFiniteNumber(value) ? value : undefined;
}

/**
 * Parses the observed `device.status` result without retaining unknown fields.
 * The snake_case names are emitted by the Core2 compatibility firmware while
 * the camelCase aliases keep the parser tolerant of official firmware changes.
 */
export function parseDeviceStatus(value: unknown): CodexMicroDeviceStatus {
  if (!isRecord(value)) return {};

  const firmwareValue = firstValue(value, [
    "version",
    "firmware",
    "firmware_version",
    "firmwareVersion",
  ]);
  const batteryValue = firstValue(value, [
    "battery",
    "battery_percent",
    "batteryPercent",
    "battery_level",
    "batteryLevel",
  ]);
  const batteryRecord = isRecord(batteryValue) ? batteryValue : undefined;
  const batteryLevelValue = batteryRecord
    ? firstValue(batteryRecord, [
        "percent",
        "percentage",
        "level",
        "battery_percent",
        "batteryPercent",
        "battery_level",
        "batteryLevel",
      ])
    : batteryValue;
  const topLevelChargingValue = firstValue(value, ["is_charging", "isCharging", "charging"]);
  const chargingValue =
    topLevelChargingValue ??
    (batteryRecord
      ? firstValue(batteryRecord, ["is_charging", "isCharging", "charging"])
      : undefined);
  const profileValue = firstValue(value, [
    "profile_index",
    "profileIndex",
    "profileName",
    "activeProfile",
    "profile",
  ]);
  const layerValue = firstValue(value, ["layer_index", "layerIndex", "activeLayer", "layer"]);

  const firmware =
    typeof firmwareValue === "string" || isFiniteNumber(firmwareValue)
      ? String(firmwareValue)
      : undefined;
  const batteryPercent = isFiniteNumber(batteryLevelValue)
    ? Math.min(100, Math.max(0, batteryLevelValue))
    : undefined;
  const charging =
    typeof chargingValue === "boolean"
      ? chargingValue
      : chargingValue === 0 || chargingValue === 1
        ? chargingValue === 1
        : undefined;
  const profile = statusIndex(profileValue);
  const layer = statusIndex(layerValue);

  return {
    ...(firmware === undefined ? {} : { firmware }),
    ...(batteryPercent === undefined ? {} : { batteryPercent }),
    ...(charging === undefined ? {} : { charging }),
    ...(profile === undefined ? {} : { profile }),
    ...(layer === undefined ? {} : { layer }),
  };
}

function parseButtonEvent(params: unknown): CodexMicroControlEvent | undefined {
  if (!isRecord(params) || typeof params.k !== "string" || !isFiniteNumber(params.act)) {
    return undefined;
  }

  const id = params.k;
  if (/^AG0[0-5]$/.test(id) && (params.act === 0 || params.act === 1)) {
    return {
      control: "agent",
      id,
      index: Number(id.slice(-1)),
      action: params.act === 1 ? "press" : "release",
    };
  }

  const normalizedCommandId = id === "ACT10_ACT11" ? "ACT10" : id;
  const commandIndex = CODEX_MICRO_COMMAND_IDS.indexOf(
    normalizedCommandId as (typeof CODEX_MICRO_COMMAND_IDS)[number],
  );
  if (commandIndex >= 0 && (params.act === 0 || params.act === 1)) {
    return {
      control: "command",
      id,
      index: commandIndex,
      action: params.act === 1 ? "press" : "release",
    };
  }

  if (id === "ENC" && (params.act === 0 || params.act === 1)) {
    return {
      control: "dial",
      id,
      action: params.act === 1 ? "press" : "release",
    };
  }
  // Retail v0.4.1 reports the encoder labels from the switch's electrical
  // orientation, which is reversed from the direction seen from above.
  if (id === "ENC_CC" && params.act === 2) {
    return { control: "dial", id, action: "clockwise" };
  }
  if (id === "ENC_CW" && params.act === 2) {
    return { control: "dial", id, action: "counterclockwise" };
  }

  return undefined;
}

function parseJoystickEvent(params: unknown): CodexMicroControlEvent | undefined {
  if (!isRecord(params) || !isFiniteNumber(params.a) || !isFiniteNumber(params.d)) {
    return undefined;
  }

  const normalizedAngle = ((params.a % 1) + 1) % 1;
  const directions = ["right", "down", "left", "up"] as const;
  const direction = directions[Math.round(normalizedAngle * directions.length) % directions.length];
  if (!direction) return undefined;

  return {
    control: "joystick",
    direction,
    action: params.d > CODEX_MICRO_JOYSTICK_DEADZONE ? "press" : "release",
    angle: params.a,
    distance: params.d,
  };
}

export function parseDeviceMessage(raw: unknown): CodexMicroParsedMessage {
  if (!isRecord(raw)) {
    return { kind: "unknown", raw, reason: "Message is not an object" };
  }

  if (
    (typeof raw.id === "number" || typeof raw.id === "string") &&
    ("result" in raw || "error" in raw)
  ) {
    return {
      kind: "response",
      response: {
        id: raw.id,
        ...("result" in raw ? { result: raw.result } : {}),
        ...(isRecord(raw.error)
          ? {
              error: {
                ...(isFiniteNumber(raw.error.code) ? { code: raw.error.code } : {}),
                ...(typeof raw.error.message === "string" ? { message: raw.error.message } : {}),
                ...("data" in raw.error ? { data: raw.error.data } : {}),
              },
            }
          : {}),
      },
      raw,
    };
  }

  const method =
    typeof raw.method === "string" ? raw.method : typeof raw.m === "string" ? raw.m : undefined;
  const hasParams = "params" in raw || "p" in raw;
  const params = "params" in raw ? raw.params : raw.p;

  if (method === undefined) {
    return { kind: "unknown", raw, reason: "Message has neither a method nor response ID" };
  }

  const control =
    method === "v.oai.hid"
      ? parseButtonEvent(params)
      : method === "v.oai.rad"
        ? parseJoystickEvent(params)
        : undefined;

  if (control) return { kind: "control", event: control, raw };
  if (method === "v.oai.hid" || method === "v.oai.rad") {
    return { kind: "unknown", raw, reason: `Invalid ${method} parameters` };
  }

  return {
    kind: "event",
    event: {
      method,
      ...(hasParams ? { params } : {}),
    },
    raw,
  };
}

export function buildRpcRequest(
  id: number,
  method: string,
  params?: unknown,
): CodexMicroRpcRequest {
  return {
    method,
    id,
    ...(params === undefined ? {} : { params }),
  };
}

export function buildThreadStatusUpdates(
  ids: readonly CodexMicroLightUpdate["id"][],
  status: Omit<CodexMicroLightUpdate, "id">,
): readonly CodexMicroLightUpdate[] {
  return ids.map((id) => ({ id, ...status }));
}
