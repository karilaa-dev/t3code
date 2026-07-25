import { describe, expect, it, vi } from "@effect/vitest";

import {
  clearCodexMicroComposerNavigationSource,
  setCodexMicroComposerNavigationOpen,
  subscribeCodexMicroComposerNavigation,
} from "./composerNavigationLighting";

describe("Codex Micro composer-navigation lighting", () => {
  it("stays active until every mounted composer closes", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeCodexMicroComposerNavigation(listener);

    setCodexMicroComposerNavigationOpen("primary", true);
    setCodexMicroComposerNavigationOpen("side", true);
    clearCodexMicroComposerNavigationSource("primary");
    expect(listener.mock.calls.map(([open]) => open)).toEqual([false, true]);

    clearCodexMicroComposerNavigationSource("side");
    expect(listener.mock.calls.map(([open]) => open)).toEqual([false, true, false]);
    unsubscribe();
  });
});
