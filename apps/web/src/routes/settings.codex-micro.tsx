import { createFileRoute } from "@tanstack/react-router";

import { CodexMicroSettingsController } from "../components/settings/CodexMicroSettingsController";

export const Route = createFileRoute("/settings/codex-micro")({
  component: CodexMicroSettingsController,
});
