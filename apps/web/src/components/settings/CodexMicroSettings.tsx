import {
  ActivityIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BatteryChargingIcon,
  BotIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleAlertIcon,
  CircleDotIcon,
  Code2Icon,
  GitBranchIcon,
  GitCompareIcon,
  GitForkIcon,
  LightbulbIcon,
  MicIcon,
  NavigationIcon,
  PlayIcon,
  PowerIcon,
  RotateCwIcon,
  SearchIcon,
  SettingsIcon,
  SparklesIcon,
  TerminalIcon,
  UsbIcon,
  XCircleIcon,
  ZapIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { cn } from "../../lib/utils";
import {
  CODEX_MICRO_AGENT_KEYS,
  CODEX_MICRO_COMMAND_KEYS,
  CODEX_MICRO_LED_PRESETS,
  type CodexMicroAgentKeyId,
  type CodexMicroAgentSource,
  type CodexMicroAutoDimMinutes,
  type CodexMicroBottomButtonMode,
  type CodexMicroCommandKeyId,
  type CodexMicroConnectionState,
  type CodexMicroControlId,
  type CodexMicroDiagnosticEntry,
  type CodexMicroDialMode,
  type CodexMicroDirection,
  type CodexMicroInputMonitoringState,
  type CodexMicroLedEffect,
  type CodexMicroLedPreset,
  type CodexMicroLedState,
  type CodexMicroProtocolState,
  type CodexMicroSettingsProps,
} from "./CodexMicroSettingsModel";
import { SettingsPageContainer } from "./settingsLayout";
import { Alert, AlertDescription, AlertTitle } from "../ui/alert";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "../ui/collapsible";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import {
  Menu,
  MenuGroup,
  MenuGroupLabel,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuTrigger,
} from "../ui/menu";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

const EMPTY_PRESSED_CONTROLS: ReadonlyArray<CodexMicroControlId> = [];
const EMPTY_LED_STATES: ReadonlyArray<CodexMicroLedState> = [];
const EMPTY_DIAGNOSTICS: ReadonlyArray<CodexMicroDiagnosticEntry> = [];

const DEFAULT_KEYCAPS: Readonly<Record<CodexMicroCommandKeyId, string>> = {
  "command-1": "fast",
  "command-2": "approve",
  "command-3": "reject",
  "command-4": "fork",
  "command-5": "voice",
  "command-6": "apps",
  "command-7": "codex",
};

const KEYCAPS = [
  { id: "fast", label: "FAST", action: "Set fast mode" },
  { id: "approve", label: "APPR", action: "Approve current action" },
  { id: "reject", label: "REJ", action: "Reject current action" },
  { id: "fork", label: "FORK", action: "Fork task" },
  { id: "codex", label: "CODEX", action: "Open Codex actions" },
  { id: "bug", label: "BUG", action: "Report an issue" },
  { id: "terminal", label: "TERM", action: "Toggle terminal" },
  { id: "download", label: "DWN", action: "Download artifact" },
  { id: "new", label: "NEW", action: "Start a new task" },
  { id: "navigate", label: "NAV", action: "Navigate" },
  { id: "magic", label: "MAGIC", action: "Run a suggested action" },
  { id: "diff", label: "DIFF", action: "Open changes" },
  { id: "play", label: "PLAY", action: "Run project" },
  { id: "git", label: "GIT", action: "Commit or push" },
  { id: "branch", label: "BRCH", action: "Switch branch" },
  { id: "merge", label: "MRG", action: "Merge branch" },
  { id: "sparkles", label: "PARTY", action: "Celebrate completion" },
  { id: "reasoning", label: "MIND+", action: "Increase reasoning" },
  { id: "settings", label: "SETUP", action: "Open settings" },
  { id: "voice", label: "VOICE", action: "Start voice input" },
  { id: "apps", label: "APPS", action: "Open apps" },
  { id: "yolo", label: "YOLO", action: "Run without confirmation" },
  { id: "yeet", label: "YEET", action: "Commit and push" },
] as const;

const DEFAULT_DIRECTION_ACTIONS: Readonly<Record<CodexMicroDirection, string>> = {
  up: "Toggle plan mode",
  right: "Forward",
  down: "Toggle sidebar",
  left: "Back",
};

const DIRECTION_OPTIONS = [
  "Toggle plan mode",
  "Forward",
  "Toggle sidebar",
  "Back",
  "Open command palette",
  "Focus composer",
  "Start new task",
  "Run selected skill",
] as const;

function formatActionTime(value: string | number | Date | undefined): string {
  if (value === undefined) return "Waiting for input";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(date);
}

function connectionLabel(state: CodexMicroConnectionState): string {
  switch (state) {
    case "connected":
      return "Connected";
    case "connecting":
      return "Connecting…";
    case "error":
      return "Needs attention";
    case "unsupported":
      return "Unavailable";
    default:
      return "Disconnected";
  }
}

function protocolLabel(state: CodexMicroProtocolState): string {
  switch (state) {
    case "ready":
      return "Protocol ready";
    case "checking":
      return "Checking protocol…";
    case "incompatible":
      return "Protocol mismatch";
    default:
      return "Protocol not checked";
  }
}

function inputMonitoringLabel(state: CodexMicroInputMonitoringState): {
  label: string;
  className: string;
} {
  switch (state) {
    case "ready":
      return { label: "Ready", className: "text-success" };
    case "needs-attention":
      return { label: "Needs attention", className: "text-warning" };
    default:
      return { label: "Not verified", className: "text-muted-foreground" };
  }
}

function keycapById(id: string) {
  return KEYCAPS.find((keycap) => keycap.id === id) ?? KEYCAPS[0];
}

function CodexMicroGridIcon({ className }: { readonly className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      stroke="currentColor"
      strokeWidth="1.7"
    >
      <rect x="3.5" y="2.5" width="17" height="19" rx="4" />
      {[7.5, 12, 16.5].flatMap((x) =>
        [6.5, 10.2, 13.9, 17.6].map((y) => (
          <rect
            key={`${String(x)}-${String(y)}`}
            x={x - 1}
            y={y - 1}
            width="2"
            height="2"
            rx=".45"
            fill="currentColor"
            stroke="none"
          />
        )),
      )}
    </svg>
  );
}

function KeycapGlyph({ id, className }: { readonly id: string; readonly className?: string }) {
  const iconClassName = cn("size-5", className);
  switch (id) {
    case "fast":
      return <ZapIcon className={iconClassName} />;
    case "approve":
      return <CheckCircle2Icon className={iconClassName} />;
    case "reject":
      return <XCircleIcon className={iconClassName} />;
    case "fork":
      return <GitForkIcon className={iconClassName} />;
    case "codex":
      return <BotIcon className={iconClassName} />;
    case "bug":
      return <CircleAlertIcon className={iconClassName} />;
    case "terminal":
      return <TerminalIcon className={iconClassName} />;
    case "navigate":
      return <NavigationIcon className={iconClassName} />;
    case "magic":
    case "sparkles":
      return <SparklesIcon className={iconClassName} />;
    case "diff":
      return <GitCompareIcon className={iconClassName} />;
    case "play":
      return <PlayIcon className={iconClassName} />;
    case "git":
      return <Code2Icon className={iconClassName} />;
    case "branch":
    case "merge":
      return <GitBranchIcon className={iconClassName} />;
    case "settings":
      return <SettingsIcon className={iconClassName} />;
    case "voice":
      return <MicIcon className={iconClassName} />;
    case "apps":
      return <CodexMicroGridIcon className={iconClassName} />;
    default:
      return <CircleDotIcon className={iconClassName} />;
  }
}

function ReferenceRow({
  title,
  description,
  control,
  className,
}: {
  readonly title: string;
  readonly description?: string;
  readonly control: React.ReactNode;
  readonly className?: string;
}) {
  return (
    <div
      className={cn(
        "grid min-h-20 gap-3 border-b border-border/60 px-5 py-4 last:border-b-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:px-7",
        className,
      )}
    >
      <div className="min-w-0">
        <h3 className="text-[15px] font-medium tracking-[-0.01em] text-foreground">{title}</h3>
        {description ? (
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="flex min-w-0 items-center justify-start gap-2 sm:justify-end">{control}</div>
    </div>
  );
}

function BatteryStatus({
  percentage,
  charging,
}: {
  readonly percentage?: number | undefined;
  readonly charging?: boolean | undefined;
}) {
  const safePercentage =
    percentage === undefined ? undefined : Math.max(0, Math.min(100, Math.round(percentage)));
  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <span className="relative block h-4 w-7 rounded-[4px] border-2 border-current p-0.5">
        <span
          className="block h-full rounded-[1px] bg-current transition-[width]"
          style={{ width: safePercentage === undefined ? "0%" : `${safePercentage}%` }}
        />
        <span className="absolute top-1/2 -right-1 h-1.5 w-0.5 -translate-y-1/2 rounded-r bg-current" />
      </span>
      <span className="min-w-10 tabular-nums">
        {safePercentage === undefined ? "—" : `${safePercentage}%`}
      </span>
      {charging ? (
        <BatteryChargingIcon className="size-4 text-success" aria-label="Charging" />
      ) : null}
    </div>
  );
}

type ApplyLedPreset = (preset: CodexMicroLedPreset, keyId: CodexMicroAgentKeyId) => void;

interface FrostedAgentKeyProps {
  readonly keyId: CodexMicroAgentKeyId;
  readonly index: number;
  readonly pressed: boolean;
  readonly ledColor: string;
  readonly ledBrightness: number;
  readonly ledPresets: ReadonlyArray<CodexMicroLedPreset>;
  readonly controlsEnabled: boolean;
  readonly onApplyPreset?: ApplyLedPreset | undefined;
  readonly className?: string | undefined;
}

function FrostedAgentKey({
  keyId,
  index,
  pressed,
  ledColor,
  ledBrightness,
  ledPresets,
  controlsEnabled,
  onApplyPreset,
  className,
}: FrostedAgentKeyProps) {
  const lightVisible = ledColor !== "#000000" && ledBrightness > 0;
  const lightOpacity = lightVisible ? Math.max(0.18, Math.min(1, ledBrightness / 100)) : 0.18;
  const selectedPresetId =
    ledPresets.find(
      (preset) => preset.color.toLowerCase() === ledColor.toLowerCase() && preset.brightness > 0,
    )?.id ?? (lightVisible ? "" : "off");

  return (
    <Menu>
      <MenuTrigger
        aria-label={`Change Agent Key ${index + 1} color`}
        className={cn(
          "group relative flex aspect-square min-w-0 items-center justify-center rounded-[17px] border border-white/50 bg-linear-to-br from-white/90 to-white/58 shadow-[inset_0_1px_1px_rgba(255,255,255,.9),inset_0_-3px_4px_rgba(15,23,42,.22),0_3px_4px_rgba(0,0,0,.32)] outline-none transition-all dark:from-white/72 dark:to-white/46",
          "hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring",
          pressed && "translate-y-0.5 scale-[.97] border-info shadow-inner",
          className,
        )}
      >
        <span
          aria-hidden="true"
          className="size-3 rounded-full transition-shadow sm:size-3.5"
          style={{
            backgroundColor: lightVisible ? ledColor : "#1f2026",
            boxShadow: lightVisible ? `0 0 10px ${ledColor}, 0 0 22px ${ledColor}` : "none",
            opacity: lightOpacity,
          }}
        />
      </MenuTrigger>
      <MenuPopup align="center" className="w-52">
        <MenuGroup>
          <MenuGroupLabel>Agent Key {index + 1} color</MenuGroupLabel>
          <MenuRadioGroup
            value={selectedPresetId}
            onValueChange={(value) => {
              const preset = ledPresets.find((candidate) => candidate.id === value);
              if (preset) onApplyPreset?.(preset, keyId);
            }}
          >
            {ledPresets.map((preset) => (
              <MenuRadioItem
                key={preset.id}
                value={preset.id}
                disabled={!controlsEnabled}
                closeOnClick
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="size-3 shrink-0 rounded-full border border-white/15"
                    style={{ backgroundColor: preset.color }}
                  />
                  <span className="min-w-0">
                    <span className="block truncate">{preset.label}</span>
                    <span className="block truncate text-[10px] text-muted-foreground">
                      {preset.description}
                    </span>
                  </span>
                </span>
              </MenuRadioItem>
            ))}
          </MenuRadioGroup>
        </MenuGroup>
        {!controlsEnabled ? (
          <p className="px-2 pt-1 pb-1.5 text-[10px] text-muted-foreground">
            Connect Codex Micro to change colors.
          </p>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

function CommandKey({
  keyId,
  keycapId,
  pressed,
  onEdit,
  className,
}: {
  readonly keyId: CodexMicroCommandKeyId;
  readonly keycapId: string;
  readonly pressed: boolean;
  readonly onEdit: (keyId: CodexMicroCommandKeyId) => void;
  readonly className?: string;
}) {
  const keycap = keycapById(keycapId);
  return (
    <button
      type="button"
      aria-label={`Edit ${keycap.label} command key`}
      onClick={() => onEdit(keyId)}
      className={cn(
        "flex aspect-square min-w-0 flex-col items-center justify-center gap-1 rounded-[16px] border border-white/8 bg-[#202127] px-1 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.08),inset_0_-3px_4px_rgba(0,0,0,.55),0_3px_5px_rgba(0,0,0,.38)] outline-none transition-all",
        "hover:-translate-y-0.5 hover:bg-[#272830] focus-visible:ring-2 focus-visible:ring-ring",
        pressed && "translate-y-0.5 scale-[.97] border-info/70 bg-info/20 shadow-inner",
        className,
      )}
    >
      <KeycapGlyph id={keycapId} className="size-[18px]" />
      <span className="max-w-full truncate font-mono text-[8px] tracking-wide sm:text-[9px]">
        {keycap.label}
      </span>
    </button>
  );
}

interface CodexMicroBoardProps {
  readonly pressedControls: ReadonlySet<CodexMicroControlId>;
  readonly ledStates: ReadonlyArray<CodexMicroLedState>;
  readonly ledPresets: ReadonlyArray<CodexMicroLedPreset>;
  readonly brightness: number;
  readonly ledsAutoDimmed: boolean;
  readonly ledControlsEnabled: boolean;
  readonly commandKeycaps: Readonly<Record<CodexMicroCommandKeyId, string>>;
  readonly bottomButtonMode: CodexMicroBottomButtonMode;
  readonly onApplyPreset?: ApplyLedPreset | undefined;
  readonly onEditCommandKey: (keyId: CodexMicroCommandKeyId) => void;
  readonly onEditAnalogStick: () => void;
}

function CodexMicroBoard({
  pressedControls,
  ledStates,
  ledPresets,
  brightness,
  ledsAutoDimmed,
  ledControlsEnabled,
  commandKeycaps,
  bottomButtonMode,
  onApplyPreset,
  onEditCommandKey,
  onEditAnalogStick,
}: CodexMicroBoardProps) {
  const ledByKey = new Map(ledStates.map((state) => [state.keyId, state]));
  const agentPlacements = ["col-start-2", "col-start-3"] as const;

  function renderAgentKey(
    keyId: CodexMicroAgentKeyId,
    index: number,
    className?: string,
  ): React.ReactNode {
    const state = ledByKey.get(keyId);
    const ledBrightness = ledsAutoDimmed ? 0 : ((state?.brightness ?? 0) * brightness) / 100;

    return (
      <FrostedAgentKey
        key={keyId}
        keyId={keyId}
        index={index}
        pressed={pressedControls.has(keyId)}
        ledColor={state?.color ?? "#000000"}
        ledBrightness={ledBrightness}
        ledPresets={ledPresets}
        controlsEnabled={ledControlsEnabled}
        onApplyPreset={onApplyPreset}
        className={className}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-[31rem]">
      <div className="relative rounded-[24px] border border-white/10 bg-[#15171d] p-3 shadow-[0_22px_50px_rgba(0,0,0,.28),inset_0_1px_2px_rgba(255,255,255,.08)] sm:p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[24px] bg-[radial-gradient(circle_at_52%_28%,rgba(174,183,218,.28),transparent_48%)]"
        />
        <div className="relative grid grid-cols-4 gap-2 sm:gap-3">
          <div className="col-start-1 row-start-1 flex items-center justify-center">
            <div
              aria-label={[
                pressedControls.has("dial-press") ? "Dial pressed" : "Dial",
                pressedControls.has("dial-clockwise") ? "turned clockwise" : "",
                pressedControls.has("dial-counterclockwise") ? "turned counterclockwise" : "",
              ]
                .filter(Boolean)
                .join(", ")}
              className={cn(
                "relative aspect-square w-[84%] rounded-full border border-white/10 bg-linear-to-br from-[#30333d] from-50% to-[#5c606a] shadow-[inset_0_-3px_5px_rgba(0,0,0,.45),0_5px_8px_rgba(0,0,0,.38)] transition",
                pressedControls.has("dial-press") &&
                  "translate-y-0.5 scale-[.97] ring-2 ring-info/70",
              )}
            >
              <span
                className={cn(
                  "absolute top-[9%] left-1/2 h-[32%] w-0.5 -translate-x-1/2 origin-bottom rounded-full bg-white/24 transition-[transform,background-color,box-shadow] duration-250 ease-out",
                  pressedControls.has("dial-clockwise") &&
                    "rotate-[38deg] bg-info shadow-[0_0_8px_var(--color-info)]",
                  pressedControls.has("dial-counterclockwise") &&
                    "-rotate-[38deg] bg-info shadow-[0_0_8px_var(--color-info)]",
                )}
              />
            </div>
          </div>

          {CODEX_MICRO_AGENT_KEYS.slice(0, 2).map((keyId, index) =>
            renderAgentKey(keyId, index, agentPlacements[index]),
          )}

          <button
            type="button"
            aria-label="Edit analog stick mappings"
            onClick={onEditAnalogStick}
            className={cn(
              "col-start-4 row-start-1 flex aspect-square min-w-0 items-center justify-center rounded-[17px] border border-white/10 bg-[#252832] shadow-[inset_0_-3px_4px_rgba(0,0,0,.52),0_3px_5px_rgba(0,0,0,.4)] outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring",
              [...pressedControls].some((id) => id.startsWith("joystick-")) &&
                "translate-y-0.5 border-info/70 bg-info/15",
            )}
          >
            <span
              className={cn(
                "size-[66%] rounded-full bg-[#090a0c] shadow-[inset_0_1px_4px_rgba(255,255,255,.05),0_2px_5px_rgba(0,0,0,.7)] transition-transform",
                pressedControls.has("joystick-up") && "-translate-y-1",
                pressedControls.has("joystick-right") && "translate-x-1",
                pressedControls.has("joystick-down") && "translate-y-1",
                pressedControls.has("joystick-left") && "-translate-x-1",
              )}
            />
          </button>

          {CODEX_MICRO_AGENT_KEYS.slice(2).map((keyId, offset) =>
            renderAgentKey(keyId, offset + 2),
          )}

          {CODEX_MICRO_COMMAND_KEYS.slice(0, 4).map((keyId) => (
            <CommandKey
              key={keyId}
              keyId={keyId}
              keycapId={commandKeycaps[keyId]}
              pressed={pressedControls.has(keyId)}
              onEdit={onEditCommandKey}
            />
          ))}

          <div className="flex aspect-square items-center justify-center gap-1">
            <div className="grid gap-1">
              <span className="size-1.5 rounded-full bg-[#9fc5ff] shadow-[0_0_7px_#9fc5ff]" />
              <span className="size-1.5 rounded-full bg-[#d2d59b]" />
              <span className="size-1.5 rounded-full bg-[#d2d59b]" />
            </div>
            <span className="size-[48%] rounded-full bg-[#202127] shadow-[inset_0_-2px_4px_rgba(0,0,0,.55)]" />
          </div>
          <CommandKey
            keyId="command-5"
            keycapId={commandKeycaps["command-5"]}
            pressed={pressedControls.has("command-5")}
            onEdit={onEditCommandKey}
            {...(bottomButtonMode === "wide-voice" ? { className: "col-span-2 aspect-auto" } : {})}
          />
          {bottomButtonMode === "split-buttons" ? (
            <CommandKey
              keyId="command-6"
              keycapId={commandKeycaps["command-6"]}
              pressed={pressedControls.has("command-6")}
              onEdit={onEditCommandKey}
            />
          ) : null}
          <CommandKey
            keyId="command-7"
            keycapId={commandKeycaps["command-7"]}
            pressed={pressedControls.has("command-7")}
            onEdit={onEditCommandKey}
          />
        </div>
      </div>
    </div>
  );
}

function KeycapDialog({
  commandKey,
  keycapId,
  onClose,
  onSave,
}: {
  readonly commandKey: CodexMicroCommandKeyId | undefined;
  readonly keycapId: string;
  readonly onClose: () => void;
  readonly onSave: (keycapId: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [draftKeycapId, setDraftKeycapId] = useState(keycapId);
  const visibleKeycaps = KEYCAPS.filter((keycap) =>
    `${keycap.label} ${keycap.action}`.toLowerCase().includes(query.toLowerCase()),
  );
  const selected = keycapById(draftKeycapId);

  return (
    <Dialog
      open={commandKey !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-4xl">
        <DialogHeader className="pb-4">
          <DialogTitle>Edit keycap</DialogTitle>
          <DialogDescription>
            Choose what appears on {commandKey?.replace("command-", "command key ")}. Demo only.
          </DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-5">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              nativeInput
              aria-label="Search keycaps"
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder="Search keycaps"
              className="pl-7"
            />
          </div>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {visibleKeycaps.map((keycap) => (
              <button
                key={keycap.id}
                type="button"
                aria-pressed={draftKeycapId === keycap.id}
                onClick={() => setDraftKeycapId(keycap.id)}
                className={cn(
                  "flex aspect-square min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-border bg-[#202127] px-2 text-white shadow-[inset_0_-3px_4px_rgba(0,0,0,.5),0_3px_6px_rgba(0,0,0,.18)] outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring",
                  draftKeycapId === keycap.id && "border-info bg-info/25 ring-2 ring-info/50",
                )}
              >
                <KeycapGlyph id={keycap.id} />
                <span className="max-w-full truncate font-mono text-[11px]">{keycap.label}</span>
              </button>
            ))}
          </div>
          {visibleKeycaps.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No keycaps match “{query}”.
            </p>
          ) : null}
          <div className="flex flex-col gap-3 rounded-2xl border border-border/70 bg-muted/25 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-sm font-medium">Assigned shortcut</p>
              <p className="mt-1 text-xs text-muted-foreground">{selected.action}</p>
            </div>
            <Badge variant="outline">Preview only</Badge>
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSave(draftKeycapId)}>Save</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function directionIcon(direction: CodexMicroDirection) {
  const className = "size-5";
  switch (direction) {
    case "up":
      return <ArrowUpIcon className={className} />;
    case "right":
      return <ArrowRightIcon className={className} />;
    case "down":
      return <ArrowDownIcon className={className} />;
    case "left":
      return <ArrowLeftIcon className={className} />;
  }
}

function AnalogStickDialog({
  open,
  mappings,
  onMappingsChange,
  onClose,
}: {
  readonly open: boolean;
  readonly mappings: Readonly<Record<CodexMicroDirection, string>>;
  readonly onMappingsChange: (mappings: Record<CodexMicroDirection, string>) => void;
  readonly onClose: () => void;
}) {
  const [direction, setDirection] = useState<CodexMicroDirection>("up");
  const [query, setQuery] = useState("");
  const visibleOptions = DIRECTION_OPTIONS.filter((option) =>
    option.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Analog Stick</DialogTitle>
          <DialogDescription>Choose what each direction previews. Demo only.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="grid gap-6 md:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="flex items-start justify-center pt-2">
            <div className="flex size-32 items-center justify-center rounded-3xl border border-border bg-[#252832] shadow-[inset_0_-4px_5px_rgba(0,0,0,.5),0_7px_14px_rgba(0,0,0,.2)]">
              <span className="size-20 rounded-full bg-[#090a0c] shadow-[inset_0_2px_4px_rgba(255,255,255,.04),0_3px_8px_rgba(0,0,0,.7)]" />
            </div>
          </div>
          <div className="min-w-0 space-y-5">
            <div className="space-y-1">
              {(["up", "right", "down", "left"] as const).map((item) => (
                <button
                  key={item}
                  type="button"
                  aria-pressed={direction === item}
                  onClick={() => setDirection(item)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border border-transparent px-4 py-3 text-left outline-none transition hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-ring",
                    direction === item && "border-info bg-info/8",
                  )}
                >
                  {directionIcon(item)}
                  <span className="capitalize">{item}</span>
                  <span className="ms-auto truncate text-sm text-muted-foreground">
                    {mappings[item]}
                  </span>
                </button>
              ))}
            </div>
            <div className="border-t border-border/60 pt-5">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-sm font-medium capitalize">Assign {direction}</p>
                <Badge variant="outline">Preview only</Badge>
              </div>
              <div className="relative mb-3">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  nativeInput
                  aria-label="Search analog stick actions and skills"
                  value={query}
                  onChange={(event) => setQuery(event.currentTarget.value)}
                  placeholder="Search actions and skills"
                  className="pl-7"
                />
              </div>
              <div className="max-h-52 space-y-1 overflow-y-auto">
                {visibleOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={mappings[direction] === option}
                    onClick={() => onMappingsChange({ ...mappings, [direction]: option })}
                    className={cn(
                      "flex w-full items-center rounded-lg px-3 py-2.5 text-left text-sm outline-none transition hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring",
                      mappings[direction] === option && "bg-muted text-foreground",
                    )}
                  >
                    {option}
                    {mappings[direction] === option ? (
                      <CheckCircle2Icon className="ms-auto size-4 text-success" />
                    ) : null}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button className="w-full" onClick={onClose}>
            Done
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function DiagnosticLog({
  diagnostics,
}: {
  readonly diagnostics: ReadonlyArray<CodexMicroDiagnosticEntry>;
}) {
  if (diagnostics.length === 0) {
    return (
      <div className="flex min-h-28 flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
        <TerminalIcon className="size-5 opacity-50" />
        <p className="text-xs">Protocol messages will appear after connecting.</p>
      </div>
    );
  }
  return (
    <ol className="max-h-72 overflow-y-auto">
      {diagnostics.map((entry) => (
        <li
          key={entry.id}
          className="grid grid-cols-[4.5rem_3.5rem_minmax(0,1fr)] gap-2 border-b border-border/50 px-4 py-2 last:border-b-0"
        >
          <time className="font-mono text-[10px] tabular-nums text-muted-foreground">
            {formatActionTime(entry.timestamp)}
          </time>
          <span
            className={cn(
              "font-mono text-[9px] font-semibold uppercase tracking-wider",
              entry.kind === "input" && "text-info",
              entry.kind === "output" && "text-success",
              entry.kind === "warning" && "text-warning",
              entry.kind === "error" && "text-destructive",
              entry.kind === "info" && "text-muted-foreground",
            )}
          >
            {entry.kind}
          </span>
          <div className="min-w-0 font-mono text-[10px] leading-relaxed">
            <p className="break-words">{entry.message}</p>
            {entry.detail ? (
              <p className="mt-0.5 break-all text-muted-foreground">{entry.detail}</p>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

export function CodexMicroSettings({
  connectionState = "disconnected",
  protocolState = "idle",
  device,
  errorMessage,
  grantedDeviceCount = 0,
  keepConnected = false,
  inputMonitoringState,
  brightness,
  autoDimMinutes,
  pressedControls = EMPTY_PRESSED_CONTROLS,
  lastAction,
  lastActionAt,
  ledEffect = "solid",
  ledStates = EMPTY_LED_STATES,
  ledsAutoDimmed = false,
  ledPresets = CODEX_MICRO_LED_PRESETS,
  diagnostics = EMPTY_DIAGNOSTICS,
  onConnect,
  onChooseAnotherDevice,
  onDisconnect,
  onOpenInputMonitoringSettings,
  onBrightnessChange,
  onAutoDimChange,
  onLedEffectChange,
  onApplyPreset,
  onApplyPresetToAll,
  onApplyBoardPreview,
  onAllOff,
  onClearDiagnostics,
}: CodexMicroSettingsProps) {
  const [localBrightness, setLocalBrightness] = useState(100);
  const [localAutoDim, setLocalAutoDim] = useState<CodexMicroAutoDimMinutes>(3);
  const [agentSource, setAgentSource] = useState<CodexMicroAgentSource>("priority-chats");
  const [dialMode, setDialMode] = useState<CodexMicroDialMode>("composer-navigation");
  const [bottomButtonMode, setBottomButtonMode] =
    useState<CodexMicroBottomButtonMode>("wide-voice");
  const [selectedPresetId, setSelectedPresetId] = useState(
    () => ledPresets.find((preset) => preset.id === "thinking")?.id ?? ledPresets[0]?.id ?? "",
  );
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [commandKeycaps, setCommandKeycaps] =
    useState<Readonly<Record<CodexMicroCommandKeyId, string>>>(DEFAULT_KEYCAPS);
  const [editingCommandKey, setEditingCommandKey] = useState<CodexMicroCommandKeyId>();
  const [analogDialogOpen, setAnalogDialogOpen] = useState(false);
  const [directionMappings, setDirectionMappings] =
    useState<Readonly<Record<CodexMicroDirection, string>>>(DEFAULT_DIRECTION_ACTIONS);

  const pressedSet = useMemo(
    () => new Set<CodexMicroControlId>(pressedControls),
    [pressedControls],
  );
  const selectedPreset =
    ledPresets.find((preset) => preset.id === selectedPresetId) ?? ledPresets[0];
  const isConnected = connectionState === "connected";
  const ledControlsEnabled = isConnected && protocolState === "ready";
  const displayedBrightness = brightness ?? localBrightness;
  const displayedAutoDim = autoDimMinutes ?? localAutoDim;
  const inferredMonitoringState: CodexMicroInputMonitoringState =
    inputMonitoringState ??
    (lastActionAt !== undefined
      ? "ready"
      : connectionState === "error"
        ? "needs-attention"
        : "not-verified");
  const monitoring = inputMonitoringLabel(inferredMonitoringState);

  const resetLayout = () => {
    setAgentSource("priority-chats");
    setDialMode("composer-navigation");
    setBottomButtonMode("wide-voice");
    setCommandKeycaps(DEFAULT_KEYCAPS);
    setDirectionMappings(DEFAULT_DIRECTION_ACTIONS);
  };

  return (
    <SettingsPageContainer className="max-w-5xl gap-10">
      <header className="px-1">
        <h1 className="text-3xl font-medium tracking-[-0.045em] text-foreground">Codex Micro</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Connect, monitor physical controls, and preview Codex Micro lighting directly in Helium.
        </p>
      </header>

      {connectionState === "unsupported" ? (
        <Alert variant="warning">
          <CircleAlertIcon />
          <AlertTitle>WebHID is unavailable</AlertTitle>
          <AlertDescription>
            Open this page in a current Chromium browser using HTTPS or localhost.
          </AlertDescription>
        </Alert>
      ) : null}
      {errorMessage ? (
        <Alert variant="error">
          <CircleAlertIcon />
          <AlertTitle>Codex Micro could not connect</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <Card className="overflow-hidden">
        <ReferenceRow
          title="Connection"
          description={
            isConnected
              ? [
                  device?.productName ?? "Codex Micro",
                  device?.protocolVersion,
                  protocolLabel(protocolState),
                  keepConnected ? "Auto-reconnect on" : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : keepConnected
                ? "Waiting for your previously connected Codex Micro. It will reconnect automatically."
                : grantedDeviceCount === 1
                  ? "One previously approved Codex Micro is ready to reconnect."
                  : "Connect over USB-C or pair Bluetooth in macOS first."
          }
          control={
            <div className="flex flex-wrap items-center justify-end gap-2">
              <span
                className={cn(
                  "me-1 text-sm",
                  isConnected && "text-success",
                  connectionState === "error" && "text-warning",
                  connectionState === "unsupported" && "text-muted-foreground",
                )}
              >
                {connectionLabel(connectionState)}
              </span>
              {isConnected ? (
                <Button size="sm" variant="outline" onClick={onDisconnect}>
                  Disconnect
                </Button>
              ) : (
                <Button
                  size="sm"
                  disabled={connectionState === "unsupported" || connectionState === "connecting"}
                  onClick={onConnect}
                >
                  <UsbIcon />
                  {connectionState === "connecting" ? "Connecting…" : "Connect"}
                </Button>
              )}
              {(grantedDeviceCount > 0 || isConnected || connectionState === "error") &&
              onChooseAnotherDevice ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={connectionState === "connecting"}
                  onClick={onChooseAnotherDevice}
                >
                  Choose another
                </Button>
              ) : null}
            </div>
          }
        />
        <ReferenceRow
          title="Battery"
          description={
            device?.profile || device?.layer !== undefined
              ? [
                  device.profile && `Profile ${device.profile}`,
                  device.layer !== undefined && `Layer ${device.layer}`,
                ]
                  .filter(Boolean)
                  .join(" · ")
              : "Reported by the connected device"
          }
          control={
            <BatteryStatus percentage={device?.batteryPercentage} charging={device?.charging} />
          }
        />
        <ReferenceRow
          title="Input Monitoring"
          description="A webpage cannot read macOS privacy settings directly. This becomes ready after the first device input is observed."
          control={
            <div className="flex items-center gap-2">
              <span className={cn("text-sm", monitoring.className)}>{monitoring.label}</span>
              {inferredMonitoringState === "needs-attention" && onOpenInputMonitoringSettings ? (
                <Button size="sm" variant="outline" onClick={onOpenInputMonitoringSettings}>
                  Open Settings
                </Button>
              ) : null}
            </div>
          }
        />
        <ReferenceRow
          title="Brightness"
          description="Adjusts the brightness of all Codex Micro lighting when the current preview is reapplied."
          control={
            <div className="flex w-full min-w-0 items-center gap-4 sm:w-[19rem]">
              <input
                aria-label="Codex Micro brightness"
                type="range"
                min={0}
                max={100}
                value={displayedBrightness}
                disabled={!ledControlsEnabled}
                onChange={(event) => {
                  const next = Number(event.currentTarget.value);
                  setLocalBrightness(next);
                  onBrightnessChange?.(next);
                }}
                className="h-1.5 min-w-0 flex-1 cursor-pointer appearance-none rounded-full bg-muted accent-foreground disabled:cursor-not-allowed disabled:opacity-50"
              />
              <span className="w-11 text-right text-sm tabular-nums text-muted-foreground">
                {displayedBrightness}%
              </span>
            </div>
          }
        />
        <ReferenceRow
          title="Auto-dim"
          description="Turns lighting off after inactivity and restores the previous preview on the next physical input."
          control={
            <Select
              disabled={!ledControlsEnabled}
              value={String(displayedAutoDim)}
              onValueChange={(value) => {
                const next = Number(value) as CodexMicroAutoDimMinutes;
                setLocalAutoDim(next);
                onAutoDimChange?.(next);
              }}
            >
              <SelectTrigger
                aria-label="Codex Micro auto-dim"
                disabled={!ledControlsEnabled}
                className="w-full sm:w-44"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="0">Off</SelectItem>
                <SelectItem value="1">1 minute</SelectItem>
                <SelectItem value="3">3 minutes</SelectItem>
                <SelectItem value="5">5 minutes</SelectItem>
                <SelectItem value="10">10 minutes</SelectItem>
              </SelectPopup>
            </Select>
          }
        />
      </Card>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4 px-1">
          <div>
            <h2 className="text-xl font-medium tracking-[-0.03em]">Keyboard layout</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Key assignments are an interactive demo and do not execute T3 actions.
            </p>
          </div>
          <Button variant="ghost" onClick={resetLayout} className="text-muted-foreground">
            Reset layout
          </Button>
        </div>
        <Card className="overflow-hidden">
          <ReferenceRow
            title="Agent keys"
            description="Choose which chats the six Agent Keys follow."
            control={
              <Select
                value={agentSource}
                onValueChange={(value) => setAgentSource(value as CodexMicroAgentSource)}
              >
                <SelectTrigger aria-label="Agent key source" className="w-full sm:w-48">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="priority-chats">Priority chats</SelectItem>
                  <SelectItem value="recent-chats">Recent chats</SelectItem>
                </SelectPopup>
              </Select>
            }
          />
          <ReferenceRow
            title="Knob"
            description="Choose what turning the knob controls."
            control={
              <Select
                value={dialMode}
                onValueChange={(value) => setDialMode(value as CodexMicroDialMode)}
              >
                <SelectTrigger aria-label="Knob mode" className="w-full sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="composer-navigation">
                    <div>
                      <p>Composer navigation</p>
                      <p className="text-xs text-muted-foreground">
                        Move through composer controls
                      </p>
                    </div>
                  </SelectItem>
                  <SelectItem value="reasoning-only">
                    <div>
                      <p>Reasoning only</p>
                      <p className="text-xs text-muted-foreground">
                        Open and adjust reasoning effort
                      </p>
                    </div>
                  </SelectItem>
                </SelectPopup>
              </Select>
            }
          />
          <ReferenceRow
            title="Bottom buttons"
            description="Use one wide Voice key or split it into separate Voice and Apps keys."
            control={
              <Select
                value={bottomButtonMode}
                onValueChange={(value) => setBottomButtonMode(value as CodexMicroBottomButtonMode)}
              >
                <SelectTrigger aria-label="Bottom button mode" className="w-full sm:w-56">
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="wide-voice">Wide Voice button</SelectItem>
                  <SelectItem value="split-buttons">Separate buttons</SelectItem>
                </SelectPopup>
              </Select>
            }
          />
          <div className="px-5 py-8 sm:px-8 sm:py-10">
            <CodexMicroBoard
              pressedControls={pressedSet}
              ledStates={ledStates}
              ledPresets={ledPresets}
              brightness={displayedBrightness}
              ledsAutoDimmed={ledsAutoDimmed}
              ledControlsEnabled={ledControlsEnabled}
              commandKeycaps={commandKeycaps}
              bottomButtonMode={bottomButtonMode}
              onApplyPreset={onApplyPreset}
              onEditCommandKey={setEditingCommandKey}
              onEditAnalogStick={() => setAnalogDialogOpen(true)}
            />
            <div
              role="status"
              aria-live="polite"
              className="mx-auto mt-5 grid max-w-[31rem] grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-border/60 bg-muted/20 px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                  Last input
                </p>
                <p className="mt-0.5 truncate font-mono text-xs">
                  {lastAction ?? "No control activity yet"}
                </p>
              </div>
              <time className="font-mono text-[10px] tabular-nums text-muted-foreground">
                {formatActionTime(lastActionAt)}
              </time>
            </div>
          </div>
        </Card>
      </section>

      <section className="space-y-4">
        <div className="flex items-end justify-between gap-4 px-1">
          <div>
            <h2 className="text-xl font-medium tracking-[-0.03em]">LED test</h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Recognizable test colors, not factory calibration.
            </p>
          </div>
          <Badge variant={ledControlsEnabled ? "success" : "outline"}>
            {ledControlsEnabled ? "Writes enabled" : "Connect to enable"}
          </Badge>
        </div>
        <Card className="overflow-hidden p-5 sm:p-6">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ledPresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={preset.id === selectedPreset?.id}
                  onClick={() => setSelectedPresetId(preset.id)}
                  className={cn(
                    "flex min-w-0 items-center gap-3 rounded-xl border border-border/70 p-3 text-left outline-none transition hover:bg-muted/30 focus-visible:ring-2 focus-visible:ring-ring",
                    preset.id === selectedPreset?.id && "border-info bg-info/8 ring-1 ring-info/30",
                  )}
                >
                  <span
                    className="size-7 shrink-0 rounded-full border border-white/15"
                    style={{
                      backgroundColor: preset.color,
                      boxShadow: preset.brightness === 0 ? "none" : `0 0 12px ${preset.color}80`,
                    }}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{preset.label}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {preset.description}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <div className="space-y-4 border-t border-border/60 pt-5 lg:border-t-0 lg:border-l lg:pt-0 lg:pl-5">
              <Select
                disabled={!ledControlsEnabled}
                value={ledEffect}
                onValueChange={(value) => onLedEffectChange?.(value as CodexMicroLedEffect)}
              >
                <SelectTrigger aria-label="LED effect" disabled={!ledControlsEnabled}>
                  <SelectValue />
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="solid">
                    <LightbulbIcon />
                    Solid
                  </SelectItem>
                  <SelectItem value="breath">
                    <ActivityIcon />
                    Breathe
                  </SelectItem>
                </SelectPopup>
              </Select>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  size="sm"
                  className="col-span-2"
                  disabled={!ledControlsEnabled || !selectedPreset}
                  onClick={() => {
                    if (selectedPreset) onApplyPresetToAll?.(selectedPreset);
                  }}
                >
                  Apply to all
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!ledControlsEnabled}
                  onClick={onApplyBoardPreview}
                >
                  <RotateCwIcon />
                  Preview
                </Button>
                <Button
                  size="sm"
                  variant="destructive-outline"
                  disabled={!ledControlsEnabled}
                  onClick={onAllOff}
                >
                  <PowerIcon />
                  All off
                </Button>
              </div>
            </div>
          </div>
        </Card>
      </section>

      <Collapsible open={diagnosticsOpen} onOpenChange={setDiagnosticsOpen}>
        <Card className="overflow-hidden">
          <CollapsibleTrigger className="group flex w-full items-center gap-3 px-5 py-4 text-left sm:px-6">
            <TerminalIcon className="size-4 text-muted-foreground" />
            <div className="min-w-0">
              <p className="text-sm font-medium">Advanced diagnostics</p>
              <p className="truncate text-xs text-muted-foreground">
                Sanitized descriptors, parsed messages, and raw report bytes
              </p>
            </div>
            <Badge variant="outline" className="ms-auto">
              {diagnostics.length}
            </Badge>
            <ChevronDownIcon
              className={cn(
                "size-4 text-muted-foreground transition-transform",
                diagnosticsOpen && "rotate-180",
              )}
            />
          </CollapsibleTrigger>
          <CollapsiblePanel>
            <div className="border-t border-border/60 bg-muted/10">
              <div className="flex items-center justify-between px-4 py-2">
                <span className="text-[10px] uppercase tracking-wide text-muted-foreground">
                  Memory only · stable identifiers redacted
                </span>
                <Button
                  size="xs"
                  variant="ghost"
                  disabled={diagnostics.length === 0}
                  onClick={onClearDiagnostics}
                >
                  Clear
                </Button>
              </div>
              <DiagnosticLog diagnostics={diagnostics} />
            </div>
          </CollapsiblePanel>
        </Card>
      </Collapsible>

      <KeycapDialog
        key={editingCommandKey}
        commandKey={editingCommandKey}
        keycapId={editingCommandKey ? commandKeycaps[editingCommandKey] : "yeet"}
        onClose={() => setEditingCommandKey(undefined)}
        onSave={(keycapId) => {
          if (editingCommandKey) {
            setCommandKeycaps((current) => ({ ...current, [editingCommandKey]: keycapId }));
          }
          setEditingCommandKey(undefined);
        }}
      />
      <AnalogStickDialog
        open={analogDialogOpen}
        mappings={directionMappings}
        onMappingsChange={setDirectionMappings}
        onClose={() => setAnalogDialogOpen(false)}
      />
    </SettingsPageContainer>
  );
}
