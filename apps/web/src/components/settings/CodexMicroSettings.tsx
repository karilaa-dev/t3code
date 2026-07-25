import {
  ActivityIcon,
  ArrowDownIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  BatteryChargingIcon,
  BotIcon,
  BrainCircuitIcon,
  BugIcon,
  CheckCircle2Icon,
  ChevronDownIcon,
  CircleAlertIcon,
  CirclePlusIcon,
  DownloadIcon,
  FlaskConicalIcon,
  FolderPlusIcon,
  GitBranchIcon,
  GitCommitHorizontalIcon,
  GitCompareIcon,
  GitForkIcon,
  GitMergeIcon,
  GitPullRequestIcon,
  Grid3X3Icon,
  LightbulbIcon,
  MicIcon,
  NavigationIcon,
  PaintbrushIcon,
  PartyPopperIcon,
  PencilLineIcon,
  PipetteIcon,
  PlayIcon,
  PowerIcon,
  RocketIcon,
  RotateCwIcon,
  SearchIcon,
  SendIcon,
  TerminalIcon,
  TimerIcon,
  Trash2Icon,
  UploadIcon,
  UsbIcon,
  WandSparklesIcon,
  XCircleIcon,
  ZapIcon,
} from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";

import {
  CODEX_MICRO_AGENT_LIGHT_CATALOG,
  CODEX_MICRO_AGENT_LIGHT_PALETTE,
  CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS,
  normalizeCodexMicroAgentLightColor,
  type CodexMicroConfigurableAgentLightState,
} from "../../codex-micro/agentLightCatalog";
import {
  CODEX_MICRO_ACTION_CATALOG,
  CODEX_MICRO_AGENT_KEYS,
  CODEX_MICRO_COMMAND_KEYS,
  CODEX_MICRO_DEFAULT_CONFIGURATION,
  CODEX_MICRO_DIRECTION_CONTROLS,
  CODEX_MICRO_KEYCAP_CATALOG,
  codexMicroCommandKeyHardwareLabel,
  isCodexMicroAgentKeyMode,
  isCodexMicroBottomButtonMode,
  isCodexMicroKnobMode,
  resolveCodexMicroKeycapDefaultAction,
  type CodexMicroActionDefinition,
  type CodexMicroActionId,
  type CodexMicroAgentKeyId,
  type CodexMicroAgentKeyMode,
  type CodexMicroBottomButtonMode,
  type CodexMicroCommandKeyId,
  type CodexMicroConfiguration,
  type CodexMicroControlId,
  type CodexMicroKeycap,
  type CodexMicroKeycapId,
  type CodexMicroKnobMode,
} from "../../codex-micro/configuration";
import { cn } from "../../lib/utils";
import {
  CODEX_MICRO_LED_PRESETS,
  codexMicroAutoDimLabel,
  codexMicroLedEffectLabel,
  codexMicroLedTargetLabel,
  type CodexMicroAutoDimMinutes,
  type CodexMicroConnectionState,
  type CodexMicroDiagnosticEntry,
  type CodexMicroInputMonitoringState,
  type CodexMicroLedEffect,
  type CodexMicroLedTarget,
  type CodexMicroLedPreset,
  type CodexMicroLedState,
  type CodexMicroProtocolState,
  type CodexMicroSettingsProps,
  type CodexMicroZoneState,
} from "./CodexMicroSettingsModel";
import { OpenAI } from "../Icons";
import { HsvHexColorPanel } from "./ProviderAccentColorPicker";
import {
  SettingResetButton,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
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
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";

const EMPTY_PRESSED_CONTROLS: ReadonlyArray<CodexMicroControlId> = [];
const EMPTY_LED_STATES: ReadonlyArray<CodexMicroLedState> = [];
const EMPTY_ZONE_STATE: CodexMicroZoneState = {
  color: "#000000",
  brightness: 0,
  effect: "off",
};
const EMPTY_DIAGNOSTICS: ReadonlyArray<CodexMicroDiagnosticEntry> = [];

interface ControlAssignmentDefinition {
  readonly id: CodexMicroControlId;
  readonly label: string;
}

type ControlActionChangeHandler = (
  controlId: CodexMicroControlId,
  actionId: CodexMicroActionId,
) => void;
type EditableControlGroup = "agent" | "joystick";

const AGENT_CONTROL_ASSIGNMENTS: ReadonlyArray<ControlAssignmentDefinition> =
  CODEX_MICRO_AGENT_KEYS.map((id, index) => ({ id, label: `Agent Key ${index + 1}` }));
const JOYSTICK_CONTROL_ASSIGNMENTS: ReadonlyArray<ControlAssignmentDefinition> = [
  { id: "joystick-up", label: "Up" },
  { id: "joystick-right", label: "Right" },
  { id: "joystick-down", label: "Down" },
  { id: "joystick-left", label: "Left" },
];

const EDITABLE_CONTROL_GROUPS: ReadonlyArray<{
  readonly id: EditableControlGroup;
  readonly title: string;
  readonly description: string;
  readonly controls: ReadonlyArray<ControlAssignmentDefinition>;
}> = [
  {
    id: "agent",
    title: "Custom agent keys",
    description: "Choose what each agent key triggers.",
    controls: AGENT_CONTROL_ASSIGNMENTS,
  },
  {
    id: "joystick",
    title: "Analog stick",
    description: "Choose what each direction triggers",
    controls: JOYSTICK_CONTROL_ASSIGNMENTS,
  },
];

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

function keycapById(id: CodexMicroKeycapId): CodexMicroKeycap | undefined {
  return CODEX_MICRO_KEYCAP_CATALOG.find((keycap) => keycap.id === id);
}

function actionById(id: CodexMicroActionId): CodexMicroActionDefinition {
  return (
    CODEX_MICRO_ACTION_CATALOG.find((action) => action.id === id) ?? CODEX_MICRO_ACTION_CATALOG[0]
  );
}

function agentKeyModeLabel(mode: CodexMicroAgentKeyMode): string {
  switch (mode) {
    case "recent-chats":
      return "Most recent chats";
    case "priority-chats":
      return "Priority chats";
    case "custom-assignments":
      return "Custom assignments";
  }
}

function knobModeLabel(mode: CodexMicroKnobMode): string {
  switch (mode) {
    case "reasoning-only":
      return "Reasoning only";
    case "conversation-scrolling":
      return "Conversation scrolling";
  }
}

function bottomButtonModeLabel(mode: CodexMicroBottomButtonMode): string {
  return mode === "wide-voice" ? "Wide button" : "Separate buttons";
}

function CodexMicroGridIcon({ className }: { readonly className?: string }): ReactNode {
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

function KeycapGlyph({
  id,
  className,
}: {
  readonly id: CodexMicroKeycapId;
  readonly className?: string;
}): ReactNode {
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
      return <BugIcon className={iconClassName} />;
    case "oai":
      return <OpenAI className={iconClassName} />;
    case "terminal":
      return <TerminalIcon className={iconClassName} />;
    case "download":
      return <DownloadIcon className={iconClassName} />;
    case "delete":
      return <Trash2Icon className={iconClassName} />;
    case "new":
      return <CirclePlusIcon className={iconClassName} />;
    case "navigate":
      return <NavigationIcon className={iconClassName} />;
    case "magic":
      return <WandSparklesIcon className={iconClassName} />;
    case "diff":
      return <GitCompareIcon className={iconClassName} />;
    case "play":
      return <PlayIcon className={iconClassName} />;
    case "git":
      return <GitCommitHorizontalIcon className={iconClassName} />;
    case "draft":
      return <PencilLineIcon className={iconClassName} />;
    case "branch":
      return <GitBranchIcon className={iconClassName} />;
    case "merge":
      return <GitMergeIcon className={iconClassName} />;
    case "pull-request":
      return <GitPullRequestIcon className={iconClassName} />;
    case "paint":
      return <PaintbrushIcon className={iconClassName} />;
    case "lab":
      return <FlaskConicalIcon className={iconClassName} />;
    case "sparkles":
      return <PartyPopperIcon className={iconClassName} />;
    case "time":
      return <TimerIcon className={iconClassName} />;
    case "reasoning":
    case "reasoning-decrease":
      return <BrainCircuitIcon className={iconClassName} />;
    case "empty-1":
    case "empty-2":
    case "empty-3":
    case "empty-4":
      return <span aria-hidden="true" className={cn(iconClassName, "rounded-full border")} />;
    case "settings":
      return <Grid3X3Icon className={iconClassName} />;
    case "folder":
      return <FolderPlusIcon className={iconClassName} />;
    case "upload":
      return <UploadIcon className={iconClassName} />;
    case "voice":
      return <MicIcon className={iconClassName} />;
    case "apps":
      return <CodexMicroGridIcon className={iconClassName} />;
    case "yolo":
      return <RocketIcon className={iconClassName} />;
    case "yeet":
      return <SendIcon className={iconClassName} />;
  }
}

interface StatusColorPickerProps {
  readonly state: CodexMicroConfigurableAgentLightState;
  readonly label: string;
  readonly color: string;
  readonly onChange:
    | ((state: CodexMicroConfigurableAgentLightState, color: string) => void)
    | undefined;
}

function StatusColorPicker({ state, label, color, onChange }: StatusColorPickerProps): ReactNode {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const hasPaletteSelection = CODEX_MICRO_AGENT_LIGHT_PALETTE.some(
    (option) => option.color === color,
  );
  const selectedLabel =
    CODEX_MICRO_AGENT_LIGHT_PALETTE.find((option) => option.color === color)?.label ?? "Custom";

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setCustomOpen(false);
      }}
    >
      <PopoverTrigger
        render={
          <button
            type="button"
            aria-label={`Choose ${label} status color`}
            className="inline-flex h-8 min-w-32 items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/50 px-2.5 text-xs outline-none transition hover:bg-muted/35 focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex min-w-0 items-center gap-2">
              <span
                aria-hidden="true"
                className={cn(
                  "size-3.5 shrink-0 rounded-full border border-white/20",
                  !hasPaletteSelection && "ring-1 ring-muted-foreground/50 ring-offset-1",
                )}
                style={{ backgroundColor: color }}
              />
              <span className="truncate">{selectedLabel}</span>
            </span>
            <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
          </button>
        }
      />
      <PopoverPopup
        align="end"
        sideOffset={6}
        className="w-64 overflow-hidden p-0 [--viewport-inline-padding:0px] [&_[data-slot=popover-viewport]]:p-0"
      >
        {customOpen ? (
          <div>
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setCustomOpen(false)}
              >
                Colors
              </button>
              <span className="text-xs font-medium">Custom color</span>
              <button
                type="button"
                className="text-xs font-medium text-info hover:text-info/80"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
            <HsvHexColorPanel value={color} onCommit={(value) => onChange?.(state, value)} />
          </div>
        ) : (
          <div className="p-1.5">
            <button
              type="button"
              className="flex w-full items-center gap-2.5 rounded-md px-2 py-2 text-left text-xs hover:bg-muted/50"
              onClick={() => setCustomOpen(true)}
            >
              <span className="flex size-5 items-center justify-center rounded-full border border-dashed border-muted-foreground/60">
                <PipetteIcon className="size-3" />
              </span>
              <span>Custom color…</span>
              {!hasPaletteSelection ? (
                <CheckCircle2Icon className="ms-auto size-4 text-info" />
              ) : null}
            </button>
            <div className="my-1 border-t border-border/60" />
            {CODEX_MICRO_AGENT_LIGHT_PALETTE.map((option) => (
              <button
                key={option.id}
                type="button"
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs hover:bg-muted/50"
                onClick={() => {
                  onChange?.(state, option.color);
                  setOpen(false);
                }}
              >
                <span
                  aria-hidden="true"
                  className="size-4 rounded-full border border-white/20"
                  style={{ backgroundColor: option.color }}
                />
                <span>{option.label}</span>
                {option.color === color ? (
                  <CheckCircle2Icon className="ms-auto size-4 text-info" />
                ) : null}
              </button>
            ))}
          </div>
        )}
      </PopoverPopup>
    </Popover>
  );
}

interface CodexMicroLedTestColorGridProps {
  readonly value: string;
  readonly customColor: string;
  readonly onChooseCustom: () => void;
  readonly onChoosePaletteColor: (color: string) => void;
}

export function CodexMicroLedTestColorGrid({
  value,
  customColor,
  onChooseCustom,
  onChoosePaletteColor,
}: CodexMicroLedTestColorGridProps): ReactNode {
  const normalizedValue = value.toLowerCase();
  const paletteSelection = CODEX_MICRO_AGENT_LIGHT_PALETTE.find(
    (option) => option.color === normalizedValue,
  );

  return (
    <div className="grid grid-cols-4 gap-2 p-2" aria-label="LED test colors">
      <button
        type="button"
        aria-label="Custom LED test color"
        aria-pressed={!paletteSelection}
        title="Custom color"
        onClick={onChooseCustom}
        className={cn(
          "relative flex size-9 items-center justify-center rounded-full border border-dashed border-muted-foreground/60 outline-none transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring",
          !paletteSelection && "ring-2 ring-info ring-offset-2 ring-offset-popover",
        )}
        style={{ backgroundColor: customColor }}
      >
        <PipetteIcon
          aria-hidden="true"
          className="size-3.5 text-white drop-shadow-[0_1px_2px_rgb(0_0_0/0.7)]"
        />
      </button>
      {CODEX_MICRO_AGENT_LIGHT_PALETTE.map((option) => {
        const selected = option.color === normalizedValue;
        return (
          <button
            key={option.id}
            type="button"
            aria-label={`Use ${option.label} for LED test`}
            aria-pressed={selected}
            title={option.label}
            onClick={() => onChoosePaletteColor(option.color)}
            className={cn(
              "size-9 rounded-full border border-white/15 outline-none transition hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring",
              selected && "ring-2 ring-info ring-offset-2 ring-offset-popover",
            )}
            style={{ backgroundColor: option.color }}
          />
        );
      })}
    </div>
  );
}

function CodexMicroLedTestColorPicker({
  value,
  customColor,
  onChange,
  onCustomColorChange,
  disabled,
}: {
  readonly value: string;
  readonly customColor: string;
  readonly onChange: (color: string) => void;
  readonly onCustomColorChange: (color: string) => void;
  readonly disabled: boolean;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) setCustomOpen(false);
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        render={
          <button
            type="button"
            aria-label="Choose LED test color"
            title="LED test color"
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-input bg-background/50 px-2.5 outline-none transition hover:bg-muted/35 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-64"
          >
            <span
              aria-hidden="true"
              className="size-5 rounded-full border border-white/20 shadow-[0_0_10px_currentColor]"
              style={{ backgroundColor: value, color: value }}
            />
            <ChevronDownIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
          </button>
        }
      />
      <PopoverPopup
        align="start"
        sideOffset={6}
        className="overflow-hidden rounded-lg p-0 [--viewport-inline-padding:0px] [&_[data-slot=popover-viewport]]:p-0"
      >
        {customOpen ? (
          <div>
            <div className="flex items-center justify-between border-b border-border/60 px-3 py-2">
              <button
                type="button"
                className="text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setCustomOpen(false)}
              >
                Colors
              </button>
              <span className="text-xs font-medium">Custom color</span>
              <button
                type="button"
                className="text-xs font-medium text-info hover:text-info/80"
                onClick={() => setOpen(false)}
              >
                Done
              </button>
            </div>
            <HsvHexColorPanel
              value={customColor}
              onCommit={(color) => {
                const normalized = normalizeCodexMicroAgentLightColor(color);
                if (!normalized) return;
                onCustomColorChange(normalized);
                onChange(normalized);
              }}
            />
          </div>
        ) : (
          <CodexMicroLedTestColorGrid
            value={value}
            customColor={customColor}
            onChooseCustom={() => {
              onChange(customColor);
              setCustomOpen(true);
            }}
            onChoosePaletteColor={(color) => {
              onChange(color);
              setOpen(false);
            }}
          />
        )}
      </PopoverPopup>
    </Popover>
  );
}

function BatteryStatus({
  percentage,
  charging,
}: {
  readonly percentage?: number | undefined;
  readonly charging?: boolean | undefined;
}): ReactNode {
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
  readonly ledEffect: CodexMicroLedEffect;
  readonly ledPresets: ReadonlyArray<CodexMicroLedPreset>;
  readonly controlsEnabled: boolean;
  readonly onApplyPreset: ApplyLedPreset | undefined;
  readonly className: string | undefined;
}

function FrostedAgentKey({
  keyId,
  index,
  pressed,
  ledColor,
  ledBrightness,
  ledEffect,
  ledPresets,
  controlsEnabled,
  onApplyPreset,
  className,
}: FrostedAgentKeyProps): ReactNode {
  const lightVisible = ledEffect !== "off" && ledColor !== "#000000" && ledBrightness > 0;
  const lightOpacity = lightVisible ? Math.max(0.18, Math.min(1, ledBrightness / 100)) : 0.18;
  const selectedPresetId =
    ledPresets.find(
      (preset) => preset.color.toLowerCase() === ledColor.toLowerCase() && preset.brightness > 0,
    )?.id ?? (lightVisible ? "" : "off");

  return (
    <Menu>
      <MenuTrigger
        aria-label={`Preview a color on Agent Key ${index + 1}`}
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
          <MenuGroupLabel>Preview on Agent Key {index + 1}</MenuGroupLabel>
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
                    aria-hidden="true"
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
  actionId,
  pressed,
  onEdit,
  className,
}: {
  readonly keyId: CodexMicroCommandKeyId;
  readonly keycapId: CodexMicroKeycapId;
  readonly actionId: CodexMicroActionId;
  readonly pressed: boolean;
  readonly onEdit: (keyId: CodexMicroCommandKeyId) => void;
  readonly className?: string;
}): ReactNode {
  const keycap = keycapById(keycapId);
  const action = actionById(actionId);
  const commandNumber = Number(keyId.replace("command-", ""));
  const keycapDescription = keycap ? `visual keycap ${keycap.label}` : "no visual keycap";
  return (
    <button
      type="button"
      aria-label={`Edit Command Key ${commandNumber}, ${keycapDescription}, action ${action.label}`}
      onClick={() => onEdit(keyId)}
      className={cn(
        "flex aspect-square min-w-0 flex-col items-center justify-center gap-1 rounded-[16px] border border-white/8 bg-[#202127] px-1 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.08),inset_0_-3px_4px_rgba(0,0,0,.55),0_3px_5px_rgba(0,0,0,.38)] outline-none transition-all",
        "hover:-translate-y-0.5 hover:bg-[#272830] focus-visible:ring-2 focus-visible:ring-ring",
        pressed && "translate-y-0.5 scale-[.97] border-info/70 bg-info/20 shadow-inner",
        className,
      )}
    >
      {keycap ? (
        <>
          <KeycapGlyph id={keycap.id} className="size-[18px]" />
          <span className="max-w-full truncate font-mono text-[8px] tracking-wide sm:text-[9px]">
            {keycap.label}
          </span>
        </>
      ) : null}
    </button>
  );
}

interface CodexMicroBoardProps {
  readonly pressedControls: ReadonlySet<CodexMicroControlId>;
  readonly ledStates: ReadonlyArray<CodexMicroLedState>;
  readonly underglowState: CodexMicroZoneState;
  readonly ledPresets: ReadonlyArray<CodexMicroLedPreset>;
  readonly brightness: number;
  readonly ledsAutoDimmed: boolean;
  readonly ledControlsEnabled: boolean;
  readonly configuration: CodexMicroConfiguration;
  readonly onApplyPreset: ApplyLedPreset | undefined;
  readonly onEditCommandKey: (keyId: CodexMicroCommandKeyId) => void;
  readonly onEditAnalogStick: () => void;
  readonly className?: string;
}

function CodexMicroBoard({
  pressedControls,
  ledStates,
  underglowState,
  ledPresets,
  brightness,
  ledsAutoDimmed,
  ledControlsEnabled,
  configuration,
  onApplyPreset,
  onEditCommandKey,
  onEditAnalogStick,
  className,
}: CodexMicroBoardProps): ReactNode {
  const ledByKey = new Map(ledStates.map((state) => [state.keyId, state]));
  const agentPlacements = ["col-start-2", "col-start-3"] as const;
  const underglowBrightness = ledsAutoDimmed ? 0 : (underglowState.brightness * brightness) / 100;
  const underglowVisible =
    underglowState.effect !== "off" &&
    underglowState.color !== "#000000" &&
    underglowBrightness > 0;

  function renderAgentKey(
    keyId: CodexMicroAgentKeyId,
    index: number,
    className?: string,
  ): ReactNode {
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
        ledEffect={state?.effect ?? "off"}
        ledPresets={ledPresets}
        controlsEnabled={ledControlsEnabled}
        onApplyPreset={onApplyPreset}
        className={className}
      />
    );
  }

  return (
    <div className={cn("relative mx-auto w-full max-w-[31rem]", className)}>
      {underglowVisible ? (
        <div
          aria-label={`Underglow preview ${underglowState.color}`}
          className="pointer-events-none absolute -inset-2 rounded-[30px] opacity-75 blur-lg transition"
          style={{
            backgroundColor: underglowState.color,
            opacity: Math.max(0.22, Math.min(0.85, underglowBrightness / 100)),
          }}
        />
      ) : null}
      <div className="relative rounded-[24px] border border-white/10 bg-[#15171d] p-3 shadow-[0_22px_50px_rgba(0,0,0,.28),inset_0_1px_2px_rgba(255,255,255,.08)] sm:p-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[24px] bg-[radial-gradient(circle_at_52%_28%,rgba(174,183,218,.28),transparent_48%)]"
        />
        <div className="relative grid grid-cols-4 gap-2 sm:gap-3">
          <div className="col-start-1 row-start-1 flex items-center justify-center">
            <div
              role="img"
              aria-label={`Knob mode: ${configuration.knobMode}`}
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
            aria-label={`Edit analog stick assignments: up ${actionById(configuration.actionByControl["joystick-up"]).label}, right ${actionById(configuration.actionByControl["joystick-right"]).label}, down ${actionById(configuration.actionByControl["joystick-down"]).label}, left ${actionById(configuration.actionByControl["joystick-left"]).label}`}
            onClick={onEditAnalogStick}
            className={cn(
              "col-start-4 row-start-1 flex aspect-square min-w-0 items-center justify-center rounded-[17px] border border-white/10 bg-[#252832] shadow-[inset_0_-3px_4px_rgba(0,0,0,.52),0_3px_5px_rgba(0,0,0,.4)] outline-none transition hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring",
              CODEX_MICRO_DIRECTION_CONTROLS.some((id) => pressedControls.has(id)) &&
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
              keycapId={configuration.keycapByCommand[keyId]}
              actionId={configuration.actionByControl[keyId]}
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
            keycapId={configuration.keycapByCommand["command-5"]}
            actionId={configuration.actionByControl["command-5"]}
            pressed={pressedControls.has("command-5")}
            onEdit={onEditCommandKey}
            {...(configuration.bottomButtonMode === "wide-voice"
              ? { className: "col-span-2 aspect-auto" }
              : {})}
          />
          {configuration.bottomButtonMode === "split-buttons" ? (
            <CommandKey
              keyId="command-6"
              keycapId={configuration.keycapByCommand["command-6"]}
              actionId={configuration.actionByControl["command-6"]}
              pressed={pressedControls.has("command-6")}
              onEdit={onEditCommandKey}
            />
          ) : null}
          <CommandKey
            keyId="command-7"
            keycapId={configuration.keycapByCommand["command-7"]}
            actionId={configuration.actionByControl["command-7"]}
            pressed={pressedControls.has("command-7")}
            onEdit={onEditCommandKey}
          />
        </div>
      </div>
    </div>
  );
}

const CODEX_MICRO_ACTION_GROUPS = [
  {
    label: "Chat",
    ids: [
      "start-new-thread",
      "start-new-local-thread",
      "previous-thread",
      "next-thread",
      "jump-to-thread-1",
      "jump-to-thread-2",
      "jump-to-thread-3",
      "jump-to-thread-4",
      "jump-to-thread-5",
      "jump-to-thread-6",
    ],
  },
  {
    label: "Composer",
    ids: [
      "focus-composer",
      "toggle-model-picker",
      "toggle-plan-mode",
      "approve-current-action",
      "reject-current-action",
      "composer-previous-option",
      "composer-next-option",
      "composer-select-option",
      "reasoning-decrease",
      "reasoning-increase",
    ],
  },
  {
    label: "Workspace",
    ids: [
      "toggle-terminal",
      "new-terminal",
      "toggle-right-panel",
      "toggle-diff",
      "toggle-preview",
      "refresh-preview",
      "focus-preview-url",
      "preview-zoom-in",
      "preview-zoom-out",
      "reset-preview-zoom",
    ],
  },
  {
    label: "Navigation",
    ids: [
      "open-command-palette",
      "open-settings",
      "toggle-sidebar",
      "navigate-back",
      "navigate-forward",
      "conversation-scroll-up",
      "conversation-scroll-down",
      "conversation-scroll-end",
      "none",
    ],
  },
] as const satisfies ReadonlyArray<{
  readonly label: string;
  readonly ids: readonly CodexMicroActionId[];
}>;

function CodexMicroCommandKeyDialog({
  commandKey,
  keycapId,
  actionId,
  onClose,
  onSave,
}: {
  readonly commandKey: CodexMicroCommandKeyId | undefined;
  readonly keycapId: CodexMicroKeycapId;
  readonly actionId: CodexMicroActionId;
  readonly onClose: () => void;
  readonly onSave: (keycapId: CodexMicroKeycapId, actionId: CodexMicroActionId) => void;
}): ReactNode {
  const [keycapQuery, setKeycapQuery] = useState("");
  const [actionQuery, setActionQuery] = useState("");
  const [actionOpen, setActionOpen] = useState(false);
  const [draftKeycapId, setDraftKeycapId] = useState(keycapId);
  const [draftActionId, setDraftActionId] = useState(actionId);
  const [useKeycapDefault, setUseKeycapDefault] = useState(
    () => actionId === resolveCodexMicroKeycapDefaultAction(keycapId),
  );
  const normalizedQuery = keycapQuery.trim().toLowerCase();
  const visibleKeycaps = CODEX_MICRO_KEYCAP_CATALOG.filter((keycap) =>
    `${keycap.label} ${keycap.description}`.toLowerCase().includes(normalizedQuery),
  );
  const defaultActionId = resolveCodexMicroKeycapDefaultAction(draftKeycapId);
  const resolvedActionId = useKeycapDefault ? defaultActionId : draftActionId;
  const selectedAction = actionById(resolvedActionId);
  const normalizedActionQuery = actionQuery.trim().toLowerCase();
  const hardwareLabel = codexMicroCommandKeyHardwareLabel(commandKey ?? "command-1");
  const legacySelection = draftKeycapId === "none" || draftKeycapId === "voice";

  const selectKeycap = (nextKeycapId: CodexMicroKeycapId): void => {
    setDraftKeycapId(nextKeycapId);
    if (useKeycapDefault) {
      setDraftActionId(resolveCodexMicroKeycapDefaultAction(nextKeycapId));
    }
  };

  return (
    <Dialog
      open={commandKey !== undefined}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-[50rem]">
        <DialogHeader className="pb-3">
          <DialogTitle>Edit keycap</DialogTitle>
          <DialogDescription>Choose what appears on {hardwareLabel}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="max-h-[min(72vh,52rem)] space-y-5 overflow-y-auto pb-3">
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              nativeInput
              autoFocus
              aria-label="Search keycaps"
              value={keycapQuery}
              onChange={(event) => setKeycapQuery(event.currentTarget.value)}
              placeholder="Search keycaps"
              className="h-12 pl-9"
            />
          </div>

          <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            {legacySelection && normalizedQuery.length === 0 ? (
              <div className="col-span-3 flex min-h-24 items-center gap-3 rounded-2xl border border-dashed border-border bg-muted/20 px-4 sm:col-span-6">
                <KeycapGlyph id={draftKeycapId} className="size-5" />
                <div>
                  <p className="text-sm font-medium">
                    Legacy {draftKeycapId === "voice" ? "VOICE" : "empty"} keycap retained
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Choose a reference keycap below to replace it.
                  </p>
                </div>
              </div>
            ) : null}
            {visibleKeycaps.map((keycap) => (
              <button
                key={keycap.id}
                type="button"
                aria-label={`${keycap.label}: ${keycap.description}`}
                aria-pressed={draftKeycapId === keycap.id}
                onClick={() => selectKeycap(keycap.id)}
                className={cn(
                  "flex aspect-[.93] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-[#464852] bg-[#202127] px-1.5 text-white shadow-[inset_0_1px_1px_rgba(255,255,255,.08),inset_0_-3px_4px_rgba(0,0,0,.55),0_3px_5px_rgba(0,0,0,.3)] outline-none transition hover:-translate-y-0.5 hover:bg-[#272a31] focus-visible:ring-2 focus-visible:ring-ring",
                  draftKeycapId === keycap.id &&
                    "border-sky-400 bg-[#315472] ring-2 ring-sky-500/60",
                )}
              >
                <KeycapGlyph id={keycap.id} className="size-[18px]" />
                <span className="max-w-full truncate font-mono text-[11px]">{keycap.label}</span>
              </button>
            ))}
          </div>
          {visibleKeycaps.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              No keycaps match “{keycapQuery}”.
            </p>
          ) : null}

          <div className="sticky bottom-0 z-10 flex items-center justify-between gap-4 rounded-2xl border border-border/70 bg-popover/95 p-4 shadow-[0_-8px_24px_rgba(0,0,0,.12)] backdrop-blur-xl">
            <div className="min-w-0">
              <p className="text-sm font-medium">Assigned shortcut or skill</p>
              <p className="mt-0.5 truncate text-xs text-muted-foreground">
                {useKeycapDefault ? "Keycap default" : "Explicit action"}: {selectedAction.label}
              </p>
            </div>
            <Popover open={actionOpen} onOpenChange={setActionOpen}>
              <PopoverTrigger
                render={
                  <Button variant="outline" className="shrink-0 rounded-xl">
                    Choose
                    <ChevronDownIcon className="size-4" />
                  </Button>
                }
              />
              <PopoverPopup
                align="end"
                side="top"
                sideOffset={8}
                className="w-[min(28rem,calc(100vw-2rem))] overflow-hidden p-0 [--viewport-inline-padding:0px] [&_[data-slot=popover-viewport]]:p-0"
              >
                <div className="sticky top-0 border-b border-border/60 bg-popover p-3">
                  <div className="relative">
                    <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                    <Input
                      nativeInput
                      aria-label="Search shortcuts or actions"
                      value={actionQuery}
                      onChange={(event) => setActionQuery(event.currentTarget.value)}
                      placeholder="Search shortcuts or actions"
                      className="pl-8"
                    />
                  </div>
                </div>
                <div className="max-h-[25rem] overflow-y-auto p-1.5">
                  <button
                    type="button"
                    className="flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-muted/50"
                    onClick={() => {
                      setUseKeycapDefault(true);
                      setDraftActionId(defaultActionId);
                      setActionOpen(false);
                    }}
                  >
                    <span className="min-w-0">
                      <span className="block text-sm">Use keycap default</span>
                      <span className="block text-xs text-muted-foreground">
                        {actionById(defaultActionId).label}
                      </span>
                    </span>
                    {useKeycapDefault ? (
                      <CheckCircle2Icon className="ms-auto mt-0.5 size-4 text-info" />
                    ) : null}
                  </button>
                  <div className="my-1 border-t border-border/60" />
                  {CODEX_MICRO_ACTION_GROUPS.map((group) => {
                    const actions = group.ids
                      .map(actionById)
                      .filter((action) =>
                        `${action.label} ${action.description}`
                          .toLowerCase()
                          .includes(normalizedActionQuery),
                      );
                    if (actions.length === 0) return null;
                    return (
                      <section key={group.label} className="py-1">
                        <p className="px-2.5 py-1 text-[10px] font-medium uppercase tracking-[.08em] text-muted-foreground">
                          {group.label}
                        </p>
                        {actions.map((action) => (
                          <button
                            key={action.id}
                            type="button"
                            className="flex w-full items-start gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-muted/50"
                            onClick={() => {
                              setUseKeycapDefault(false);
                              setDraftActionId(action.id);
                              setActionOpen(false);
                            }}
                          >
                            <span className="min-w-0">
                              <span className="block text-sm">{action.label}</span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {action.description}
                              </span>
                            </span>
                            {!useKeycapDefault && draftActionId === action.id ? (
                              <CheckCircle2Icon className="ms-auto mt-0.5 size-4 shrink-0 text-info" />
                            ) : null}
                          </button>
                        ))}
                      </section>
                    );
                  })}
                </div>
              </PopoverPopup>
            </Popover>
          </div>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => onSave(draftKeycapId, resolvedActionId)}>Save</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function controlAssignmentIcon(controlId: CodexMicroControlId): ReactNode {
  const className = "size-4";
  switch (controlId) {
    case "joystick-up":
      return <ArrowUpIcon className={className} />;
    case "joystick-right":
      return <ArrowRightIcon className={className} />;
    case "joystick-down":
      return <ArrowDownIcon className={className} />;
    case "joystick-left":
      return <ArrowLeftIcon className={className} />;
    case "dial-clockwise":
      return <RotateCwIcon className={className} />;
    case "dial-counterclockwise":
      return <RotateCwIcon className={cn(className, "-scale-x-100")} />;
    default:
      return <CircleAlertIcon className={className} />;
  }
}

function ControlAssignmentDialog({
  open,
  title,
  description,
  controls,
  configuration,
  onSetControlAction,
  onClose,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly controls: ReadonlyArray<ControlAssignmentDefinition>;
  readonly configuration: CodexMicroConfiguration;
  readonly onSetControlAction: ControlActionChangeHandler | undefined;
  readonly onClose: () => void;
}): ReactNode {
  const [selectedControlId, setSelectedControlId] = useState<CodexMicroControlId>(
    controls[0]?.id ?? "joystick-up",
  );
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();
  const visibleActions = CODEX_MICRO_ACTION_CATALOG.filter((action) =>
    `${action.label} ${action.description}`.toLowerCase().includes(normalizedQuery),
  );
  const selectedActionId = configuration.actionByControl[selectedControlId];
  const selectedControl =
    controls.find((control) => control.id === selectedControlId) ?? controls[0];
  const isAnalogStick = controls === JOYSTICK_CONTROL_ASSIGNMENTS;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogPopup className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-6">
          <div
            className={cn(
              "grid gap-5",
              isAnalogStick && "grid-cols-[8rem_minmax(0,1fr)] items-center",
            )}
          >
            {isAnalogStick ? (
              <div className="mx-auto flex size-20 items-center justify-center rounded-xl border border-white/10 bg-[#24262d] shadow-[inset_0_-2px_4px_rgba(0,0,0,.45)]">
                <span className="size-12 rounded-full bg-[#090a0d] shadow-[inset_0_2px_5px_rgba(255,255,255,.03)]" />
              </div>
            ) : null}
            <div className="space-y-1">
              {controls.map((control) => (
                <button
                  key={control.id}
                  type="button"
                  aria-pressed={selectedControlId === control.id}
                  onClick={() => setSelectedControlId(control.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border border-transparent px-3 py-2.5 text-left outline-none transition hover:bg-muted/45 focus-visible:ring-2 focus-visible:ring-ring",
                    selectedControlId === control.id && "border-info bg-muted/60",
                  )}
                >
                  {controlAssignmentIcon(control.id)}
                  <span className="text-sm font-medium">{control.label}</span>
                  <span className="ms-auto max-w-52 truncate text-xs text-muted-foreground">
                    {actionById(configuration.actionByControl[control.id]).label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 border-t border-border/60 pt-5">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium">
                Assign {selectedControl?.label.toLowerCase() ?? "control"}
              </span>
              <span className="truncate text-muted-foreground">
                {actionById(selectedActionId).label}
              </span>
            </div>
            <div className="relative">
              <SearchIcon className="pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                nativeInput
                aria-label={`Search ${title.toLowerCase()} actions`}
                value={query}
                onChange={(event) => setQuery(event.currentTarget.value)}
                placeholder="Search actions and skills"
                className="pl-7"
              />
            </div>
            <p className="pt-1 text-sm font-medium">Actions</p>
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {visibleActions.map((action) => (
                <button
                  key={action.id}
                  type="button"
                  aria-pressed={selectedActionId === action.id}
                  onClick={() => onSetControlAction?.(selectedControlId, action.id)}
                  className={cn(
                    "flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left outline-none transition hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring",
                    selectedActionId === action.id && "bg-muted text-foreground",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{action.label}</span>
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {action.description}
                    </span>
                  </span>
                  {selectedActionId === action.id ? (
                    <CheckCircle2Icon className="ms-auto mt-0.5 size-4 shrink-0 text-success" />
                  ) : null}
                </button>
              ))}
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
}): ReactNode {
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
  connectionTransport = "direct",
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
  ledTarget = "agent-keys",
  ledStates = EMPTY_LED_STATES,
  underglowState = EMPTY_ZONE_STATE,
  ledsAutoDimmed = false,
  ledPresets = CODEX_MICRO_LED_PRESETS,
  diagnostics = EMPTY_DIAGNOSTICS,
  configuration = CODEX_MICRO_DEFAULT_CONFIGURATION,
  setControlAction,
  setCommandAssignment,
  setAgentKeyMode,
  setKnobMode,
  setBottomButtonMode,
  setAgentLightColor,
  resetAgentLightColor,
  resetAgentLightColors,
  resetConfiguration,
  onConnect,
  onChooseAnotherDevice,
  onDisconnect,
  onOpenInputMonitoringSettings,
  onBrightnessChange,
  onAutoDimChange,
  onLedEffectChange,
  onLedTargetChange,
  onApplyPreset,
  onApplyLedTest,
  onApplyBoardPreview,
  onAllOff,
  onClearDiagnostics,
}: CodexMicroSettingsProps): ReactNode {
  const [localBrightness, setLocalBrightness] = useState(100);
  const [localAutoDim, setLocalAutoDim] = useState<CodexMicroAutoDimMinutes>(3);
  const [ledTestColor, setLedTestColor] = useState("#304ffe");
  const [customLedTestColor, setCustomLedTestColor] = useState("#304ffe");
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [editingCommandKey, setEditingCommandKey] = useState<CodexMicroCommandKeyId>();
  const [editingControlGroup, setEditingControlGroup] = useState<EditableControlGroup>();

  const pressedSet = useMemo(
    () => new Set<CodexMicroControlId>(pressedControls),
    [pressedControls],
  );
  const isConnected = connectionState === "connected";
  const ledControlsEnabled = isConnected && protocolState === "ready";
  const displayedBrightness = brightness ?? localBrightness;
  const displayedAutoDim = autoDimMinutes ?? localAutoDim;
  let inferredMonitoringState = inputMonitoringState;
  if (!inferredMonitoringState) {
    if (lastActionAt !== undefined) inferredMonitoringState = "ready";
    else if (connectionState === "error") inferredMonitoringState = "needs-attention";
    else inferredMonitoringState = "not-verified";
  }
  const monitoring = inputMonitoringLabel(inferredMonitoringState);
  const editingCommandKeyId = editingCommandKey ?? "command-1";

  let connectionDescription: string;
  if (isConnected) {
    connectionDescription = [
      device?.productName ?? "Codex Micro",
      device?.protocolVersion,
      protocolLabel(protocolState),
      connectionTransport === "extension" ? "Chrome extension" : "This site",
      keepConnected ? "Auto-reconnect on" : undefined,
    ]
      .filter(Boolean)
      .join(" · ");
  } else if (keepConnected) {
    connectionDescription =
      "Waiting for your previously connected Codex Micro. It will reconnect automatically.";
  } else if (grantedDeviceCount === 1) {
    connectionDescription = "One previously approved Codex Micro is ready to reconnect.";
  } else {
    connectionDescription = "Connect over USB-C or pair Bluetooth in macOS first.";
  }

  return (
    <SettingsPageContainer className="max-w-5xl gap-8">
      <header className="px-3 sm:px-4">
        <h1 className="text-2xl font-semibold tracking-[-0.035em] text-foreground">Codex Micro</h1>
        <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-muted-foreground">
          Connect hardware, assign every control, and manage Codex Micro lighting throughout T3
          Code.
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
          <AlertTitle>Codex Micro needs attention</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection title="Device">
        <SettingsRow
          title="Connection"
          description={connectionDescription}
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
        <SettingsRow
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
        <SettingsRow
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
        <SettingsRow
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
        <SettingsRow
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
                <SelectValue>{codexMicroAutoDimLabel(displayedAutoDim)}</SelectValue>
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
      </SettingsSection>

      <SettingsSection
        title="Codex Micro Layout"
        headerAction={
          <Button
            size="sm"
            variant="ghost"
            onClick={resetConfiguration}
            className="text-muted-foreground"
          >
            Reset layout
          </Button>
        }
      >
        <SettingsRow
          title="Agent keys"
          description="Choose what the six agent keys follow or trigger"
          control={
            <div className="flex items-center gap-2">
              {configuration.agentKeyMode === "custom-assignments" ? (
                <Button size="sm" variant="ghost" onClick={() => setEditingControlGroup("agent")}>
                  Edit
                </Button>
              ) : null}
              <Select
                value={configuration.agentKeyMode}
                onValueChange={(value) => {
                  if (!isCodexMicroAgentKeyMode(value)) return;
                  setAgentKeyMode?.(value);
                  if (value === "custom-assignments") setEditingControlGroup("agent");
                }}
              >
                <SelectTrigger aria-label="Agent keys mode" className="w-full sm:w-52">
                  <SelectValue>{agentKeyModeLabel(configuration.agentKeyMode)}</SelectValue>
                </SelectTrigger>
                <SelectPopup className="w-60">
                  <SelectItem value="recent-chats">
                    <div className="py-0.5">
                      <p>Most recent chats</p>
                      <p className="text-xs text-muted-foreground">
                        First six recently updated chats
                      </p>
                    </div>
                  </SelectItem>
                  <SelectItem value="priority-chats">
                    <div className="py-0.5">
                      <p>Priority chats</p>
                      <p className="text-xs text-muted-foreground">
                        First six chats in the current sidebar order
                      </p>
                    </div>
                  </SelectItem>
                  <SelectItem value="custom-assignments">
                    <div className="py-0.5">
                      <p>Custom assignments</p>
                      <p className="text-xs text-muted-foreground">Choose an action for each key</p>
                    </div>
                  </SelectItem>
                </SelectPopup>
              </Select>
            </div>
          }
        />
        <SettingsRow
          title="Knob"
          description="Choose what turning the knob controls"
          control={
            <Select
              value={configuration.knobMode}
              onValueChange={(value) => {
                if (isCodexMicroKnobMode(value)) setKnobMode?.(value);
              }}
            >
              <SelectTrigger aria-label="Knob mode" className="w-full sm:w-60">
                <SelectValue>{knobModeLabel(configuration.knobMode)}</SelectValue>
              </SelectTrigger>
              <SelectPopup className="w-60">
                <SelectItem value="reasoning-only">
                  <div className="py-0.5">
                    <p>Reasoning only</p>
                    <p className="text-xs text-muted-foreground">
                      Open and adjust reasoning effort
                    </p>
                  </div>
                </SelectItem>
                <SelectItem value="conversation-scrolling">
                  <div className="py-0.5">
                    <p>Conversation scrolling</p>
                    <p className="text-xs text-muted-foreground">
                      Scroll through the active conversation
                    </p>
                  </div>
                </SelectItem>
              </SelectPopup>
            </Select>
          }
        />
        <SettingsRow
          title="Bottom buttons"
          description="Show one wide button or expose both buttons separately"
          control={
            <Select
              value={configuration.bottomButtonMode}
              onValueChange={(value) => {
                if (isCodexMicroBottomButtonMode(value)) setBottomButtonMode?.(value);
              }}
            >
              <SelectTrigger aria-label="Bottom button mode" className="w-full sm:w-56">
                <SelectValue>{bottomButtonModeLabel(configuration.bottomButtonMode)}</SelectValue>
              </SelectTrigger>
              <SelectPopup>
                <SelectItem value="wide-voice">Wide button</SelectItem>
                <SelectItem value="split-buttons">Separate buttons</SelectItem>
              </SelectPopup>
            </Select>
          }
        />
        <div className="grid gap-4 px-3 pt-3 sm:px-4 lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)] lg:items-stretch">
          <Card className="flex h-full flex-col gap-3 p-3 sm:p-4">
            <CodexMicroBoard
              pressedControls={pressedSet}
              ledStates={ledStates}
              underglowState={underglowState}
              ledPresets={ledPresets}
              brightness={displayedBrightness}
              ledsAutoDimmed={ledsAutoDimmed}
              ledControlsEnabled={ledControlsEnabled}
              configuration={configuration}
              onApplyPreset={onApplyPreset}
              onEditCommandKey={setEditingCommandKey}
              onEditAnalogStick={() => setEditingControlGroup("joystick")}
              className="max-w-[22rem] lg:mx-0"
            />
            <p className="text-xs leading-relaxed text-muted-foreground">
              Application actions are paused while configuring Codex Micro. Physical input and
              pressed-state previews remain active.
            </p>
            <div
              role="status"
              aria-live="polite"
              className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5"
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
          </Card>

          <Card className="flex h-full min-w-0 flex-col overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-3 py-3 sm:px-4">
              <div className="min-w-0">
                <h3 className="text-sm font-medium">Status colors</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  Change hue only. State priority, effects, timing, brightness, and wake behavior
                  remain factory-defined.
                </p>
              </div>
              <Button
                size="xs"
                variant="ghost"
                onClick={resetAgentLightColors}
                className="shrink-0 text-muted-foreground"
              >
                Reset colors
              </Button>
            </div>
            <div className="divide-y divide-border/50 border-t border-border/60">
              {CODEX_MICRO_AGENT_LIGHT_CATALOG.filter(
                (definition) => definition.id !== "custom-action",
              ).map((definition) => {
                const color = configuration.colorByAgentLightState[definition.id];
                const isDefault = color === CODEX_MICRO_DEFAULT_AGENT_LIGHT_COLORS[definition.id];
                return (
                  <div
                    key={definition.id}
                    className="grid gap-2 px-3 py-2.5 sm:grid-cols-[minmax(7rem,.65fr)_minmax(0,1.35fr)] sm:items-center sm:px-4"
                  >
                    <div className="min-w-0">
                      <div className="flex min-h-5 items-center gap-1">
                        <h4 className="text-xs font-medium text-foreground">{definition.label}</h4>
                        {isDefault ? null : (
                          <SettingResetButton
                            label={`${definition.label} status color`}
                            onClick={() => resetAgentLightColor?.(definition.id)}
                          />
                        )}
                      </div>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {definition.description}
                      </p>
                    </div>
                    <StatusColorPicker
                      state={definition.id}
                      label={definition.label}
                      color={color}
                      onChange={setAgentLightColor}
                    />
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </SettingsSection>

      <SettingsSection
        title="LED test"
        headerAction={
          <Badge variant={ledControlsEnabled ? "success" : "outline"}>
            {ledControlsEnabled ? "Writes enabled" : "Connect to enable"}
          </Badge>
        }
      >
        <Card className="overflow-hidden p-3 sm:p-4">
          <p className="mb-3 text-xs text-muted-foreground">
            Temporary hardware preview. Operational status lighting returns after leaving Settings.
          </p>
          <div className="grid gap-3 sm:grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)] sm:items-end">
            <div className="space-y-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">Color</span>
              <CodexMicroLedTestColorPicker
                value={ledTestColor}
                customColor={customLedTestColor}
                onChange={setLedTestColor}
                onCustomColorChange={setCustomLedTestColor}
                disabled={!ledControlsEnabled}
              />
            </div>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">Target</span>
              <Select
                disabled={!ledControlsEnabled}
                value={ledTarget}
                onValueChange={(value) => onLedTargetChange?.(value as CodexMicroLedTarget)}
              >
                <SelectTrigger aria-label="LED test target" disabled={!ledControlsEnabled}>
                  <SelectValue>{codexMicroLedTargetLabel(ledTarget)}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="agent-keys">Agent keys</SelectItem>
                  <SelectItem value="underglow">Underglow</SelectItem>
                </SelectPopup>
              </Select>
            </label>
            <label className="min-w-0 space-y-1.5">
              <span className="block text-[11px] font-medium text-muted-foreground">Effect</span>
              <Select
                disabled={!ledControlsEnabled}
                value={ledEffect}
                onValueChange={(value) => onLedEffectChange?.(value as CodexMicroLedEffect)}
              >
                <SelectTrigger aria-label="LED effect" disabled={!ledControlsEnabled}>
                  <SelectValue>{codexMicroLedEffectLabel(ledEffect)}</SelectValue>
                </SelectTrigger>
                <SelectPopup>
                  <SelectItem value="off">
                    <PowerIcon />
                    Off
                  </SelectItem>
                  <SelectItem value="solid">
                    <LightbulbIcon />
                    Solid
                  </SelectItem>
                  <SelectItem value="snake">
                    <ActivityIcon />
                    Snake
                  </SelectItem>
                  <SelectItem value="rainbow">
                    <PartyPopperIcon />
                    Rainbow
                  </SelectItem>
                  <SelectItem value="breath">
                    <ActivityIcon />
                    Breathe
                  </SelectItem>
                  <SelectItem value="gradient">
                    <WandSparklesIcon />
                    Gradient
                  </SelectItem>
                  <SelectItem value="shallow-breath">
                    <ActivityIcon />
                    Shallow breath
                  </SelectItem>
                </SelectPopup>
              </Select>
            </label>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-border/60 pt-4 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
            <Button
              size="sm"
              className="col-span-2 sm:col-span-1"
              disabled={!ledControlsEnabled}
              onClick={() => {
                onApplyLedTest?.({
                  target: ledTarget,
                  color: ledTestColor,
                  effect: ledEffect,
                });
              }}
            >
              {ledTarget === "underglow" ? "Apply to underglow" : "Apply to all Agent keys"}
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={!ledControlsEnabled || ledTarget === "underglow"}
              onClick={() => onApplyBoardPreview?.(ledEffect)}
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
        </Card>
      </SettingsSection>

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

      <CodexMicroCommandKeyDialog
        key={editingCommandKey}
        commandKey={editingCommandKey}
        keycapId={configuration.keycapByCommand[editingCommandKeyId]}
        actionId={configuration.actionByControl[editingCommandKeyId]}
        onClose={() => setEditingCommandKey(undefined)}
        onSave={(keycapId, actionId) => {
          if (editingCommandKey) {
            setCommandAssignment?.(editingCommandKey, keycapId, actionId);
          }
          setEditingCommandKey(undefined);
        }}
      />
      {EDITABLE_CONTROL_GROUPS.map((group) => (
        <ControlAssignmentDialog
          key={group.id}
          open={editingControlGroup === group.id}
          title={group.title}
          description={group.description}
          controls={group.controls}
          configuration={configuration}
          onSetControlAction={setControlAction}
          onClose={() => setEditingControlGroup(undefined)}
        />
      ))}
    </SettingsPageContainer>
  );
}
