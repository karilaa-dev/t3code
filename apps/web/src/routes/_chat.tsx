import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { useAtomValue } from "@effect/atom-react";
import { useCallback, useEffect, useMemo, type ReactNode } from "react";

import { isCommandPaletteOpen, openCommandPalette } from "../commandPaletteBus";
import { subscribeCodexMicroAction } from "../codex-micro/actionBus";
import type { CodexMicroActionId } from "../codex-micro/configuration";
import { useClientSettings } from "../hooks/useSettings";
import { useProjects } from "../state/entities";
import { dispatchPreviewAction, type PreviewAction } from "../components/preview/previewActionBus";
import { useHandleNewThread } from "../hooks/useHandleNewThread";
import {
  resolveThreadActionProjectRef,
  startNewLocalThreadFromContext,
  startNewThreadFromContext,
} from "../lib/chatThreadActions";
import { isPreviewFocused } from "../lib/previewFocus";
import { isTerminalFocused } from "../lib/terminalFocus";
import { resolveShortcutCommand } from "../keybindings";
import { selectThreadTerminalUiState, useTerminalUiStateStore } from "../terminalUiStateStore";
import { isPreviewSupportedInRuntime } from "../previewStateStore";
import { selectActiveRightPanel, useRightPanelStore } from "../rightPanelStore";
import { useThreadSelectionStore } from "../threadSelectionStore";
import { stackedThreadToast, toastManager } from "~/components/ui/toast";
import { primaryServerKeybindingsAtom } from "~/state/server";

function previewActionForCodexMicro(actionId: CodexMicroActionId): PreviewAction | null {
  switch (actionId) {
    case "toggle-preview":
      return "toggle-panel";
    case "refresh-preview":
      return "refresh";
    case "focus-preview-url":
      return "focus-url";
    case "preview-zoom-in":
      return "zoom-in";
    case "preview-zoom-out":
      return "zoom-out";
    case "reset-preview-zoom":
      return "reset-zoom";
    default:
      return null;
  }
}

function previewActionForShortcut(
  command: ReturnType<typeof resolveShortcutCommand>,
): PreviewAction | null {
  switch (command) {
    case "preview.toggle":
      return "toggle-panel";
    case "preview.refresh":
      return "refresh";
    case "preview.focusUrl":
      return "focus-url";
    case "preview.zoomIn":
      return "zoom-in";
    case "preview.zoomOut":
      return "zoom-out";
    case "preview.resetZoom":
      return "reset-zoom";
    default:
      return null;
  }
}

function ChatRouteGlobalShortcuts(): ReactNode {
  const clearSelection = useThreadSelectionStore((state) => state.clearSelection);
  const selectedThreadKeysSize = useThreadSelectionStore((state) => state.selectedThreadKeys.size);
  const { activeDraftThread, activeThread, defaultProjectRef, handleNewThread, routeThreadRef } =
    useHandleNewThread();
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const sidebarV2Enabled = useClientSettings((settings) => settings.sidebarV2Enabled);
  const projectCount = useProjects().length;
  const terminalOpen = useTerminalUiStateStore((state) =>
    routeThreadRef
      ? selectThreadTerminalUiState(state.terminalUiStateByThreadKey, routeThreadRef).terminalOpen
      : false,
  );
  // The `previewOpen` shortcut-context flag here uses the store-only value;
  // the URL-aware arbitration lives inside ChatView's `onTogglePreview`,
  // which we invoke via the action bus to avoid duplicating the rule.
  const previewOpen = useRightPanelStore((state) =>
    routeThreadRef
      ? selectActiveRightPanel(state.byThreadKey, routeThreadRef) === "preview"
      : false,
  );
  const threadActionContext = useMemo(
    () => ({
      activeDraftThread,
      activeThread: activeThread ?? undefined,
      defaultProjectRef,
      handleNewThread,
    }),
    [activeDraftThread, activeThread, defaultProjectRef, handleNewThread],
  );
  const canStartThread = resolveThreadActionProjectRef(threadActionContext) !== null;
  const startLocalThread = useCallback(() => {
    if (isCommandPaletteOpen() || !canStartThread) return false;
    void startNewLocalThreadFromContext(threadActionContext);
    return true;
  }, [canStartThread, threadActionContext]);
  const startThread = useCallback(() => {
    if (isCommandPaletteOpen() || !canStartThread) return false;
    // Sidebar v2 routes creation through the command palette whenever there is
    // a real choice to make; v1 and single-project setups create immediately.
    if (sidebarV2Enabled && projectCount > 1) {
      openCommandPalette({ open: "new-thread-in" });
      return true;
    }
    void startNewThreadFromContext(threadActionContext);
    return true;
  }, [canStartThread, projectCount, sidebarV2Enabled, threadActionContext]);
  const runPreviewAction = useCallback(
    (action: PreviewAction): boolean => {
      if (isCommandPaletteOpen() || !routeThreadRef) return false;
      if (action === "toggle-panel") {
        if (!isPreviewSupportedInRuntime()) {
          toastManager.add(
            stackedThreadToast({
              type: "info",
              title: "Preview is desktop-only",
              description: "Open T3 Code in the desktop app to use the in-app preview.",
            }),
          );
          return false;
        }
      } else if (!previewOpen) {
        return false;
      }
      dispatchPreviewAction(action);
      return true;
    },
    [previewOpen, routeThreadRef],
  );

  useEffect(
    () =>
      subscribeCodexMicroAction((actionId) => {
        if (actionId === "start-new-thread") return startThread();
        if (actionId === "start-new-local-thread") return startLocalThread();
        const previewAction = previewActionForCodexMicro(actionId);
        return previewAction ? runPreviewAction(previewAction) : false;
      }),
    [runPreviewAction, startLocalThread, startThread],
  );

  useEffect(() => {
    const onWindowKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const command = resolveShortcutCommand(event, keybindings, {
        context: {
          terminalFocus: isTerminalFocused(),
          terminalOpen,
          previewFocus: isPreviewFocused(),
          previewOpen,
        },
      });

      if (isCommandPaletteOpen()) {
        return;
      }

      if (event.key === "Escape" && selectedThreadKeysSize > 0) {
        event.preventDefault();
        clearSelection();
        return;
      }

      if (command === "chat.newLocal") {
        event.preventDefault();
        event.stopPropagation();
        startLocalThread();
        return;
      }

      if (command === "chat.new") {
        event.preventDefault();
        event.stopPropagation();
        startThread();
        return;
      }

      const previewAction = previewActionForShortcut(command);
      if (previewAction) {
        event.preventDefault();
        event.stopPropagation();
        runPreviewAction(previewAction);
      }
    };

    window.addEventListener("keydown", onWindowKeyDown);
    return () => {
      window.removeEventListener("keydown", onWindowKeyDown);
    };
  }, [
    clearSelection,
    keybindings,
    previewOpen,
    runPreviewAction,
    selectedThreadKeysSize,
    startLocalThread,
    startThread,
    terminalOpen,
  ]);

  return null;
}

function ChatRouteLayout(): ReactNode {
  return (
    <>
      <ChatRouteGlobalShortcuts />
      <Outlet />
    </>
  );
}

export const Route = createFileRoute("/_chat")({
  beforeLoad: async ({ context }) => {
    if (
      context.authGateState.status !== "authenticated" &&
      context.authGateState.status !== "hosted-static"
    ) {
      throw redirect({ to: "/pair", replace: true });
    }
  },
  component: ChatRouteLayout,
});
