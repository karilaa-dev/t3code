import { describe, expect, it, vi } from "@effect/vitest";

import {
  acquireCodexMicroActionExecutionSuspension,
  createCodexMicroActionBus,
  dispatchCodexMicroAction,
  resolveCodexMicroThreadNavigation,
  selectCodexMicroAgentThreadKeys,
  subscribeCodexMicroAction,
} from "./actionBus";

describe("Codex Micro action bus", () => {
  it("dispatches synchronously in subscription order and stops at the first handled action", () => {
    const bus = createCodexMicroActionBus();
    const calls: string[] = [];
    bus.subscribe((actionId) => {
      calls.push(`first:${actionId}`);
      return false;
    });
    bus.subscribe((actionId) => {
      calls.push(`second:${actionId}`);
      return true;
    });
    bus.subscribe((actionId) => {
      calls.push(`third:${actionId}`);
      return true;
    });

    expect(bus.dispatch("open-settings")).toBe("handled");
    expect(calls).toEqual(["first:open-settings", "second:open-settings"]);
  });

  it("accepts the explicit no-action mapping without notifying handlers", () => {
    const bus = createCodexMicroActionBus();
    const handler = vi.fn(() => false);
    bus.subscribe(handler);

    expect(bus.dispatch("none")).toBe("handled");
    expect(handler).not.toHaveBeenCalled();
  });

  it("suppresses execution until every idempotent lease is released", () => {
    const bus = createCodexMicroActionBus();
    const handler = vi.fn(() => true);
    bus.subscribe(handler);
    const releaseFirst = bus.acquireExecutionSuspension();
    const releaseSecond = bus.acquireExecutionSuspension();

    expect(bus.dispatch("open-settings")).toBe("suppressed");
    expect(bus.dispatch("none")).toBe("handled");
    expect(handler).not.toHaveBeenCalled();

    releaseFirst();
    releaseFirst();
    expect(bus.dispatch("open-settings")).toBe("suppressed");

    releaseSecond();
    expect(bus.dispatch("open-settings")).toBe("handled");
    expect(handler).toHaveBeenCalledOnce();
  });

  it("resolves thread traversal and the six hardware jump targets", () => {
    expect(resolveCodexMicroThreadNavigation("previous-thread")).toEqual({
      kind: "traverse",
      direction: "previous",
    });
    expect(resolveCodexMicroThreadNavigation("next-thread")).toEqual({
      kind: "traverse",
      direction: "next",
    });
    expect(resolveCodexMicroThreadNavigation("jump-to-thread-1")).toEqual({
      kind: "jump",
      index: 0,
    });
    expect(resolveCodexMicroThreadNavigation("jump-to-thread-6")).toEqual({
      kind: "jump",
      index: 5,
    });
    expect(resolveCodexMicroThreadNavigation("toggle-sidebar")).toBeNull();
  });

  it("selects the configured agent thread ordering", () => {
    const threadKeys = {
      recent: ["recent"],
      priority: ["priority"],
    };

    expect(selectCodexMicroAgentThreadKeys("recent-chats", threadKeys)).toBe(threadKeys.recent);
    expect(selectCodexMicroAgentThreadKeys("priority-chats", threadKeys)).toBe(threadKeys.priority);
    expect(selectCodexMicroAgentThreadKeys("custom-assignments", threadKeys)).toBe(
      threadKeys.priority,
    );
  });

  it("returns unhandled and removes only the subscribed handler", () => {
    const bus = createCodexMicroActionBus();
    const first = vi.fn(() => false);
    const second = vi.fn(() => false);
    const unsubscribeFirst = bus.subscribe(first);
    bus.subscribe(second);

    unsubscribeFirst();
    unsubscribeFirst();

    expect(bus.dispatch("toggle-sidebar")).toBe("unhandled");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });

  it("scopes execution suspension on the shared bus", () => {
    const handler = vi.fn(() => true);
    const unsubscribe = subscribeCodexMicroAction(handler);
    const resume = acquireCodexMicroActionExecutionSuspension();

    try {
      expect(dispatchCodexMicroAction("focus-composer")).toBe("suppressed");
      expect(handler).not.toHaveBeenCalled();
    } finally {
      resume();
      unsubscribe();
    }
  });

  it("provides the same short-circuiting behavior through the shared bus", () => {
    const first = vi.fn(() => true);
    const second = vi.fn(() => true);
    const unsubscribeFirst = subscribeCodexMicroAction(first);
    const unsubscribeSecond = subscribeCodexMicroAction(second);

    try {
      expect(dispatchCodexMicroAction("focus-composer")).toBe("handled");
      expect(first).toHaveBeenCalledWith("focus-composer");
      expect(second).not.toHaveBeenCalled();
    } finally {
      unsubscribeFirst();
      unsubscribeSecond();
    }
  });
});
