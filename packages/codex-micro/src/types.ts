/** Browser-neutral structural types for the official Codex Micro WebHID interface. */
export interface HidReportItemLike {
  readonly reportSize: number;
  readonly reportCount: number;
}

export interface HidReportInfoLike {
  readonly reportId: number;
  readonly items: readonly HidReportItemLike[];
}

export interface HidCollectionInfoLike {
  readonly usagePage: number;
  readonly usage: number;
  readonly inputReports: readonly HidReportInfoLike[];
  readonly outputReports: readonly HidReportInfoLike[];
  readonly children: readonly HidCollectionInfoLike[];
}

export interface HidInputReportEventLike {
  readonly device: HidDeviceLike;
  readonly reportId: number;
  readonly data: DataView;
}

export interface HidConnectionEventLike {
  readonly device: HidDeviceLike;
}

export type HidInputReportListener = (event: HidInputReportEventLike) => void;
export type HidConnectionListener = (event: HidConnectionEventLike) => void;

export interface HidDeviceLike {
  readonly opened: boolean;
  readonly vendorId: number;
  readonly productId: number;
  readonly productName: string;
  readonly collections: readonly HidCollectionInfoLike[];
  open(): Promise<void>;
  close(): Promise<void>;
  sendReport(reportId: number, data: BufferSource): Promise<void>;
  addEventListener(type: "inputreport", listener: HidInputReportListener): void;
  removeEventListener(type: "inputreport", listener: HidInputReportListener): void;
}

export interface HidLike {
  requestDevice(options: {
    readonly filters: readonly {
      readonly vendorId?: number;
      readonly productId?: number;
      readonly usagePage?: number;
      readonly usage?: number;
    }[];
  }): Promise<readonly HidDeviceLike[]>;
  getDevices(): Promise<readonly HidDeviceLike[]>;
  addEventListener(type: "connect" | "disconnect", listener: HidConnectionListener): void;
  removeEventListener(type: "connect" | "disconnect", listener: HidConnectionListener): void;
}

export type CodexMicroDiagnosticLevel = "debug" | "info" | "warning" | "error";

export interface CodexMicroDiagnostic {
  readonly level: CodexMicroDiagnosticLevel;
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface CodexMicroDeviceInfo {
  readonly productName: string;
  readonly vendorId: number;
  readonly productId: number;
  readonly opened: boolean;
}

export interface CodexMicroRawReport {
  readonly direction: "input" | "output";
  readonly reportId: number;
  readonly body: Uint8Array;
}

export type CodexMicroButtonAction = "press" | "release";

export type CodexMicroControlEvent =
  | {
      readonly control: "agent";
      readonly id: string;
      readonly index: number;
      readonly action: CodexMicroButtonAction;
    }
  | {
      readonly control: "command";
      readonly id: string;
      readonly index: number;
      readonly action: CodexMicroButtonAction;
    }
  | {
      readonly control: "dial";
      readonly id: "ENC" | "ENC_CC" | "ENC_CW";
      readonly action: CodexMicroButtonAction | "counterclockwise" | "clockwise";
    }
  | {
      readonly control: "joystick";
      readonly direction: "right" | "down" | "left" | "up";
      readonly action: CodexMicroButtonAction;
      readonly angle: number;
      readonly distance: number;
    };

export interface CodexMicroRpcRequest {
  readonly method: string;
  readonly id: number;
  readonly params?: unknown;
}

export interface CodexMicroRpcResponse {
  readonly id: number | string;
  readonly result?: unknown;
  readonly error?: {
    readonly code?: number;
    readonly message?: string;
    readonly data?: unknown;
  };
}

export interface CodexMicroRpcEvent {
  readonly method: string;
  readonly params?: unknown;
}

export type CodexMicroParsedMessage =
  | { readonly kind: "control"; readonly event: CodexMicroControlEvent; readonly raw: unknown }
  | { readonly kind: "response"; readonly response: CodexMicroRpcResponse; readonly raw: unknown }
  | { readonly kind: "event"; readonly event: CodexMicroRpcEvent; readonly raw: unknown }
  | { readonly kind: "unknown"; readonly raw: unknown; readonly reason: string };

export type CodexMicroLightEffect = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export interface CodexMicroLightUpdate {
  readonly id: 0 | 1 | 2 | 3 | 4 | 5;
  readonly c: number;
  readonly b: number;
  readonly e: CodexMicroLightEffect;
  readonly s?: number;
  readonly sk?: number;
  readonly sa?: number;
}

export interface CodexMicroRgbZone {
  readonly e: CodexMicroLightEffect;
  readonly b: number;
  readonly s: number;
  readonly m: 0;
  readonly c: number;
}

export interface CodexMicroRgbConfig {
  readonly keys: CodexMicroRgbZone;
  readonly ambient: CodexMicroRgbZone;
}

export interface CodexMicroDeviceStatus {
  readonly firmware?: string;
  readonly batteryPercent?: number;
  readonly charging?: boolean;
  readonly profile?: string | number;
  readonly layer?: string | number;
}

export interface CodexMicroProbeResult {
  readonly version: unknown;
  readonly status: unknown;
  readonly deviceStatus: CodexMicroDeviceStatus;
}

export interface CodexMicroClientHandlers {
  readonly onControl?: (event: CodexMicroControlEvent) => void;
  readonly onMessage?: (message: CodexMicroParsedMessage) => void;
  readonly onRawReport?: (report: CodexMicroRawReport) => void;
  readonly onDiagnostic?: (diagnostic: CodexMicroDiagnostic) => void;
  readonly onDisconnect?: () => void;
}
