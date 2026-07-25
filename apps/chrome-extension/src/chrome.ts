export interface ChromeMessageSender {
  readonly frameId?: number;
  readonly documentId?: string;
  readonly url?: string;
  readonly tab?: {
    readonly id?: number;
    readonly windowId?: number;
    readonly url?: string;
  };
}

export interface ChromePort {
  readonly name: string;
  readonly sender?: ChromeMessageSender;
  postMessage(message: unknown): void;
  disconnect(): void;
  readonly onMessage: {
    addListener(listener: (message: unknown) => void): void;
  };
  readonly onDisconnect: {
    addListener(listener: () => void): void;
  };
}

interface ChromeEvent<T> {
  addListener(listener: T): void;
}

export interface ChromeApi {
  readonly runtime: {
    readonly id: string;
    connect(options: { readonly name: string }): ChromePort;
    getURL(path: string): string;
    sendMessage(message: unknown): Promise<unknown>;
    readonly onConnect: ChromeEvent<(port: ChromePort) => void>;
    readonly onMessage: ChromeEvent<
      (
        message: unknown,
        sender: ChromeMessageSender,
        sendResponse: (response?: unknown) => void,
      ) => boolean | void
    >;
  };
  readonly storage: {
    readonly local: {
      get(keys?: string | readonly string[] | null): Promise<Record<string, unknown>>;
      set(items: Readonly<Record<string, unknown>>): Promise<void>;
    };
  };
  readonly tabs: {
    create(createProperties: { readonly url: string; readonly active?: boolean }): Promise<unknown>;
    reload(tabId: number): Promise<void>;
    query(queryInfo: {
      readonly active?: boolean;
      readonly currentWindow?: boolean;
      readonly windowId?: number;
    }): Promise<
      readonly { readonly id?: number; readonly windowId?: number; readonly url?: string }[]
    >;
    readonly onActivated: ChromeEvent<
      (activeInfo: { readonly tabId: number; readonly windowId: number }) => void
    >;
    readonly onRemoved: ChromeEvent<(tabId: number) => void>;
  };
  readonly windows: {
    readonly WINDOW_ID_NONE: number;
    readonly onFocusChanged: ChromeEvent<(windowId: number) => void>;
  };
  readonly permissions: {
    contains(permissions: { readonly origins?: readonly string[] }): Promise<boolean>;
    getAll(): Promise<{ readonly origins?: readonly string[] }>;
    request(permissions: { readonly origins?: readonly string[] }): Promise<boolean>;
    remove(permissions: { readonly origins?: readonly string[] }): Promise<boolean>;
  };
  readonly scripting: {
    getRegisteredContentScripts(
      filter?: Readonly<{ ids?: readonly string[] }>,
    ): Promise<readonly { readonly id: string; readonly matches?: readonly string[] }[]>;
    registerContentScripts(
      scripts: readonly {
        readonly id: string;
        readonly js: readonly string[];
        readonly matches: readonly string[];
        readonly allFrames?: boolean;
        readonly persistAcrossSessions?: boolean;
        readonly runAt?: "document_start" | "document_end" | "document_idle";
      }[],
    ): Promise<void>;
    unregisterContentScripts(filter: { readonly ids: readonly string[] }): Promise<void>;
  };
}

export const chromeApi = (globalThis as typeof globalThis & { readonly chrome: ChromeApi }).chrome;
