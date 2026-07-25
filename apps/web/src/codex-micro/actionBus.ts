import type { CodexMicroActionId, CodexMicroAgentKeyMode } from "./configuration";

export type CodexMicroActionHandler = (actionId: CodexMicroActionId) => boolean;
export type CodexMicroActionDispatchResult = "handled" | "unhandled" | "suppressed";

export type CodexMicroThreadNavigation =
  | { readonly kind: "traverse"; readonly direction: "previous" | "next" }
  | { readonly kind: "jump"; readonly index: number };

export interface CodexMicroAgentThreadKeys {
  readonly recent: readonly string[];
  readonly priority: readonly string[];
}

export function selectCodexMicroAgentThreadKeys(
  mode: CodexMicroAgentKeyMode,
  threadKeys: CodexMicroAgentThreadKeys,
): readonly string[] {
  switch (mode) {
    case "recent-chats":
      return threadKeys.recent;
    case "priority-chats":
    case "custom-assignments":
      return threadKeys.priority;
  }
}

export function resolveCodexMicroThreadNavigation(
  actionId: CodexMicroActionId,
): CodexMicroThreadNavigation | null {
  if (actionId === "previous-thread" || actionId === "next-thread") {
    return {
      kind: "traverse",
      direction: actionId === "previous-thread" ? "previous" : "next",
    };
  }
  const match = /^jump-to-thread-([1-6])$/.exec(actionId);
  if (!match) return null;
  return { kind: "jump", index: Number(match[1]) - 1 };
}

export interface CodexMicroActionBus {
  subscribe(handler: CodexMicroActionHandler): () => void;
  dispatch(actionId: CodexMicroActionId): CodexMicroActionDispatchResult;
  acquireExecutionSuspension(): () => void;
}

/** Creates an insertion-ordered, synchronous action bus. */
export function createCodexMicroActionBus(): CodexMicroActionBus {
  const handlers = new Set<CodexMicroActionHandler>();
  const suspensionLeases = new Set<symbol>();

  return {
    subscribe(handler) {
      handlers.add(handler);
      return function unsubscribe() {
        handlers.delete(handler);
      };
    },
    dispatch(actionId) {
      if (actionId === "none") return "handled";
      if (suspensionLeases.size > 0) return "suppressed";
      for (const handler of Array.from(handlers)) {
        if (handler(actionId)) return "handled";
      }
      return "unhandled";
    },
    acquireExecutionSuspension() {
      const lease = Symbol("Codex Micro action execution suspension");
      suspensionLeases.add(lease);
      return function releaseExecutionSuspension() {
        suspensionLeases.delete(lease);
      };
    },
  };
}

const codexMicroActionBus = createCodexMicroActionBus();

export function subscribeCodexMicroAction(handler: CodexMicroActionHandler): () => void {
  return codexMicroActionBus.subscribe(handler);
}

export function dispatchCodexMicroAction(
  actionId: CodexMicroActionId,
): CodexMicroActionDispatchResult {
  return codexMicroActionBus.dispatch(actionId);
}

export function acquireCodexMicroActionExecutionSuspension(): () => void {
  return codexMicroActionBus.acquireExecutionSuspension();
}
