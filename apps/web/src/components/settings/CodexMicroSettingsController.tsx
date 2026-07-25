import { useLayoutEffect, type ReactNode } from "react";

import { acquireCodexMicroActionExecutionSuspension } from "../../codex-micro/actionBus";
import { useCodexMicro } from "../../codex-micro/CodexMicroProvider";
import { CodexMicroSettings } from "./CodexMicroSettings";

export function CodexMicroSettingsController(): ReactNode {
  const codexMicro = useCodexMicro();
  const { clearManualLedPreview } = codexMicro;

  useLayoutEffect(() => {
    const resumeActions = acquireCodexMicroActionExecutionSuspension();
    return () => {
      resumeActions();
      clearManualLedPreview();
    };
  }, [clearManualLedPreview]);

  return <CodexMicroSettings {...codexMicro} />;
}
