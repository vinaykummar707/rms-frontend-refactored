"use client";

import React, { useState, useRef, useEffect, useMemo, useCallback } from "react";
import {
  ChevronLeft,
  ChevronUp,
  ChevronDown,
  ArrowLeft,
  ArrowRight,
  ArrowLeftRight,
  Play,
  Pause,
  Layers,
  Columns,
  Plus,
  Minus,
  Minimize2,
  Trash2,
  Copy,
  Maximize2,
  Monitor,
  Search,
  Sparkles,
  Volume2,
  Mic,
  MessageSquare,
  X,
  AlignLeft,
  AlignCenter,
  AlignRight,
  GripVertical,
  Pencil,
  Check,
  ListFilter,
  MapPin,
  Navigation,
  GitBranch,
  Route as RouteIcon,
  SlidersHorizontal,
  Smile,
  Square,
  FileAudio,
  Languages,
  RotateCcw,
  Type,
  Code2,
  Save,
  Flag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import { DisplayEditor } from "@/features/simulation/components/DisplayEditor";
import { IMEInput } from "@/components/common/IMEInput";
import { AutoTextGenerator } from "@/components/common/AutoTextGenerator";
import { MaterialSymbolPicker } from "@/components/common/MaterialSymbolPicker";
import { SearchInput } from "@/components/common/SearchInput";
import { JsonViewerDialog } from "@/components/common/JsonViewerDialog";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { JourneyFlow } from "./components/JourneyFlow";
import { RouteLedBezel } from "./components/RouteLedBezel";
import type { RouteSimulationSnapshot } from "./utils/routeSimulationMedia";
import { InternalStopsTimeline } from "./components/InternalStopsTimeline";
import { setJourneyPathPoint, type JourneyPathEdits } from "@/features/routes/utils/journeyPathEdits";
import { PremadeAudioPickerDialog } from "./components/PremadeAudioPickerDialog";
import { SloganAudioStudioPanel } from "./components/SloganAudioStudioPanel";
import { JourneyMessageHeader } from "./components/JourneyMessageHeader";
import {
  getDoorMessagePosition,
  getJourneyMessageLanguages,
  getJourneyMessageType,
  hasJourneyMessage,
  JOURNEY_MESSAGE_LABELS,
  JOURNEY_MESSAGE_TYPES,
  type JourneyMessageType,
  withDoorMessagePosition,
} from "@/shared/utils/journeyMessages";
import { createInternalSlideFromPremadeAudio } from "./utils/premadeAudioSlide";
import {
  type InternalSubTab,
  matchesInternalSubTab,
  getDefaultInternalSubTab,
  getInternalSubTabCounts,
} from "./utils/internalSubTabs";
import {
  buildOrderedRouteStopOptions,
  orderStopRecordsByRoute,
  type RouteSimStopOption,
} from "./utils/stopOrder";
import { useTabsStore, Tab, type TabType } from "@/features/stores/useTabsStore";
import { useSimulationStore } from "@/features/stores/useSimulationStore";
import { useRouteLanguagesStore } from "@/features/stores/useRouteLanguagesStore";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useDepotStore } from "@/features/stores/useDepotStore";
import { useAuthorization } from "@/core/authorization/useAuthorization";
import { FEATURES } from "@/core/access/registry";
import { Controller, type SubmitHandler, useFormContext } from "react-hook-form";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { IRoute } from "@/shared/types/route";
import { routeCrud } from "@/features/routes/api/routeCrud";
import { useStops } from "@/features/stops/hooks/useStops";
import { stageAudioCrud } from "@/features/stageAudios/api/stageAudioCrud";
import { usePremadeAudios } from "@/features/premadeAudios/hooks/usePremadeAudios";
import {
  getBaseLanguageCode,
  generateRouteStopRecords,
  generateRouteStageAudioRecords,
} from "@/features/routes/utils/routeAnnouncementTransliteration";
import { getStagePreset } from "@/features/stageAudios/services/stageAudioPresets";
import {
  hasValidPasAnnouncementDistances,
  normalizePasAnnouncementDistances,
} from "@/features/routes/utils/pasAnnouncementDistances";
import { fetchPasAnnouncementDistancesConfig } from "@/core/access/accessService";
import type {
  IRouteStopRecord,
  IRouteStopLanguageRecord,
  IRouteStageAudioRecord,
} from "@/shared/types/routeConfigV2";
import type { IStageAudio, StageType } from "@/shared/types/stageAudio";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import { checkActiveDuplicate } from "@/shared/hooks/useCrud";
import { notify } from "@/core/notifications/notificationService";
import { AVAILABLE_LANGUAGES } from "@/config/constants/languages";
import {
  getDefaultSingleSimulation,
  getDefaultTextConfig,
  getDefaultThreeSimulation,
  getDefaultTwoSimulation,
} from "@/config/constants/defaultRouteValues";
import {
  BOARD_KEYS,
  DEFAULT_SIMULATION_HEIGHTS,
  DEFAULT_SIMULATION_WIDTHS,
  FONT_WEIGHTS,
  type DisplayConfigPostRequest,
  type FontWeight,
  type Position,
  type ScrollType,
  type Simulation,
  type SimulationFormat,
  type SimulationType,
  type TextConfig,
} from "@/shared/types/routeConfigV2";
import {
  getRoutePresetZoneText,
  isAutoRouteZoneText,
  migrateSlidesOnSplitRouteToggle,
  parseViaNames,
  ROUTE_SEPARATOR_OPTIONS,
  type RouteFieldValues,
  sanitizeRouteBoards,
  syncSlidesWithRouteFields,
} from "@/shared/utils/simulationUtils";
import {
  useFontFileByLanguage,
  useFontHeightForLanguage,
} from "@/shared/utils/getFontFileByLanguage";
import {
  fillMissingSlideBitmaps,
  fetchBitmapMatrix,
  buildZoneBitmapParams,
} from "@/features/bitmap/services/bitmapService";
import { getBitmapColumns } from "@/shared/utils/measurements";
import { PAS_ROUTE_HALF_MAX } from "@/features/routes/services/routeService";
import { cn } from "cn";

const HEIGHT_OPTIONS = DEFAULT_SIMULATION_HEIGHTS;
const RouteSimulation = React.lazy(() => import("./components/RouteSimulation"));
const WIDTH_OPTIONS = DEFAULT_SIMULATION_WIDTHS;

// Zones rendered at half board height by DisplayEditor
const isHalfHeightZone = (format: SimulationFormat | undefined, key: string) =>
  format !== "single" &&
  (key === "routeNumber1" ||
    key === "routeNumber2" ||
    (format === "three" && (key === "upperHalfText" || key === "lowerHalfText")));

// Clamps zone font heights to a board height, clearing bitmaps that must be regenerated
const fitSimulationToHeight = (s: Simulation, newHeight: number): Simulation => {
  const newTexts: Record<string, any> = { ...(s.texts || {}) };
  Object.keys(newTexts).forEach((k) => {
    const item = newTexts[k];
    if (!item) return;
    const maxFont = isHalfHeightZone(s.format, k) ? Math.floor(newHeight / 2) : newHeight;
    if (!item.fontHeight || item.fontHeight > maxFont) {
      newTexts[k] = { ...item, fontHeight: maxFont, bitmap: "" };
    }
  });
  return { ...s, height: newHeight as Simulation["height"], texts: newTexts as Simulation["texts"] };
};

const FONT_HEIGHT_GRID = [7, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32];

const SORTED_AVAILABLE_LANGUAGES = [...AVAILABLE_LANGUAGES].sort((a, b) =>
  a.label.localeCompare(b.label)
);

const BOARD_ITEMS = [
  { id: Tab.ROUTE_INFO, letter: "RI", label: "ROUTE INFO" },
  { id: Tab.FRONT, letter: "F", label: "FRONT" },
  { id: Tab.REAR, letter: "R", label: "REAR" },
  { id: Tab.SIDE_A, letter: "SA", label: "SIDE A" },
  { id: Tab.SIDE_B, letter: "SB", label: "SIDE B" },
  { id: Tab.INTERNAL, letter: "I", label: "IN BUS" },
] as const;

const INTERNAL_SUB_TABS: ReadonlyArray<{
  id: InternalSubTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "route", label: "Route Info", icon: GitBranch },
  { id: "stops", label: "Stops", icon: MapPin },
  { id: "journey_messages", label: "Welcome / Journey End / Door", icon: Flag },
  { id: "announcements", label: "Slogans", icon: Mic },
  { id: "special_messages", label: "Special Messages", icon: MessageSquare },
];

const CHAIN_STAGE_OPTIONS = [
  { value: "none", label: "None (Rotation)" },
  { value: "current", label: "Current stop" },
  { value: "next", label: "Next stop" },
  { value: "arriving", label: "Arriving stop" },
] as const;

const isBoardSlidesTab = (tab: TabType) => tab !== Tab.ROUTE_INFO;

const getBoardLabel = (board: string) =>
  BOARD_ITEMS.find((b) => b.id === board)?.label ?? board.toUpperCase();

const getFirstTextZone = (split: boolean) => (split ? "routeNumber1" : "routeNumber");

const ActionTooltip: React.FC<{
  content: React.ReactNode;
  children: React.ReactElement;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
}> = ({ content, children, side = "top", align = "center" }) => {
  if (!content) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent side={side} align={align} className="text-[11px] font-medium py-1 px-2.5 z-50">
        {content}
      </TooltipContent>
    </Tooltip>
  );
};

const SettingRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center gap-3">
    <span className="w-24 flex-none text-xs font-medium text-foreground">{label}</span>
    <div className="flex-1 min-w-0">{children}</div>
  </div>
);

const NumberField: React.FC<{
  value: number | "" | undefined;
  min: number;
  max: number;
  step?: number;
  placeholder?: string;
  disabled?: boolean;
  onChange: (value: number | undefined) => void;
}> = ({ value, min, max, step, placeholder, disabled, onChange }) => (
  <Input
    type="number"
    min={min}
    max={max}
    step={step}
    placeholder={placeholder}
    disabled={disabled}
    value={value ?? ""}
    onChange={(e) => {
      const raw = e.target.value;
      onChange(raw === "" ? undefined : Math.min(Math.max(min, Number(raw) || min), max));
    }}
    className="font-mono text-xs tabular-nums"
  />
);

const SCROLL_SPEED_TOGGLES = [
  { value: 6, label: "Slow", tip: "Slow scroll speed" },
  { value: 4, label: "Normal", tip: "Normal scroll speed" },
  { value: 1, label: "Fast", tip: "Fast scroll speed" },
] as const;

// Maps any stored speed onto the nearest of the three UI presets (lower value = faster)
const toSpeedPreset = (speed: number) => (speed <= 2 ? 1 : speed <= 5 ? 4 : 6);

interface TypographyAndScrollSettingsProps {
  fontHeight: number;
  maxAllowedFontHeight: number;
  onFontHeightChange: (val: number) => void;
  fontWeight: FontWeight | "" | undefined;
  onFontWeightChange: (val: FontWeight) => void;
  position: Position | undefined;
  onPositionChange: (val: Position) => void;
  scrollType: ScrollType | undefined;
  onScrollTypeChange: (val: ScrollType) => void;
  scrollSpeed: number;
  onScrollSpeedChange: (val: number) => void;
  vAlign: "Top" | "Center" | "Bottom" | undefined;
  onVAlignChange: (val: "Top" | "Center" | "Bottom") => void;
  autoFit: boolean | undefined;
  onAutoFitChange: (val: boolean) => void;
  threshold: number | undefined;
  onThresholdChange: (val: number | undefined) => void;
  spaceWidth: number | undefined;
  onSpaceWidthChange: (val: number | undefined) => void;
  ariaPrefix?: string;
  extraTypographyContent?: React.ReactNode;
}

const TypographyAndScrollSettings: React.FC<TypographyAndScrollSettingsProps> = ({
  fontHeight,
  maxAllowedFontHeight,
  onFontHeightChange,
  fontWeight,
  onFontWeightChange,
  position,
  onPositionChange,
  scrollType,
  onScrollTypeChange,
  scrollSpeed,
  onScrollSpeedChange,
  vAlign,
  onVAlignChange,
  autoFit,
  onAutoFitChange,
  threshold,
  onThresholdChange,
  spaceWidth,
  onSpaceWidthChange,
  ariaPrefix = "",
  extraTypographyContent,
}) => {
  const sizes = Array.from(new Set([...FONT_HEIGHT_GRID, fontHeight]))
    .filter((size) => size <= maxAllowedFontHeight || size === fontHeight)
    .sort((a, b) => a - b);
  const resolvedScrollType = scrollType || "Right To Left";

  return (
    <div className="flex flex-col gap-3">
      {/* Typography Card */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
        <div className="flex items-center gap-2 border-b border-border/70 pb-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
            <Type className="size-3.5" />
          </span>
          <span className="text-xs font-semibold text-foreground">Typography</span>
        </div>

        <SettingRow label="Text Height">
          <ToggleGroup
            size="sm"
            variant="outline"
            spacing={1}
            className="w-full flex flex-wrap"
            value={[String(fontHeight)]}
            onValueChange={(val) => {
              if (val.length > 0) onFontHeightChange(Number(val[0]));
            }}
          >
            {sizes.map((size) => (
              <ToggleGroupItem
                key={size}
                value={String(size)}
                aria-label={`${ariaPrefix}Font height ${size}`}
                className="flex-1 min-w-[28px] text-xs px-1.5"
              >
                {size}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SettingRow>

        <SettingRow label="Text Weight">
          <ToggleGroup
            size="sm"
            variant="outline"
            spacing={2}
            className="w-full flex"
            value={[fontWeight || "Regular"]}
            onValueChange={(val) => {
              if (val.length > 0) onFontWeightChange(val[0] as FontWeight);
            }}
          >
            {FONT_WEIGHTS.map((w) => (
              <ToggleGroupItem
                key={w}
                value={w}
                aria-label={`${ariaPrefix}Font weight ${w}`}
                className="flex-1 text-xs"
              >
                {w}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SettingRow>

        <SettingRow label="Text Alignment">
          <ToggleGroup
            size="sm"
            variant="outline"
            spacing={2}
            className="w-full flex"
            value={[position || "Center"]}
            onValueChange={(val) => {
              if (val.length > 0) onPositionChange(val[0] as Position);
            }}
          >
            <ActionTooltip content="Align left" side="top">
              <ToggleGroupItem value="Left" aria-label={`${ariaPrefix}Align left`} className="flex-1">
                <AlignLeft className="size-3.5" />
              </ToggleGroupItem>
            </ActionTooltip>
            <ActionTooltip content="Align center" side="top">
              <ToggleGroupItem value="Center" aria-label={`${ariaPrefix}Align center`} className="flex-1">
                <AlignCenter className="size-3.5" />
              </ToggleGroupItem>
            </ActionTooltip>
            <ActionTooltip content="Align right" side="top">
              <ToggleGroupItem value="Right" aria-label={`${ariaPrefix}Align right`} className="flex-1">
                <AlignRight className="size-3.5" />
              </ToggleGroupItem>
            </ActionTooltip>
          </ToggleGroup>
        </SettingRow>
      </div>

      {/* Scroll & Motion Card */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
        <div className="flex items-center gap-2 border-b border-border/70 pb-2">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-info/35 bg-info-subtle text-info-subtle-foreground">
            <ArrowLeftRight className="size-3.5" />
          </span>
          <span className="text-xs font-semibold text-foreground">Scroll &amp; Motion</span>
        </div>

        <SettingRow label="Scroll Direction">
          <ToggleGroup
            size="sm"
            variant="outline"
            spacing={2}
            className="w-full flex"
            value={[resolvedScrollType]}
            onValueChange={(val) => {
              if (val.length > 0) onScrollTypeChange(val[0] as ScrollType);
            }}
          >
            <ActionTooltip content="Scroll right to left" side="top">
              <ToggleGroupItem
                value="Right To Left"
                aria-label={`${ariaPrefix}Scroll right to left`}
                className="flex-1"
              >
                <ArrowLeft className="size-3.5" />
              </ToggleGroupItem>
            </ActionTooltip>
            <ActionTooltip content="Fixed (no scrolling)" side="top">
              <ToggleGroupItem
                value="Fixed"
                aria-label={`${ariaPrefix}Fixed (no scrolling)`}
                className="flex-1"
              >
                <Pause className="size-3.5" />
              </ToggleGroupItem>
            </ActionTooltip>
            <ActionTooltip content="Scroll left to right" side="top">
              <ToggleGroupItem
                value="Left To Right"
                aria-label={`${ariaPrefix}Scroll left to right`}
                className="flex-1"
              >
                <ArrowRight className="size-3.5" />
              </ToggleGroupItem>
            </ActionTooltip>
          </ToggleGroup>
        </SettingRow>

        <SettingRow label="Scroll Speed">
          <ToggleGroup
            size="sm"
            variant="outline"
            spacing={2}
            className="w-full flex"
            value={[String(toSpeedPreset(scrollSpeed))]}
            onValueChange={(val) => {
              if (val.length > 0) onScrollSpeedChange(Number(val[0]));
            }}
            disabled={resolvedScrollType === "Fixed"}
          >
            {SCROLL_SPEED_TOGGLES.map((s) => (
              <ToggleGroupItem
                key={s.value}
                value={String(s.value)}
                aria-label={`${ariaPrefix}Scroll speed ${s.label}`}
                disabled={resolvedScrollType === "Fixed"}
                className="flex-1 text-xs"
              >
                {s.label}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </SettingRow>

        {extraTypographyContent}
      </div>

      {/* Advanced Rendering Card */}
      <Collapsible
        defaultOpen={false}
        className="rounded-xl border border-border/80 bg-surface-sunken/45 px-3.5 py-2.5"
      >
        <CollapsibleTrigger className="flex w-full items-center justify-between text-xs font-semibold text-foreground cursor-pointer select-none py-0.5 [&[data-panel-open]>svg]:rotate-180">
          <span className="flex items-center gap-2">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-border bg-secondary text-secondary-foreground">
              <SlidersHorizontal className="size-3.5" />
            </span>
            <span>Advanced Rendering</span>
          </span>
          <ChevronDown className="size-3.5 text-muted-foreground transition-transform duration-150" />
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-2.5 border-t border-border/70 mt-2.5 pt-2.5">
          <SettingRow label="Vertical Align">
            <ToggleGroup
              size="sm"
              variant="outline"
              spacing={2}
              className="w-full flex"
              value={[vAlign || "Center"]}
              onValueChange={(val) => {
                if (val.length > 0) {
                  onVAlignChange(val[0] as "Center" | "Top" | "Bottom");
                }
              }}
            >
              {["Top", "Center", "Bottom"].map((v) => (
                <ToggleGroupItem
                  key={v}
                  value={v}
                  aria-label={`${ariaPrefix}Vertical align ${v}`}
                  className="flex-1 text-xs"
                >
                  {v}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </SettingRow>

          <SettingRow label="Auto Fit">
            <ToggleGroup
              size="sm"
              variant="outline"
              spacing={2}
              className="w-full flex"
              value={[autoFit ? "on" : "off"]}
              onValueChange={(val) => {
                if (val.length > 0) onAutoFitChange(val[0] === "on");
              }}
            >
              <ToggleGroupItem value="off" aria-label={`${ariaPrefix}Auto fit off`} className="flex-1 text-xs">
                Off
              </ToggleGroupItem>
              <ActionTooltip content="Shrink text to fit the zone width" side="top">
                <ToggleGroupItem value="on" aria-label={`${ariaPrefix}Auto fit on`} className="flex-1 text-xs">
                  On
                </ToggleGroupItem>
              </ActionTooltip>
            </ToggleGroup>
          </SettingRow>

          <SettingRow label="Threshold">
            <NumberField
              min={0}
              max={255}
              placeholder="Auto (0–255)"
              value={threshold}
              onChange={onThresholdChange}
            />
          </SettingRow>

          <SettingRow label="Space Width">
            <NumberField
              min={0}
              max={16}
              placeholder="Auto (px)"
              value={spaceWidth}
              onChange={onSpaceWidthChange}
            />
          </SettingRow>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
};

const SLIDE_BOARDS = BOARD_KEYS;
const ROUTE_SYNC_FIELDS: string[] = [
  "route_number",
  "route_number_1",
  "route_number_2",
  "source",
  "destination",
  "via",
  "separation",
];

let hasStageAudiosColumnCache: boolean | null = null;
async function checkHasStageAudiosColumn(): Promise<boolean> {
  if (hasStageAudiosColumnCache !== null) return hasStageAudiosColumnCache;
  try {
    const { error } = await supabase.from("routes").select("stage_audios").limit(1);
    hasStageAudiosColumnCache = !error;
  } catch {
    hasStageAudiosColumnCache = false;
  }
  return hasStageAudiosColumnCache;
}

let hasAnnouncementDistancesColumnCache: boolean | null = null;
async function checkHasAnnouncementDistancesColumn(): Promise<boolean> {
  if (hasAnnouncementDistancesColumnCache !== null) return hasAnnouncementDistancesColumnCache;
  try {
    const { error } = await supabase.from("routes").select("announcement_distances").limit(1);
    hasAnnouncementDistancesColumnCache = !error;
  } catch {
    hasAnnouncementDistancesColumnCache = false;
  }
  return hasAnnouncementDistancesColumnCache;
}

let hasSideBColumnCache: boolean | null = null;
async function checkHasSideBColumn(): Promise<boolean> {
  if (hasSideBColumnCache !== null) return hasSideBColumnCache;
  try {
    const { error } = await supabase.from("routes").select("side_b").limit(1);
    hasSideBColumnCache = !error;
  } catch {
    hasSideBColumnCache = false;
  }
  return hasSideBColumnCache;
}

// Split-route number zones are half height, so icons render too small there and are not offered
const isSplitRouteNumberZone = (key: string) => key === "routeNumber1" || key === "routeNumber2";

interface ViaStopItem {
  id: string;
  name: string;
  name_kn?: string;
  isCustom?: boolean;
}

interface RouteCreationLayoutProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
  mode?: "create" | "edit";
}

export const RouteCreationLayout = React.forwardRef<HTMLDivElement, RouteCreationLayoutProps>(
  function RouteCreationLayout({ className, mode = "create", ...otherProps }, ref) {
    const navigate = useNavigate();
    const { depotId, routeId } = useParams<{ areaId?: string; depotId?: string; routeId?: string }>();
    const { selectedOrganization } = useOrganizationStore();
    const selectedDepot = useDepotStore((state) => state.selectedDepot);
    const {
      user,
      accessProfile,
      isSuperAdmin: checkSuperAdmin,
      canAccessModule,
      hasFeature,
    } = useAuthorization();
    const isMasterUser = checkSuperAdmin;

    const canUsePAS = useMemo(
      () => checkSuperAdmin || canAccessModule("PAS"),
      [checkSuperAdmin, canAccessModule]
    );
    const canUseTTS = useMemo(
      () => checkSuperAdmin || (canUsePAS && hasFeature(FEATURES.TTS_STUDIO)),
      [checkSuperAdmin, canUsePAS, hasFeature]
    );
    const canUseStopSimulator = useMemo(
      () => checkSuperAdmin || (canUsePAS && hasFeature(FEATURES.STOP_SIMULATOR)),
      [checkSuperAdmin, canUsePAS, hasFeature]
    );
    const canUsePremadeAudios = useMemo(
      () => checkSuperAdmin || (canUsePAS && hasFeature(FEATURES.PREMADE_AUDIOS)),
      [checkSuperAdmin, canUsePAS, hasFeature]
    );
    const canUsePasDistances = useMemo(
      () => checkSuperAdmin || (canUsePAS && hasFeature(FEATURES.PAS_ANNOUNCEMENT_DISTANCES)),
      [checkSuperAdmin, canUsePAS, hasFeature]
    );
    const visibleInternalSubTabs = useMemo(
      () =>
        INTERNAL_SUB_TABS.filter((sub) => {
          if (sub.id === "stops") return canUseStopSimulator;
          if (sub.id === "journey_messages") return canUsePAS;
          return true;
        }),
      [canUsePAS, canUseStopSimulator]
    );

    const canSelectStops = useMemo(() => {
      return checkSuperAdmin || canAccessModule("PAS");
    }, [checkSuperAdmin, canAccessModule]);

    // Global Stores
    const { selectedTab, setSelectedTab } = useTabsStore();
    const { selectedSimulationIndex, setSelectedSimulationIndex } = useSimulationStore();

    // React Hook Form
    const methods = useFormContext<DisplayConfigPostRequest & IRoute>();
    const {
      register,
      watch,
      setValue,
      getValues,
      handleSubmit,
      formState,
      setError,
      clearErrors,
      control,
    } = methods;

    // Populate announcement_distances on editor open for new routes or legacy routes missing it
    useEffect(() => {
      if (!canUsePasDistances) return;
      const current = getValues("announcement_distances" as any);
      if (mode === "edit" && hasValidPasAnnouncementDistances(current)) return;

      let cancelled = false;
      fetchPasAnnouncementDistancesConfig()
        .then(({ config }) => {
          if (cancelled) return;
          setValue("announcement_distances" as any, normalizePasAnnouncementDistances(config), {
            shouldDirty: false,
          });
        })
        .catch(() => {
          if (cancelled) return;
          const fallbackProfileConfig = accessProfile?.feature_configs?.pas_announcement_distances;
          setValue(
            "announcement_distances" as any,
            normalizePasAnnouncementDistances(fallbackProfileConfig),
            { shouldDirty: false }
          );
        });

      return () => {
        cancelled = true;
      };
    }, [accessProfile?.feature_configs?.pas_announcement_distances, canUsePasDistances, getValues, mode, setValue]);

    const effectiveDepotId = useMemo(() => {
      return depotId || (watch("depot_id") as string) || selectedDepot?.id || "";
    }, [depotId, watch, selectedDepot?.id]);

    const effectiveOrganizationId = useMemo(() => {
      return (
        selectedOrganization?.id ||
        (watch("organization_id" as any) as string) ||
        selectedDepot?.organization_id ||
        user?.organization_id ||
        user?.organization?.id ||
        null
      );
    }, [
      selectedOrganization?.id,
      watch,
      selectedDepot?.organization_id,
      user?.organization_id,
      user?.organization?.id,
    ]);

    const { useCreate, useUpdate } = routeCrud;
    const { mutate: createRoute, isPending: isCreatingRoute } = useCreate();
    const { mutate: updateRoute, isPending: isUpdatingRoute } = useUpdate();

    // Synchronous Tab Switch Handler to prevent blank frame renders and page blinking
    const handleTabChange = useCallback(
      (newTab: TabType) => {
        if (newTab === selectedTab) return;
        if (newTab === Tab.ROUTE_INFO) {
          setSelectedSimulationIndex(-1);
          setSelectedTab(newTab);
          return;
        }
        const newTabSims: Simulation[] = getValues(newTab as any) || [];
        if (newTab === Tab.INTERNAL) {
          const initialSub = getDefaultInternalSubTab(newTabSims);
          setInternalSubTab(initialSub);
          const firstMatchIdx = newTabSims.findIndex((s) => matchesInternalSubTab(s, initialSub));
          setSelectedSimulationIndex(firstMatchIdx);
          setSelectedTab(newTab);
          return;
        }
        const nextIndex = newTabSims.length > 0 ? 0 : -1;
        setSelectedSimulationIndex(nextIndex);
        setSelectedTab(newTab);
      },
      [selectedTab, getValues, setSelectedSimulationIndex, setSelectedTab]
    );

    // Local UI State
    const [isJourneyExpanded, setIsJourneyExpanded] = useState(false);
    const [journeyPathEdits, setJourneyPathEdits] = useState<JourneyPathEdits>({});
    const [simulationSnapshot, setSimulationSnapshot] = useState<RouteSimulationSnapshot | null>(null);
    const exitSimulation = useCallback(() => setSimulationSnapshot(null), []);
    const [hasBeenSaved, setHasBeenSaved] = useState(false);
    const submitLockRef = useRef(false);
    const [isPreparingSubmit, setIsPreparingSubmit] = useState(false);
    const releaseSubmitLock = useCallback(() => {
      submitLockRef.current = false;
      setIsPreparingSubmit(false);
    }, []);

    const [showConfirmDialog, setShowConfirmDialog] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const ledColor = "#ffbf00" as const;
    const [manualZoom, setManualZoom] = useState<number | null>(null);
    const [fitZoom, setFitZoom] = useState<number>(80);
    const zoom = manualZoom ?? fitZoom;
    const [ledStageEl, setLedStageEl] = useState<HTMLDivElement | null>(null);
    const [ledMatrixEl, setLedMatrixEl] = useState<HTMLDivElement | null>(null);
    const [ledMatrixSize, setLedMatrixSize] = useState<{ width: number; height: number } | null>(null);
    const [isCycling, setIsCycling] = useState<boolean>(false);
    const [showAutoText, setShowAutoText] = useState(false);
    const [isIconPickerOpen, setIsIconPickerOpen] = useState(false);
    const [isJsonOpen, setIsJsonOpen] = useState(false);

    useEffect(() => {
      if (!ledStageEl || !ledMatrixEl || typeof ResizeObserver === "undefined") return;
      const BEZEL_CHROME_PX = 42;
      const measure = () => {
        const width = ledMatrixEl.offsetWidth;
        const height = ledMatrixEl.offsetHeight;
        setLedMatrixSize((prev) =>
          prev && prev.width === width && prev.height === height ? prev : { width, height }
        );
        const available = ledStageEl.clientWidth - BEZEL_CHROME_PX;
        if (width > 0 && available > 0) {
          setFitZoom(Math.min(100, Math.max(40, Math.floor((available / width) * 100))));
        }
      };
      measure();
      const observer = new ResizeObserver(measure);
      observer.observe(ledStageEl);
      observer.observe(ledMatrixEl);
      return () => observer.disconnect();
    }, [ledStageEl, ledMatrixEl]);

    // IN BUS Sub-Tabs & Stop Announcement Simulator State
    const [internalSubTab, setInternalSubTab] = useState<InternalSubTab>("route");
    const isInternalStopsMode =
      selectedTab === Tab.INTERNAL &&
      internalSubTab === "stops" &&
      canUseStopSimulator;
    const isJourneyMessagesMode =
      selectedTab === Tab.INTERNAL && internalSubTab === "journey_messages";
    const [simStopId, setSimStopId] = useState<string>("");
    const [simStage, setSimStage] = useState<"none" | "current" | "next" | "arriving">("none");
    const [simLanguage, setSimLanguage] = useState<string>("");
    const {
      selectedLanguages: desiredLanguages,
      addLanguage: addDesiredLanguage,
      removeLanguage: removeDesiredLanguage,
      setLanguages: setDesiredLanguages,
      clear: clearDesiredLanguages,
    } = useRouteLanguagesStore();
    const [simAnnouncementSlide, setSimAnnouncementSlide] = useState<Simulation | null>(null);
    const [stopsBoardHeight, setStopsBoardHeight] = useState<(typeof HEIGHT_OPTIONS)[number]>(16);
    const [stopsBoardWidth, setStopsBoardWidth] = useState<(typeof WIDTH_OPTIONS)[number]>(160);
    const [stopsFontHeight, setStopsFontHeight] = useState<number>(16);
    const [stopsFontWeight, setStopsFontWeight] = useState<FontWeight>("Bold");
    const [stopsPosition, setStopsPosition] = useState<Position>("Center");
    const [stopsScrollType, setStopsScrollType] = useState<ScrollType>("Right To Left");
    const [stopsScrollSpeed, setStopsScrollSpeed] = useState<number>(4);
    const [stopsVAlign, setStopsVAlign] = useState<"Top" | "Center" | "Bottom">("Center");
    const [stopsAutoFit, setStopsAutoFit] = useState<boolean>(false);
    const [stopsThreshold, setStopsThreshold] = useState<number | undefined>(undefined);
    const [stopsSpaceWidth, setStopsSpaceWidth] = useState<number | undefined>(undefined);
    const [stopsCustomTexts, setStopsCustomTexts] = useState<Record<string, string>>({});
    const [showStopsAutoText, setShowStopsAutoText] = useState(false);
    const [playbackPhase, setPlaybackPhase] = useState<"idle" | "playing_stage" | "playing_stop">("idle");
    const [playingStopAnnouncementKey, setPlayingStopAnnouncementKey] = useState<string | null>(null);
    const [playingSlideAudioUrl, setPlayingSlideAudioUrl] = useState<string | null>(null);
    const [isPremadePickerOpen, setIsPremadePickerOpen] = useState(false);
    const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

    // Keep active simulator language aligned with globally selected route languages
    useEffect(() => {
      if (desiredLanguages.length > 0) {
        if (
          !simLanguage ||
          !desiredLanguages.some((d) => d.toLowerCase() === simLanguage.toLowerCase())
        ) {
          setSimLanguage(desiredLanguages[0]);
        }
      } else {
        if (simLanguage) {
          setSimLanguage("");
          setSimAnnouncementSlide(null);
        }
      }
    }, [desiredLanguages, simLanguage]);

    const selectedLanguageItems = useMemo(() => {
      const avail = new Set(desiredLanguages.map((d) => d.toLowerCase()));
      return AVAILABLE_LANGUAGES.filter((l) => avail.has(l.code.toLowerCase())).map((l) => ({
        value: l.code,
        label: l.label,
      }));
    }, [desiredLanguages]);

    // Watch Form Values
    const isSplitRoute = watch("is_split_route");
    const routeNumber = watch("route_number");
    const routeNumber1 = watch("route_number_1");
    const routeNumber2 = watch("route_number_2");
    const source = watch("source");
    const destination = watch("destination");
    const separation = watch("separation");
    const isReturn = watch("return");
    const rawViaFormVal = watch("via");
    const watchedFrontSlides = watch(Tab.FRONT as any);
    const watchedRearSlides = watch(Tab.REAR as any);
    const watchedSideASlides = watch(Tab.SIDE_A as any);
    const watchedSideBSlides = watch(Tab.SIDE_B as any);
    const watchedInternalSlides = watch(Tab.INTERNAL as any);
    const [languageSearch, setLanguageSearch] = useState("");

    const boardSlideCounts = useMemo<Record<TabType, number>>(
      () => ({
        [Tab.ROUTE_INFO]: desiredLanguages.length,
        [Tab.FRONT]: Array.isArray(watchedFrontSlides) ? watchedFrontSlides.length : 0,
        [Tab.REAR]: Array.isArray(watchedRearSlides) ? watchedRearSlides.length : 0,
        [Tab.SIDE_A]: Array.isArray(watchedSideASlides) ? watchedSideASlides.length : 0,
        [Tab.SIDE_B]: Array.isArray(watchedSideBSlides) ? watchedSideBSlides.length : 0,
        [Tab.INTERNAL]: Array.isArray(watchedInternalSlides) ? watchedInternalSlides.length : 0,
      }),
      [
        desiredLanguages.length,
        watchedFrontSlides,
        watchedRearSlides,
        watchedSideASlides,
        watchedSideBSlides,
        watchedInternalSlides,
      ]
    );

    const filteredAvailableLanguages = useMemo(() => {
      const q = languageSearch.trim().toLowerCase();
      if (!q) return SORTED_AVAILABLE_LANGUAGES;
      return SORTED_AVAILABLE_LANGUAGES.filter(
        (lang) =>
          lang.label.toLowerCase().includes(q) || lang.code.toLowerCase().includes(q)
      );
    }, [languageSearch]);

    const displayRouteNumberLabel = useMemo(() => {
      if (isSplitRoute) {
        const left = (routeNumber1 || "").trim();
        const right = (routeNumber2 || "").trim();
        if (left || right) return `${left}${separation || "-"}${right}`;
        return "";
      }
      return (routeNumber || "").trim();
    }, [isSplitRoute, routeNumber, routeNumber1, routeNumber2, separation]);
    const autoTextRoute = useMemo(
      () => ({ is_split_route: isSplitRoute, routeNumber, routeNumber1, routeNumber2, source, destination, separation, via: rawViaFormVal }),
      [isSplitRoute, routeNumber, routeNumber1, routeNumber2, source, destination, separation, rawViaFormVal],
    );

    // Input modes for Source, Destination, and Via ("select" dropdown or "manual" typing)
    const [sourceInputMode, setSourceInputMode] = useState<"select" | "manual">("select");
    const [destInputMode, setDestInputMode] = useState<"select" | "manual">("select");
    const [viaInputMode, setViaInputMode] = useState<"select" | "manual">("select");

    // Via stops manager state
    const [viaStops, setViaStops] = useState<ViaStopItem[]>([]);
    const [selectedViaPickerId, setSelectedViaPickerId] = useState<string>("");
    const [customViaInput, setCustomViaInput] = useState<string>("");
    const [draggedViaIdx, setDraggedViaIdx] = useState<number | null>(null);
    const [dragOverViaIdx, setDragOverViaIdx] = useState<number | null>(null);
    const [editingViaIdx, setEditingViaIdx] = useState<number | null>(null);
    const [editingViaName, setEditingViaName] = useState<string>("");
    const hasInitializedVia = useRef(false);

    const separatorItems = useMemo(() => {
      const opts = Array.from(
        new Set([
          ...ROUTE_SEPARATOR_OPTIONS,
          ...(separation && !(ROUTE_SEPARATOR_OPTIONS as readonly string[]).includes(separation)
            ? [separation]
            : []),
        ])
      );
      return opts.map((opt) => ({
        value: opt,
        label: opt === " " ? "Space ( )" : opt,
      }));
    }, [separation]);

    // Auto-sync existing slides with Route Setup edits
    useEffect(() => {
      const pickRouteFields = (values: object | undefined): RouteFieldValues => {
        const fields = (values || {}) as Record<string, unknown>;
        const read = (key: string) => (typeof fields[key] === "string" ? (fields[key] as string) : "");
        return {
          routeNumber: read("route_number"),
          routeNumber1: read("route_number_1"),
          routeNumber2: read("route_number_2"),
          source: read("source"),
          destination: read("destination"),
          via: read("via"),
          separation: read("separation"),
        };
      };
      let prevFields = pickRouteFields(getValues());
      const subscription = watch((values, { name }) => {
        const nextFields = pickRouteFields(values);
        const prev = prevFields;
        prevFields = nextFields;
        if (!name || !ROUTE_SYNC_FIELDS.includes(name)) return;
        SLIDE_BOARDS.forEach((board) => {
          const { slides, changed } = syncSlidesWithRouteFields(
            getValues(board) || [],
            prev,
            nextFields
          );
          if (changed) {
            setValue(board, slides as any, { shouldDirty: true });
          }
        });
      });
      return () => subscription.unsubscribe();
    }, [watch, getValues, setValue]);

    // Active board simulations with safe index boundary
    const activeBoardVal = isBoardSlidesTab(selectedTab) ? watch(selectedTab as any) : undefined;
    const simulations: Simulation[] = useMemo(() => {
      if (selectedTab === Tab.ROUTE_INFO) return [];
      if (isInternalStopsMode) {
        return simAnnouncementSlide ? [simAnnouncementSlide] : [];
      }
      return Array.isArray(activeBoardVal) ? activeBoardVal : [];
    }, [selectedTab, isInternalStopsMode, simAnnouncementSlide, activeBoardVal]);

    const internalSubTabCounts = useMemo(
      () =>
        selectedTab === Tab.INTERNAL
          ? getInternalSubTabCounts(Array.isArray(activeBoardVal) ? activeBoardVal : [])
          : { route: 0, journey_messages: 0, announcements: 0, special_messages: 0 },
      [selectedTab, activeBoardVal]
    );

    const visibleSimulations = useMemo(() => {
      if (selectedTab === Tab.ROUTE_INFO || isInternalStopsMode) {
        return [] as Array<{ sim: Simulation; index: number }>;
      }
      const mapped = simulations.map((sim, index) => ({ sim, index }));
      if (isJourneyMessagesMode) {
        return JOURNEY_MESSAGE_TYPES.flatMap((type) =>
          mapped.filter(({ sim }) => getJourneyMessageType(sim) === type)
        );
      }
      if (selectedTab === Tab.INTERNAL) {
        return mapped.filter(({ sim }) => matchesInternalSubTab(sim, internalSubTab));
      }
      return mapped;
    }, [selectedTab, isInternalStopsMode, isJourneyMessagesMode, simulations, internalSubTab]);

    const safeSimulationIndex = useMemo(() => {
      if (isInternalStopsMode) {
        return simulations.length > 0 ? 0 : -1;
      }
      if (visibleSimulations.length === 0) return -1;
      if (visibleSimulations.some((item) => item.index === selectedSimulationIndex)) {
        return selectedSimulationIndex;
      }
      return visibleSimulations[0].index;
    }, [isInternalStopsMode, simulations.length, visibleSimulations, selectedSimulationIndex]);

    const currentSimulation = safeSimulationIndex >= 0 ? simulations[safeSimulationIndex] : null;

    useEffect(() => {
      if (isInternalStopsMode) {
        const target = simulations.length > 0 ? 0 : -1;
        if (selectedSimulationIndex !== target) setSelectedSimulationIndex(target);
        return;
      }
      if (visibleSimulations.length === 0) {
        if (selectedSimulationIndex !== -1) setSelectedSimulationIndex(-1);
      } else if (!visibleSimulations.some((item) => item.index === selectedSimulationIndex)) {
        setSelectedSimulationIndex(visibleSimulations[0].index);
      }
    }, [
      isInternalStopsMode,
      simulations.length,
      visibleSimulations,
      selectedSimulationIndex,
      setSelectedSimulationIndex,
    ]);

    const [optimisticFormat, setOptimisticFormat] = useState<"single" | "two" | "three" | null>(null);

    useEffect(() => {
      if (currentSimulation && optimisticFormat === currentSimulation.format) {
        setOptimisticFormat(null);
      }
    }, [currentSimulation?.format, optimisticFormat]);

    useEffect(() => {
      setOptimisticFormat(null);
    }, [selectedTab, selectedSimulationIndex]);

    const currentFormat: "single" | "two" | "three" =
      optimisticFormat ?? (currentSimulation?.format as any) ?? "two";

    // Active Text Zone selection state
    const [userTextZone, setUserTextZone] = useState<string>("routeNumber");

    const activeTextZone = useMemo(() => {
      if (!currentSimulation || currentFormat === "single") return "text";
      if (currentFormat === "three") {
        if (isSplitRoute) {
          if (userTextZone === "routeNumber1" || userTextZone === "routeNumber2") return userTextZone;
        } else {
          if (userTextZone === "routeNumber" || userTextZone === "sideText") return "routeNumber";
        }
        if (userTextZone === "upperHalfText" || userTextZone === "lowerHalfText") return userTextZone;
        return isSplitRoute ? "routeNumber1" : "routeNumber";
      }
      if (isSplitRoute) {
        if (
          userTextZone === "routeNumber1" ||
          userTextZone === "routeNumber2" ||
          userTextZone === "text"
        )
          return userTextZone;
        return "routeNumber1";
      }
      if (userTextZone === "text") return "text";
      return "routeNumber";
    }, [currentFormat, userTextZone, isSplitRoute, currentSimulation]);

    const activeTextZoneKey = useMemo(() => {
      if (!currentSimulation || currentFormat === "single") return "text";
      if (activeTextZone === "routeNumber") {
        if (isSplitRoute) return "routeNumber1";
        if (
          currentSimulation.texts &&
          !(currentSimulation.texts as any).sideText &&
          (currentSimulation.texts as any).routeNumber
        ) {
          return "routeNumber";
        }
        return "sideText";
      }
      if (activeTextZone === "routeNumber1" || activeTextZone === "routeNumber2") {
        return isSplitRoute ? activeTextZone : "sideText";
      }
      return activeTextZone;
    }, [currentSimulation, activeTextZone, isSplitRoute, currentFormat]);

    // Ensure active zone has text configuration initialized
    useEffect(() => {
      if (!isBoardSlidesTab(selectedTab) || isInternalStopsMode) return;
      if (!currentSimulation || safeSimulationIndex < 0 || !activeTextZoneKey) return;
      const texts = currentSimulation.texts || {};
      const currentZoneConfig = (texts as any)[activeTextZoneKey];
      if (!currentZoneConfig) {
        const fallbackText =
          activeTextZone === "routeNumber"
            ? (watch("route_number") as string) || ""
            : activeTextZone === "routeNumber1"
            ? (watch("route_number_1") as string) || ""
            : activeTextZone === "routeNumber2"
            ? (watch("route_number_2") as string) || ""
            : "";
        setValue(
          `${selectedTab}.${safeSimulationIndex}.texts.${activeTextZoneKey}` as any,
          {
            text: fallbackText,
            language: desiredLanguages[0] || "en",
            fontHeight:
              currentFormat === "three" &&
              (activeTextZoneKey === "upperHalfText" || activeTextZoneKey === "lowerHalfText")
                ? 8
                : 16,
            fontWeight: "Bold",
            position: "Center",
            scrollType: "Fixed",
            scrollSpeed: 4,
            bitmap: "",
          },
          { shouldDirty: false }
        );
      }
    }, [
      selectedTab,
      safeSimulationIndex,
      activeTextZoneKey,
      currentSimulation,
      activeTextZone,
      setValue,
      currentFormat,
      watch,
    ]);

    const pathBase =
      safeSimulationIndex >= 0 ? `${selectedTab}.${safeSimulationIndex}.texts.${activeTextZoneKey}` : "";

    const watchZoneField = <K extends keyof TextConfig>(field: K) =>
      (pathBase ? (watch as unknown as (name: string) => unknown)(`${pathBase}.${field}`) : undefined) as
        | TextConfig[K]
        | undefined;

    const setZoneField = <K extends keyof TextConfig>(field: K, value: TextConfig[K] | undefined) =>
      (setValue as unknown as (name: string, value: unknown, options: { shouldDirty: boolean }) => void)(
        `${pathBase}.${field}`,
        value,
        { shouldDirty: true }
      );

    const currentJourneyMessage = getJourneyMessageType(currentSimulation);
    const currentText = pathBase ? (watch(`${pathBase}.text` as any) as string) || "" : "";
    const currentLanguage = pathBase ? (watch(`${pathBase}.language` as any) as string) || "en" : "en";
    const currentFontHeight = pathBase ? Number(watch(`${pathBase}.fontHeight` as any)) || 14 : 14;
    const currentWeight = watchZoneField("fontWeight") || "Regular";
    const currentPosition = watchZoneField("position") || "Center";
    const currentScrollType = watchZoneField("scrollType") || "Fixed";
    const currentSpeed = pathBase ? Number(watch(`${pathBase}.scrollSpeed` as any)) || 4 : 4;

    const activeWidth = isInternalStopsMode
      ? stopsBoardWidth
      : currentSimulation?.width || 160;
    const activeHeight = isInternalStopsMode
      ? stopsBoardHeight
      : currentSimulation?.height || 16;

    const currentIcon = pathBase ? (watch(`${pathBase}.icon` as any) as string) || "" : "";
    const iconsAllowed = !isSplitRouteNumberZone(activeTextZoneKey);
    const currentIconPos = pathBase
      ? (watch(`${pathBase}.iconPosition` as any) as string) || "start"
      : "start";
    const currentIconSpacing = pathBase ? Number(watch(`${pathBase}.iconSpacing` as any) ?? 2) : 2;
    const currentIconScale = pathBase ? Number(watch(`${pathBase}.iconWidthScale` as any) ?? 1.0) : 1.0;
    const rawWordIndex = pathBase ? Number(watch(`${pathBase}.iconWordIndex` as any) ?? 1) : 1;
    const wordsList = currentText.trim().split(/\s+/).filter(Boolean);
    const wordsCount = wordsList.length;
    const maxWordIndex = Math.max(1, wordsCount > 1 ? wordsCount - 1 : 1);
    const currentWordIndex = Math.min(Math.max(1, rawWordIndex), maxWordIndex);

    const maxHeight = currentSimulation?.height || 16;
    const isHalfLine = isHalfHeightZone(currentFormat, activeTextZoneKey);
    const maxAllowedFontHeight = isHalfLine ? Math.floor(maxHeight / 2) : maxHeight;

    // Font hooks
    const getDefaultFontHeightForLanguage = useFontHeightForLanguage();
    const getFontFileByLanguage = useFontFileByLanguage();

    const routeCreatedBy = watch("created_by" as any) as string | undefined;
    const effectiveOwnerId = routeCreatedBy || user?.id || "";

    const { stops: depotStops } = useStops(
      effectiveDepotId || undefined,
      effectiveOrganizationId || undefined,
      {
        isRegular: !effectiveDepotId,
        createdBy: effectiveOwnerId || undefined,
        skip: !canSelectStops,
      }
    );

    const { data: stageAudiosResponse } = stageAudioCrud.useList({
      orderBy: { column: "created_at", ascending: true },
    });
    const stageAudios = (stageAudiosResponse?.data as IStageAudio[]) || [];

    const { audios: premadeAudios, isLoading: isLoadingPremadeAudios } =
      usePremadeAudios({
        organizationId: effectiveOrganizationId,
        scope: "all",
        includeOrganization: true,
        skip:
          !canUsePremadeAudios ||
          (selectedTab !== Tab.INTERNAL && !isPremadePickerOpen),
      });

    // Initialize viaStops from form on load
    useEffect(() => {
      if (!hasInitializedVia.current && rawViaFormVal && viaStops.length === 0) {
        const parts = parseViaNames(rawViaFormVal);
        if (parts.length > 0) {
          const initialItems: ViaStopItem[] = parts.map((part, idx) => {
            const matched = depotStops.find(
              (s) => s.name?.toLowerCase().trim() === part.toLowerCase().trim()
            );
            return {
              id: matched ? matched.id : `custom-via-${idx}-${part}`,
              name: matched ? matched.name : part,
              name_kn: matched?.name_kn,
              isCustom: !matched,
            };
          });
          setViaStops(initialItems);
          hasInitializedVia.current = true;
        }
      }
    }, [rawViaFormVal, depotStops, viaStops.length]);

    // Link custom via stops to catalog when depotStops loads
    useEffect(() => {
      if (depotStops.length > 0 && viaStops.length > 0) {
        let hasChanges = false;
        const updated = viaStops.map((v) => {
          if (v.isCustom) {
            const match = depotStops.find(
              (s) => s.name?.toLowerCase().trim() === v.name.toLowerCase().trim()
            );
            if (match) {
              hasChanges = true;
              return { ...v, id: match.id, name_kn: match.name_kn, isCustom: false };
            }
          }
          return v;
        });
        if (hasChanges) {
          setViaStops(updated);
        }
      }
    }, [depotStops]);

    // Restore global route languages from existing route stops & board slides in edit mode
    const hasInitializedRouteLangs = useRef(false);
    useEffect(() => {
      if (!hasInitializedRouteLangs.current) {
        hasInitializedRouteLangs.current = true;
        const extractedLangs = new Set<string>();
        const rawStops = getValues("stops" as any);
        if (Array.isArray(rawStops)) {
          rawStops.forEach((st: any) => {
            if (Array.isArray(st?.languages)) {
              st.languages.forEach((l: any) => {
                if (l?.language) extractedLangs.add(l.language);
              });
            } else if (st?.language) {
              extractedLangs.add(st.language);
            }
          });
        }
        SLIDE_BOARDS.forEach((board) => {
          const slides = getValues(board) as Simulation[] | undefined;
          if (!Array.isArray(slides)) return;
          slides.forEach((slide) => {
            const texts = (slide?.texts || {}) as Record<string, TextConfig | undefined>;
            Object.values(texts).forEach((zone) => {
              if (zone?.language) extractedLangs.add(zone.language);
            });
          });
        });
        if (extractedLangs.size > 0) {
          setDesiredLanguages(Array.from(extractedLangs));
        }
      }
    }, [getValues, setDesiredLanguages]);

    // Mutual Exclusion Filtering
    const sourceVal = (source || "").trim();
    const destVal = (destination || "").trim();
    const sourceNorm = sourceVal.toLowerCase();
    const destNorm = destVal.toLowerCase();
    const viaNamesSet = useMemo(
      () => new Set(viaStops.map((v) => v.name.toLowerCase().trim())),
      [viaStops]
    );

    // 1. Available for Source (excludes destination and vias, keeps current source)
    const availableSourceStops = useMemo(() => {
      return depotStops.filter((s) => {
        const sName = (s.name || "").toLowerCase().trim();
        if (!sName) return false;
        if (sName === sourceNorm) return true;
        if (sName === destNorm) return false;
        if (viaNamesSet.has(sName)) return false;
        return true;
      });
    }, [depotStops, sourceNorm, destNorm, viaNamesSet]);

    // 2. Available for Destination (excludes source and vias, keeps current dest)
    const availableDestStops = useMemo(() => {
      return depotStops.filter((s) => {
        const sName = (s.name || "").toLowerCase().trim();
        if (!sName) return false;
        if (sName === destNorm) return true;
        if (sName === sourceNorm) return false;
        if (viaNamesSet.has(sName)) return false;
        return true;
      });
    }, [depotStops, sourceNorm, destNorm, viaNamesSet]);

    // 3. Available for Via addition (excludes current source, destination, and already added vias)
    const availableViaStops = useMemo(() => {
      return depotStops.filter((s) => {
        const sName = (s.name || "").toLowerCase().trim();
        if (!sName) return false;
        if (sName === sourceNorm) return false;
        if (sName === destNorm) return false;
        if (viaNamesSet.has(sName)) return false;
        return true;
      });
    }, [depotStops, sourceNorm, destNorm, viaNamesSet]);

    const sourceSelectItems = useMemo(() => {
      const items = availableSourceStops.map((s) => ({
        value: s.name,
        label: s.name_kn ? `${s.name} (${s.name_kn})` : s.name,
      }));
      if (sourceVal && !items.some((i) => i.value.toLowerCase() === sourceNorm)) {
        items.unshift({
          value: sourceVal,
          label: `${sourceVal} (Custom)`,
        });
      }
      return items;
    }, [availableSourceStops, sourceVal, sourceNorm]);

    const destSelectItems = useMemo(() => {
      const items = availableDestStops.map((s) => ({
        value: s.name,
        label: s.name_kn ? `${s.name} (${s.name_kn})` : s.name,
      }));
      if (destVal && !items.some((i) => i.value.toLowerCase() === destNorm)) {
        items.unshift({
          value: destVal,
          label: `${destVal} (Custom)`,
        });
      }
      return items;
    }, [availableDestStops, destVal, destNorm]);

    const viaSelectItems = useMemo(() => {
      return availableViaStops.map((s) => ({
        value: s.id,
        label: s.name_kn ? `${s.name} (${s.name_kn})` : s.name,
      }));
    }, [availableViaStops]);

    const handleAddViaFromSelect = useCallback(
      (stopId: string) => {
        const stop = depotStops.find((s) => s.id === stopId);
        if (!stop) return;
        const newVia: ViaStopItem = {
          id: stop.id,
          name: stop.name,
          name_kn: stop.name_kn,
          isCustom: false,
        };
        const updated = [...viaStops, newVia];
        hasInitializedVia.current = true;
        setViaStops(updated);
        setValue("via", updated.map((v) => v.name).join(" - "), { shouldDirty: true });
        setSelectedViaPickerId("");
      },
      [depotStops, viaStops, setValue]
    );

    const handleAddCustomVia = useCallback(() => {
      const trimmed = customViaInput.trim();
      if (!trimmed) return;
      const parts = parseViaNames(trimmed);
      const newItems: ViaStopItem[] = [];
      for (const part of parts) {
        const pNorm = part.toLowerCase();
        if (pNorm === sourceNorm || pNorm === destNorm) {
          notify.warning(`"${part}" is already selected as Source or Destination`);
          continue;
        }
        if (
          viaStops.some((v) => v.name.toLowerCase() === pNorm) ||
          newItems.some((v) => v.name.toLowerCase() === pNorm)
        ) {
          notify.warning(`"${part}" is already in the via waypoints list`);
          continue;
        }
        newItems.push({
          id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          name: part,
          isCustom: true,
        });
      }
      if (newItems.length > 0) {
        const updated = [...viaStops, ...newItems];
        hasInitializedVia.current = true;
        setViaStops(updated);
        setValue("via", updated.map((v) => v.name).join(" - "), { shouldDirty: true });
        setCustomViaInput("");
      }
    }, [customViaInput, viaStops, sourceNorm, destNorm, setValue]);

    const handleRemoveVia = useCallback(
      (index: number) => {
        const updated = viaStops.filter((_, idx) => idx !== index);
        setViaStops(updated);
        setValue("via", updated.map((v) => v.name).join(" - "), { shouldDirty: true });
      },
      [viaStops, setValue]
    );

    const handleMoveVia = useCallback(
      (index: number, direction: "up" | "down") => {
        const targetIndex = direction === "up" ? index - 1 : index + 1;
        if (targetIndex < 0 || targetIndex >= viaStops.length) return;
        const updated = [...viaStops];
        const [item] = updated.splice(index, 1);
        updated.splice(targetIndex, 0, item);
        setViaStops(updated);
        setValue("via", updated.map((v) => v.name).join(" - "), { shouldDirty: true });
      },
      [viaStops, setValue]
    );

    const handleViaDragStart = (index: number) => {
      setDraggedViaIdx(index);
    };

    const handleViaDragOver = (e: React.DragEvent, index: number) => {
      e.preventDefault();
      if (dragOverViaIdx !== index) {
        setDragOverViaIdx(index);
      }
    };

    const handleViaDrop = (dropIndex: number) => {
      if (draggedViaIdx === null || draggedViaIdx === dropIndex) {
        setDraggedViaIdx(null);
        setDragOverViaIdx(null);
        return;
      }
      const updated = [...viaStops];
      const [item] = updated.splice(draggedViaIdx, 1);
      updated.splice(dropIndex, 0, item);
      setViaStops(updated);
      setValue("via", updated.map((v) => v.name).join(" - "), { shouldDirty: true });
      setDraggedViaIdx(null);
      setDragOverViaIdx(null);
    };

    const handleStartEditVia = (idx: number, currentName: string) => {
      setEditingViaIdx(idx);
      setEditingViaName(currentName);
    };

    const handleSaveEditVia = (idx: number) => {
      const trimmed = editingViaName.trim();
      if (!trimmed) {
        setEditingViaIdx(null);
        return;
      }
      const updated = [...viaStops];
      updated[idx] = { ...updated[idx], name: trimmed };
      setViaStops(updated);
      setValue("via", updated.map((v) => v.name).join(" - "), { shouldDirty: true });
      setEditingViaIdx(null);
      setEditingViaName("");
    };

    const handleCancelEditVia = () => {
      setEditingViaIdx(null);
      setEditingViaName("");
    };

    // Auto-preview loop timer matching slide display duration / timing
    useEffect(() => {
      if (!isCycling || visibleSimulations.length <= 1) return;

      const currentPos = visibleSimulations.findIndex((item) => item.index === safeSimulationIndex);
      const activePos = currentPos >= 0 ? currentPos : 0;
      const currentSlide = visibleSimulations[activePos]?.sim;
      let slideDuration = 3500;
      if (currentSlide) {
        const customDuration =
          (currentSlide as any).displayTime ||
          (currentSlide as any).duration ||
          (currentSlide as any).time;
        if (typeof customDuration === "number" && customDuration > 0) {
          slideDuration = customDuration >= 100 ? customDuration : customDuration * 1000;
        } else {
          const texts = currentSlide.texts as Record<string, any> | undefined;
          const textConfig = texts?.text || texts?.upperHalfText;
          if (textConfig?.scrollType && textConfig.scrollType !== "Fixed") {
            const speed = Number(textConfig.scrollSpeed) || 4;
            slideDuration = Math.max(2500, 7500 - speed * 500);
          }
        }
      }

      const timer = setTimeout(() => {
        const nextPos = (activePos + 1) % visibleSimulations.length;
        setSelectedSimulationIndex(visibleSimulations[nextPos].index);
      }, slideDuration);

      return () => clearTimeout(timer);
    }, [isCycling, visibleSimulations, safeSimulationIndex, setSelectedSimulationIndex]);

    // Keyboard shortcut 'r' for return route toggle
    useEffect(() => {
      if (simulationSnapshot) return;
      const handleKeyDown = (e: KeyboardEvent) => {
        const target = e.target as HTMLElement;
        if (
          target &&
          (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
        ) {
          return;
        }
        if (e.key === "r" || e.key === "R") {
          e.preventDefault();
          handleReturnRoute();
        }
      };
      window.addEventListener("keydown", handleKeyDown);
      return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isReturn, simulationSnapshot]);

    const handleReturnRoute = () => {
      const src = getValues("source");
      const dest = getValues("destination");
      setValue("source", dest, { shouldDirty: true });
      setValue("destination", src, { shouldDirty: true });
      if (viaStops.length > 1) {
        const reversed = [...viaStops].reverse();
        setViaStops(reversed);
        setValue("via", reversed.map((v) => v.name).join(" - "), { shouldDirty: true });
      } else {
        const rawViaList = parseViaNames(getValues("via"));
        if (rawViaList.length > 1) {
          setValue("via", rawViaList.reverse().join(" - "), { shouldDirty: true });
        }
      }
      setValue("return", !isReturn, { shouldDirty: true });
      notify.info(!isReturn ? "Return trip: direction reversed" : "Outbound trip: direction restored");
    };

    // =========================================================================
    // STOP ANNOUNCEMENT SIMULATOR ENGINE (IN BUS -> Stops)
    // =========================================================================
    const simulationRouteStops = useMemo<RouteSimStopOption[]>(
      () =>
        buildOrderedRouteStopOptions({
          source: sourceVal,
          destination: destVal,
          viaStops,
          depotStops,
        }),
      [viaStops, sourceVal, destVal, depotStops]
    );

    const watchedStops = watch("stops" as any);
    const watchedStageAudios = watch("stage_audios" as any);
    const stopsRecords: IRouteStopRecord[] = useMemo(() => {
      const raw = Array.isArray(watchedStops)
        ? watchedStops.filter((s: any): s is IRouteStopRecord => Boolean(s && s.stopId))
        : [];
      return orderStopRecordsByRoute(raw, simulationRouteStops);
    }, [watchedStops, simulationRouteStops]);
    const stageAudioRecords: IRouteStageAudioRecord[] = useMemo(
      () =>
        Array.isArray(watchedStageAudios)
          ? watchedStageAudios.filter((s: any): s is IRouteStageAudioRecord => Boolean(s && s.stage))
          : [],
      [watchedStageAudios]
    );

    useEffect(() => {
      if (isInternalStopsMode) {
        if (stopsRecords.length > 0) {
          const activeStop = stopsRecords.find((s) => s.stopId === simStopId) || stopsRecords[0];
          if (activeStop.stopId !== simStopId) {
            setSimStopId(activeStop.stopId);
          }
          const hasLang = activeStop.languages.some(
            (l) => l.language.toLowerCase() === simLanguage.toLowerCase()
          );
          if (!hasLang && activeStop.languages.length > 0) {
            setSimLanguage(activeStop.languages[0].language);
          }
        } else {
          if (simStopId) setSimStopId("");
          setSimAnnouncementSlide(null);
        }
      }
    }, [isInternalStopsMode, stopsRecords, simStopId, simLanguage]);

    const selectedStopRecord = useMemo(() => {
      if (stopsRecords.length === 0) return null;
      return stopsRecords.find((s) => s.stopId === simStopId) || stopsRecords[0] || null;
    }, [stopsRecords, simStopId]);

    const selectedStopLangRecord = useMemo(() => {
      if (!selectedStopRecord || selectedStopRecord.languages.length === 0) return null;
      return (
        selectedStopRecord.languages.find(
          (l) => l.language.toLowerCase() === simLanguage.toLowerCase()
        ) ||
        selectedStopRecord.languages[0] ||
        null
      );
    }, [selectedStopRecord, simLanguage]);

    const stageTypeMap: Record<string, StageType> = {
      current: "current_stop",
      next: "next_stop",
      arriving: "arriving_stop",
    };

    const resolveStageAudioUrl = useCallback(
      (stage: "none" | "current" | "next" | "arriving", lang: string): string | null => {
        if (stage === "none" || !lang) return null;
        const targetType = stageTypeMap[stage];
        const langLower = lang.toLowerCase();
        const dbMatch = stageAudios.find((a) => {
          if (a.stage_type !== targetType) return false;
          const aLang = (a.language || "").toLowerCase();
          return (
            aLang === langLower ||
            aLang.startsWith(langLower + "-") ||
            langLower.startsWith(aLang + "-")
          );
        });
        if (dbMatch?.url) return dbMatch.url;
        const preset = AVAILABLE_LANGUAGES.find((l) => l.code.toLowerCase() === langLower);
        if (stage === "current") return preset?.current || null;
        if (stage === "next") return preset?.next || null;
        return preset?.coming || null;
      },
      [stageAudios]
    );

    const resolveStageText = useCallback(
      (stage: "none" | "current" | "next" | "arriving", lang: string): string => {
        if (stage === "none" || !lang) return "";
        const langLower = lang.toLowerCase();
        const baseLower = getBaseLanguageCode(lang);

        // 1. Check route stage_audios item for this stage & language
        const stageRec = stageAudioRecords.find((s) => s.stage === stage);
        const stageLangRec = stageRec?.languages?.find((l) => {
          const lLower = (l.language || "").toLowerCase();
          return lLower === langLower || getBaseLanguageCode(lLower) === baseLower;
        });
        if (stageLangRec?.text?.trim()) {
          return stageLangRec.text.trim();
        }

        // 2. Check configured PAS stage audios table
        const targetType = stageTypeMap[stage];
        const dbMatch = stageAudios.find((a) => {
          if (a.stage_type !== targetType) return false;
          const aLang = (a.language || "").toLowerCase();
          return (
            aLang === langLower ||
            aLang === baseLower ||
            aLang.startsWith(baseLower + "-") ||
            baseLower.startsWith(aLang + "-")
          );
        });
        if (dbMatch?.announcement_text?.trim()) {
          return dbMatch.announcement_text.trim();
        }

        // 3. Fallback localized stage preset
        return getStagePreset(lang, targetType);
      },
      [stageAudioRecords, stageAudios]
    );

    const getCombinedStopDisplayText = useCallback(
      (
        stop: IRouteStopRecord | null,
        langRec: IRouteStopLanguageRecord | null,
        stage: "none" | "current" | "next" | "arriving",
        lang: string
      ) => {
        if (!stop) {
          return {
            baseKey: "",
            editKey: "",
            stageText: "",
            stopText: "",
            autoCombinedText: "",
            hasCustomOverride: false,
            displayText: "",
          };
        }
        const langLower = lang.toLowerCase();
        const baseKey = `${stop.stopId}::${langLower}`;
        const editKey = stage === "none" ? baseKey : `${baseKey}::${stage}`;
        const customBase = stopsCustomTexts[baseKey];
        const stopText =
          customBase !== undefined
            ? customBase
            : langRec?.translitaratedtext || stop.stopName || "";
        const stageText = stage === "none" ? "" : resolveStageText(stage, lang);
        const autoCombinedText =
          stage === "none"
            ? stopText
            : [stageText, stopText.trim()].filter(Boolean).join(" ");
        const customStage = stage === "none" ? customBase : stopsCustomTexts[editKey];
        const hasCustomOverride = customStage !== undefined;
        const displayText = hasCustomOverride ? customStage : autoCombinedText;
        return {
          baseKey,
          editKey,
          stageText,
          stopText,
          autoCombinedText,
          hasCustomOverride,
          displayText,
        };
      },
      [resolveStageText, stopsCustomTexts]
    );

    const stopChainedAudio = useCallback(() => {
      if (audioPlayerRef.current) {
        audioPlayerRef.current.pause();
        audioPlayerRef.current.currentTime = 0;
      }
      setPlaybackPhase("idle");
      setPlayingStopAnnouncementKey(null);
      setPlayingSlideAudioUrl(null);
    }, []);

    const toggleSlideAudio = useCallback(
      (url?: string | null) => {
        if (!url) return;
        if (!audioPlayerRef.current) {
          audioPlayerRef.current = new Audio();
        }
        const audio = audioPlayerRef.current;

        if (playingSlideAudioUrl === url) {
          audio.pause();
          audio.currentTime = 0;
          setPlayingSlideAudioUrl(null);
          return;
        }

        audio.pause();
        audio.currentTime = 0;
        setPlaybackPhase("idle");
        setPlayingStopAnnouncementKey(null);
        audio.src = url;
        audio.onended = () => setPlayingSlideAudioUrl(null);
        audio.onerror = () => setPlayingSlideAudioUrl(null);
        audio
          .play()
          .then(() => setPlayingSlideAudioUrl(url))
          .catch((err) => {
            console.warn("Slide audio play error:", err);
            setPlayingSlideAudioUrl(null);
          });
      },
      [playingSlideAudioUrl]
    );

    const playChainedAudio = useCallback(
      (stageUrl: string | null, stopUrl: string | null) => {
        if (!audioPlayerRef.current) {
          audioPlayerRef.current = new Audio();
        }
        const audio = audioPlayerRef.current;
        audio.pause();
        audio.currentTime = 0;
        setPlayingSlideAudioUrl(null);

        const clearPlayback = () => {
          setPlaybackPhase("idle");
          setPlayingStopAnnouncementKey(null);
        };

        if (stageUrl && stopUrl) {
          setPlaybackPhase("playing_stage");
          audio.src = stageUrl;
          audio.onended = () => {
            setPlaybackPhase("playing_stop");
            audio.src = stopUrl;
            audio.onended = clearPlayback;
            audio.onerror = clearPlayback;
            audio.play().catch(clearPlayback);
          };
          audio.onerror = () => {
            setPlaybackPhase("playing_stop");
            audio.src = stopUrl;
            audio.onended = clearPlayback;
            audio.play().catch(clearPlayback);
          };
          audio.play().catch((e) => {
            console.warn("Stage audio play error:", e);
            clearPlayback();
          });
        } else if (stageUrl) {
          setPlaybackPhase("playing_stage");
          audio.src = stageUrl;
          audio.onended = clearPlayback;
          audio.onerror = clearPlayback;
          audio.play().catch(clearPlayback);
        } else if (stopUrl) {
          setPlaybackPhase("playing_stop");
          audio.src = stopUrl;
          audio.onended = clearPlayback;
          audio.onerror = clearPlayback;
          audio.play().catch(clearPlayback);
        } else {
          clearPlayback();
        }
      },
      []
    );

    useEffect(() => {
      return () => {
        if (audioPlayerRef.current) {
          audioPlayerRef.current.pause();
          audioPlayerRef.current.removeAttribute("src");
        }
      };
    }, []);

    useEffect(() => {
      stopChainedAudio();
    }, [selectedTab, internalSubTab, stopChainedAudio]);

    const syncStopAnnouncementSimulation = useCallback(
      (
        text: string,
        stage: "none" | "current" | "next" | "arriving",
        lang: string,
        stageAudio: string | null,
        stopAudio: string | null,
        bitmap: string = ""
      ) => {
        const singleSlide: Simulation = {
          format: "single",
          texts: {
            text: {
              text,
              scrollType: stopsScrollType,
              scrollSpeed: stopsScrollSpeed,
              fontHeight: stopsFontHeight,
              fontWidth: bitmap ? getBitmapColumns(bitmap) : (stopsFontHeight === 32 ? 24 : 12),
              fontWeight: stopsFontWeight,
              position: stopsPosition,
              vAlign: stopsVAlign,
              autoFit: stopsAutoFit,
              threshold: stopsThreshold,
              spaceWidth: stopsSpaceWidth,
              language: lang,
              bitmap,
              icon: "",
              iconPosition: "start",
              iconSpacing: 2,
              iconWidthScale: 1.0,
            },
          },
          height: stopsBoardHeight,
          width: stopsBoardWidth,
          type: "stop",
          stopType: (stage === "none" ? "current" : stage) as any,
          audioFileUrl: stopAudio,
          stopTypeAudioFileUrl: stageAudio,
        };

        setSimAnnouncementSlide(singleSlide);
        setSelectedSimulationIndex(0);
        setIsPaused(false);
      },
      [
        setSelectedSimulationIndex,
        stopsBoardHeight,
        stopsBoardWidth,
        stopsFontHeight,
        stopsFontWeight,
        stopsPosition,
        stopsScrollType,
        stopsScrollSpeed,
        stopsVAlign,
        stopsAutoFit,
        stopsThreshold,
        stopsSpaceWidth,
      ]
    );

    const prevSimTriggerRef = useRef<string>("");
    useEffect(() => {
      if (!isInternalStopsMode || !selectedStopRecord || !selectedStopLangRecord) {
        prevSimTriggerRef.current = "";
        return;
      }

      const activeLang = selectedStopLangRecord.language;
      const stageAudio = resolveStageAudioUrl(simStage, activeLang);
      const stopAudio = selectedStopRecord.audioFileUrl || null;
      const { displayText, hasCustomOverride } = getCombinedStopDisplayText(
        selectedStopRecord,
        selectedStopLangRecord,
        simStage,
        activeLang
      );
      const isCustomPending =
        hasCustomOverride &&
        simStage === "none" &&
        displayText !== (selectedStopLangRecord.translitaratedtext || "");
      const triggerKey = [
        selectedStopRecord.stopId,
        simStage,
        activeLang,
        stopsBoardHeight,
        stopsBoardWidth,
        stopsFontHeight,
        stopsFontWeight,
        stopsPosition,
        stopsScrollType,
        stopsScrollSpeed,
        stopsVAlign,
        stopsAutoFit,
        stopsThreshold ?? "",
        stopsSpaceWidth ?? "",
        displayText,
        selectedStopLangRecord.bitmap?.length || 0,
      ].join("_");
      if (prevSimTriggerRef.current === triggerKey) {
        return;
      }
      prevSimTriggerRef.current = triggerKey;

      const fetchBitmapForText = async (textToRender: string) => {
        try {
          const fontFamily = getFontFileByLanguage(activeLang, "text", stopsFontHeight);
          const params = buildZoneBitmapParams(
            {
              text: textToRender,
              fontHeight: stopsFontHeight,
              fontWeight: stopsFontWeight,
              language: activeLang,
              vAlign: stopsVAlign,
              autoFit: stopsAutoFit,
              threshold: stopsThreshold,
              spaceWidth: stopsSpaceWidth,
            },
            { rows: stopsBoardHeight, fontFamily, isRouteNumber: false }
          );
          return await fetchBitmapMatrix(params);
        } catch (e) {
          console.warn("Could not fetch announcement slide bitmap:", e);
          return "";
        }
      };

      const directBmp =
        simStage === "none" && !isCustomPending
          ? selectedStopLangRecord.bitmap || ""
          : "";
      syncStopAnnouncementSimulation(
        displayText,
        simStage,
        activeLang,
        simStage === "none" ? null : stageAudio,
        stopAudio,
        directBmp
      );

      let isCancelled = false;
      if (!directBmp && displayText) {
        fetchBitmapForText(displayText).then((bmp) => {
          if (!isCancelled && bmp) {
            syncStopAnnouncementSimulation(
              displayText,
              simStage,
              activeLang,
              simStage === "none" ? null : stageAudio,
              stopAudio,
              bmp
            );
          }
        });
      }

      return () => {
        isCancelled = true;
      };
    }, [
      isInternalStopsMode,
      selectedStopRecord,
      selectedStopLangRecord,
      simStage,
      stopsBoardHeight,
      stopsBoardWidth,
      stopsFontHeight,
      stopsFontWeight,
      stopsPosition,
      stopsScrollType,
      stopsScrollSpeed,
      stopsVAlign,
      stopsAutoFit,
      stopsThreshold,
      stopsSpaceWidth,
      getCombinedStopDisplayText,
      resolveStageAudioUrl,
      syncStopAnnouncementSimulation,
      getFontFileByLanguage,
    ]);

    const handlePreviewStopLanguage = useCallback(
      (stop: IRouteStopRecord, langCode: string) => {
        const announcementKey = `${stop.stopId}:${langCode.toLowerCase()}:${simStage}`;
        if (
          playbackPhase !== "idle" &&
          playingStopAnnouncementKey === announcementKey
        ) {
          stopChainedAudio();
          return;
        }
        setSimStopId(stop.stopId);
        setSimLanguage(langCode);
        const stageAudio = resolveStageAudioUrl(simStage, langCode);
        const stopAudio = stop.audioFileUrl || null;
        if (simStage === "none") {
          if (stopAudio) {
            setPlayingStopAnnouncementKey(announcementKey);
            playChainedAudio(null, stopAudio);
          } else {
            stopChainedAudio();
          }
        } else if (stageAudio || stopAudio) {
          setPlayingStopAnnouncementKey(announcementKey);
          playChainedAudio(stageAudio, stopAudio);
        } else {
          stopChainedAudio();
        }
      },
      [
        simStage,
        playbackPhase,
        playingStopAnnouncementKey,
        resolveStageAudioUrl,
        playChainedAudio,
        stopChainedAudio,
      ]
    );

    // Background generator: Syncs clean IRouteStopRecord[] for all stops with desired languages & bitmaps
    useEffect(() => {
      let isCancelled = false;
      if (simulationRouteStops.length > 0 && desiredLanguages.length > 0) {
        generateRouteStopRecords({
          stops: simulationRouteStops,
          languages: desiredLanguages,
          depotStops,
          getFontFamily: getFontFileByLanguage,
          fontHeight: stopsFontHeight,
          fontWeight: stopsFontWeight,
          vAlign: stopsVAlign,
          autoFit: stopsAutoFit,
          threshold: stopsThreshold,
          spaceWidth: stopsSpaceWidth,
          customTexts: stopsCustomTexts,
        })
          .then((generatedStops) => {
            if (!isCancelled && generatedStops.length > 0) {
              setValue("stops" as any, generatedStops, { shouldDirty: false });
            }
          })
          .catch((err) => {
            console.warn("Could not generate stops records:", err);
          });
      } else {
        const curStops = getValues("stops" as any);
        if (Array.isArray(curStops) && curStops.length > 0) {
          setValue("stops" as any, [], { shouldDirty: false });
        }
      }
      return () => {
        isCancelled = true;
      };
    }, [
      simulationRouteStops,
      desiredLanguages,
      depotStops,
      getFontFileByLanguage,
      stopsFontHeight,
      stopsFontWeight,
      stopsVAlign,
      stopsAutoFit,
      stopsThreshold,
      stopsSpaceWidth,
      stopsCustomTexts,
      setValue,
    ]);

    // Background generator: Syncs IRouteStageAudioRecord[] for stage announcement phrases & bitmaps
    useEffect(() => {
      let isCancelled = false;
      if (desiredLanguages.length > 0) {
        generateRouteStageAudioRecords({
          languages: desiredLanguages,
          stageAudios,
          getFontFamily: getFontFileByLanguage,
          fontHeight: stopsBoardHeight,
        })
          .then((generatedStages) => {
            if (!isCancelled && generatedStages.length > 0) {
              setValue("stage_audios" as any, generatedStages, { shouldDirty: false });
            }
          })
          .catch((err) => {
            console.warn("Could not generate stage audio records:", err);
          });
      } else {
        const curStages = getValues("stage_audios" as any);
        if (Array.isArray(curStages) && curStages.length > 0) {
          setValue("stage_audios" as any, [], { shouldDirty: false });
        }
      }
      return () => {
        isCancelled = true;
      };
    }, [desiredLanguages, stageAudios, getFontFileByLanguage, stopsBoardHeight, getValues, setValue]);

    const handleToggleSplitRoute = (checked: boolean) => {
      setValue("is_split_route", checked, { shouldDirty: true });
      const routeNumbers = {
        routeNumber: getValues("route_number"),
        routeNumber1: getValues("route_number_1"),
        routeNumber2: getValues("route_number_2"),
      };
      SLIDE_BOARDS.forEach((board) => {
        const slides = getValues(board) || [];
        if (slides.length > 0) {
          const updated = migrateSlidesOnSplitRouteToggle(slides, checked, routeNumbers);
          setValue(board, updated as any, { shouldDirty: true });
        }
      });
    };

    const handleFormatChange = (newFormat: "single" | "two" | "three") => {
      if (!isBoardSlidesTab(selectedTab) || !currentSimulation || currentFormat === newFormat) return;
      setOptimisticFormat(newFormat);

      const w = currentSimulation.width;
      const h = currentSimulation.height;
      const t = currentSimulation.type;
      const oldFormat = currentSimulation.format;
      const existingTexts: Record<string, any> = currentSimulation.texts || {};
      const routeValues: RouteFieldValues = {
        routeNumber: getValues("route_number") || "",
        routeNumber1: getValues("route_number_1") || "",
        routeNumber2: getValues("route_number_2") || "",
        source: getValues("source") || "",
        destination: getValues("destination") || "",
        via: getValues("via") || "",
        separation: getValues("separation") || "",
      };
      const halfRows = Math.floor(h / 2);
      const defaultFontHeight = getDefaultTextConfig().fontHeight || 14;
      const isRouteSlide = !t || t === "route";

      const buildZone = (targetKey: string, sourceKeys: string[]) => {
        const preset = isRouteSlide ? getRoutePresetZoneText(newFormat, targetKey, routeValues) ?? "" : "";
        const sourceKey = sourceKeys.find((key) => existingTexts[key]);
        const targetIsHalf = isHalfHeightZone(newFormat, targetKey);
        const maxRows = targetIsHalf ? Math.max(7, halfRows) : h;
        if (!sourceKey) {
          const created = getDefaultTextConfig(preset);
          return { ...created, fontHeight: Math.min(created.fontHeight || defaultFontHeight, maxRows) };
        }

        let cfg = existingTexts[sourceKey];
        if (
          isRouteSlide &&
          cfg.text !== preset &&
          isAutoRouteZoneText(oldFormat, sourceKey, cfg.text, routeValues)
        ) {
          cfg = { ...cfg, text: preset, bitmap: "" };
        }

        let fontHeight = Math.min(cfg.fontHeight || Math.min(defaultFontHeight, maxRows), maxRows);
        if (
          !targetIsHalf &&
          isHalfHeightZone(oldFormat, sourceKey) &&
          (!cfg.fontHeight || cfg.fontHeight >= halfRows)
        ) {
          fontHeight = Math.min(defaultFontHeight, h);
        }
        return fontHeight === cfg.fontHeight ? cfg : { ...cfg, fontHeight, bitmap: "" };
      };

      const routeNumberZones = isSplitRoute
        ? {
            routeNumber1:
              existingTexts.routeNumber1 ||
              getDefaultTextConfig(getRoutePresetZoneText(newFormat, "routeNumber1", routeValues)),
            routeNumber2:
              existingTexts.routeNumber2 ||
              getDefaultTextConfig(getRoutePresetZoneText(newFormat, "routeNumber2", routeValues)),
          }
        : {
            sideText:
              existingTexts.sideText ||
              getDefaultTextConfig(getRoutePresetZoneText(newFormat, "sideText", routeValues)),
          };

      let updatedTexts: Record<string, any>;
      if (newFormat === "single") {
        updatedTexts = { text: buildZone("text", ["text", "upperHalfText"]) };
      } else if (newFormat === "two") {
        updatedTexts = { text: buildZone("text", ["text", "upperHalfText"]), ...routeNumberZones };
      } else {
        updatedTexts = {
          upperHalfText: buildZone("upperHalfText", ["upperHalfText", "text"]),
          lowerHalfText: buildZone("lowerHalfText", ["lowerHalfText"]),
          ...routeNumberZones,
        };
      }

      const updated: Simulation = {
        ...currentSimulation,
        format: newFormat,
        width: w,
        height: h,
        type: t,
        texts: updatedTexts as Simulation["texts"],
      };

      const targetIndex = safeSimulationIndex >= 0 ? safeSimulationIndex : selectedSimulationIndex;
      setValue(`${selectedTab}.${targetIndex}` as any, updated, { shouldDirty: true });
      setUserTextZone(newFormat === "single" ? "text" : getFirstTextZone(isSplitRoute));
    };

    const handleHeightChange = (newHeight: 16 | 32) => {
      if (selectedTab === Tab.ROUTE_INFO) return;
      if (isInternalStopsMode) {
        const clampedFontHeight = Math.min(stopsFontHeight, newHeight);
        setStopsBoardHeight(newHeight);
        setStopsFontHeight(clampedFontHeight);
        setSimAnnouncementSlide((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            height: newHeight,
            texts: {
              ...prev.texts,
              text: {
                ...(prev.texts as any)?.text,
                fontHeight: clampedFontHeight,
                bitmap: "",
              },
            },
          };
        });
        return;
      }
      const sims: Simulation[] = getValues(selectedTab as any) || [];
      if (sims.length === 0) return;
      const updated = sims.map((s) => fitSimulationToHeight(s, newHeight));
      setValue(selectedTab as any, updated, { shouldDirty: true });
    };

    const handleWidthChange = (newWidth: (typeof WIDTH_OPTIONS)[number]) => {
      if (selectedTab === Tab.ROUTE_INFO) return;
      if (isInternalStopsMode) {
        setStopsBoardWidth(newWidth);
        setSimAnnouncementSlide((prev) => (prev ? { ...prev, width: newWidth } : null));
        return;
      }
      const sims: Simulation[] = getValues(selectedTab as any) || [];
      if (sims.length === 0) return;
      const updated = sims.map((s) => ({ ...s, width: newWidth }));
      setValue(selectedTab as any, updated, { shouldDirty: true });
    };

    // Slide Operations
    const handleAddSlide = (format: "single" | "two" | "three", type: SimulationType = "route") => {
      if (!isBoardSlidesTab(selectedTab) || isInternalStopsMode) return;
      let newSim: Simulation;
      const routeValues: RouteFieldValues = {
        routeNumber: isSplitRoute ? "" : getValues("route_number") || "",
        routeNumber1: isSplitRoute ? getValues("route_number_1") || "" : "",
        routeNumber2: isSplitRoute ? getValues("route_number_2") || "" : "",
        source: getValues("source") || "",
        destination: getValues("destination") || "",
        via: getValues("via") || "",
        separation: getValues("separation") || "-",
      };
      const routeNum = isSplitRoute
        ? [routeValues.routeNumber1, routeValues.routeNumber2].filter(Boolean).join("/")
        : routeValues.routeNumber || "";

      if (format === "single") {
        const singlePreset =
          type === "slogan"
            ? "PLEASE WEAR SEAT BELT - ಸುರಕ್ಷಿತ ಪ್ರಯಾಣ"
            : type === "special message"
            ? "THIS IS A SPECIAL MESSAGE SIMULATION"
            : getRoutePresetZoneText("single", "text", routeValues) || "Single Route Text";
        newSim = getDefaultSingleSimulation(singlePreset, type);
      } else if (format === "two") {
        const twoPreset =
          type === "route"
            ? getRoutePresetZoneText("two", "text", routeValues) || ""
            : "";
        newSim = getDefaultTwoSimulation(
          routeNum,
          twoPreset,
          type,
          routeValues.routeNumber1,
          routeValues.routeNumber2,
          isSplitRoute
        );
      } else {
        const upperPreset =
          type === "route"
            ? getRoutePresetZoneText("three", "upperHalfText", routeValues) || ""
            : "";
        const lowerPreset =
          type === "route"
            ? getRoutePresetZoneText("three", "lowerHalfText", routeValues) || ""
            : "";
        newSim = getDefaultThreeSimulation(
          routeNum,
          upperPreset,
          lowerPreset,
          type,
          routeValues.routeNumber1,
          routeValues.routeNumber2,
          isSplitRoute
        );
      }

      if (currentSimulation) {
        newSim.height = currentSimulation.height;
        newSim.width = currentSimulation.width;
      }
      const defaultSlideLang = desiredLanguages[0] || "en";
      if (newSim.texts && defaultSlideLang !== "en") {
        const updatedTexts: Record<string, any> = { ...newSim.texts };
        Object.keys(updatedTexts).forEach((k) => {
          if (updatedTexts[k]) {
            updatedTexts[k] = {
              ...updatedTexts[k],
              language: defaultSlideLang,
              fontHeight: getDefaultFontHeightForLanguage(defaultSlideLang, k),
            };
          }
        });
        newSim = { ...newSim, texts: updatedTexts as Simulation["texts"] };
      }
      newSim = fitSimulationToHeight(newSim, newSim.height);

      const curList: Simulation[] = getValues(selectedTab as any) || [];
      const updatedList = [...curList, newSim];
      setValue(selectedTab as any, updatedList, { shouldDirty: true });
      setSelectedSimulationIndex(updatedList.length - 1);
    };

    // The text starts empty: the user writes the message, there is no default
    const handleAddJourneyMessage = (type: JourneyMessageType, language: string) => {
      if (!isJourneyMessagesMode) return;
      const curList: Simulation[] = getValues(Tab.INTERNAL as any) || [];
      const boardRef = currentSimulation || curList[0];
      const slide = getDefaultSingleSimulation("", type);
      if (boardRef) {
        slide.height = boardRef.height;
        slide.width = boardRef.width;
      }
      slide.texts = {
        text: {
          ...getDefaultTextConfig(""),
          language,
          fontHeight: getDefaultFontHeightForLanguage(language, "text"),
          scrollType: "Right To Left",
        },
      } as Simulation["texts"];
      if (type === "door side") {
        slide.doorMessagePosition = getDoorMessagePosition(curList);
      }
      const updatedList = [...curList, fitSimulationToHeight(slide, slide.height)];
      setValue(Tab.INTERNAL as any, updatedList, { shouldDirty: true });
      setSelectedSimulationIndex(updatedList.length - 1);
    };

    const handleAddPremadeSlide = useCallback(
      async (audio: IPremadeAudio) => {
        if (selectedTab !== Tab.INTERNAL) return;
        const curList: Simulation[] = getValues(Tab.INTERNAL as any) || [];
        if (isJourneyMessagesMode) {
          // The recording goes to the selected message, its text stays the user's own
          const target = curList[selectedSimulationIndex];
          if (!getJourneyMessageType(target)) return;
          const updated = curList.map((slide, idx) =>
            idx === selectedSimulationIndex
              ? {
                  ...slide,
                  audioFileUrl: audio.url || null,
                  audioFileName: audio.file_name || null,
                  audioStoragePath: null,
                  audioSource: "premade" as const,
                }
              : slide
          );
          setValue(Tab.INTERNAL as any, updated, { shouldDirty: true });
          notify.success(`Attached premade audio "${audio.reference_text}"`);
          return;
        }
        const boardRef = currentSimulation || curList[0];
        const { slide, bitmapFailed } = await createInternalSlideFromPremadeAudio(audio, {
          height: boardRef?.height ?? 16,
          width: boardRef?.width ?? 160,
          getDefaultFontHeightForLanguage,
          getFontFileByLanguage,
        });
        const fitted = fitSimulationToHeight(slide, slide.height);
        const latestList: Simulation[] = getValues(Tab.INTERNAL as any) || [];
        const updatedList = [...latestList, fitted];
        setValue(Tab.INTERNAL as any, updatedList, { shouldDirty: true });
        setInternalSubTab("announcements");
        setSelectedSimulationIndex(updatedList.length - 1);

        if (bitmapFailed) {
          notify.warning(
            `Added "${audio.reference_text}", but LED bitmap generation failed cleanly and will retry in preview.`
          );
        } else {
          notify.success(`Added premade audio slide "${audio.reference_text}" to IN BUS board`);
        }
      },
      [
        selectedTab,
        currentSimulation,
        getValues,
        getDefaultFontHeightForLanguage,
        getFontFileByLanguage,
        setValue,
        setSelectedSimulationIndex,
        isJourneyMessagesMode,
        selectedSimulationIndex,
      ]
    );

    const handleDuplicateSlide = (indexToDup?: number) => {
      if (!isBoardSlidesTab(selectedTab)) return;
      const idx = typeof indexToDup === "number" ? indexToDup : selectedSimulationIndex;
      const list = getValues(selectedTab as any) || [];
      const target = list[idx];
      if (!target) return;
      const clone =
        typeof structuredClone === "function" ? structuredClone(target) : JSON.parse(JSON.stringify(target));
      const nextList = [...list, clone];
      setValue(selectedTab as any, nextList, { shouldDirty: true });
      setSelectedSimulationIndex(nextList.length - 1);
      notify.success(`Duplicated Slide #${idx + 1}`);
    };

    const handleMoveSlide = (idx: number, direction: "up" | "down") => {
      if (!isBoardSlidesTab(selectedTab) || isInternalStopsMode) return;
      const list = [...(getValues(selectedTab as any) || [])];
      if (selectedTab === Tab.INTERNAL) {
        const visibleIndices = list
          .map((sim, i) => ({ sim, i }))
          .filter(
            ({ sim }) =>
              matchesInternalSubTab(sim, internalSubTab) &&
              getJourneyMessageType(sim) === getJourneyMessageType(list[idx])
          )
          .map(({ i }) => i);
        const pos = visibleIndices.indexOf(idx);
        const targetPos = direction === "up" ? pos - 1 : pos + 1;
        if (pos < 0 || targetPos < 0 || targetPos >= visibleIndices.length) return;
        const swapIdx = visibleIndices[targetPos];
        [list[idx], list[swapIdx]] = [list[swapIdx], list[idx]];
        setValue(selectedTab as any, list, { shouldDirty: true });
        setSelectedSimulationIndex(swapIdx);
        return;
      }
      const targetIdx = direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx < 0 || targetIdx >= list.length) return;
      [list[idx], list[targetIdx]] = [list[targetIdx], list[idx]];
      setValue(selectedTab as any, list, { shouldDirty: true });
      setSelectedSimulationIndex(targetIdx);
    };

    const handleRemoveSlide = (idx: number) => {
      if (!isBoardSlidesTab(selectedTab) || isInternalStopsMode) return;
      const list = [...(getValues(selectedTab as any) || [])];
      const removed = list[idx] as Simulation | undefined;
      if (removed?.audioFileUrl && removed.audioFileUrl === playingSlideAudioUrl) {
        stopChainedAudio();
      }
      list.splice(idx, 1);
      setValue(selectedTab as any, list, { shouldDirty: true });
      if (selectedTab === Tab.INTERNAL) {
        const nextMatchIdx = list.findIndex((s) => matchesInternalSubTab(s, internalSubTab));
        setSelectedSimulationIndex(nextMatchIdx);
      } else {
        setSelectedSimulationIndex(list.length > 0 ? Math.min(idx, list.length - 1) : -1);
      }
    };

    // Welcome / Journey End / Door shows its slides under one header per message
    const renderSlideGroups = (
      renderSlide: (
        row: { sim: Simulation; index: number },
        visiblePos: number,
        groupSize: number
      ) => React.ReactNode
    ) => {
      if (!isJourneyMessagesMode) {
        return visibleSimulations.map((row, pos, rows) => renderSlide(row, pos, rows.length));
      }
      const languages = selectedLanguageItems.length
        ? selectedLanguageItems
        : [{ value: "en", label: "English" }];
      return JOURNEY_MESSAGE_TYPES.map((type) => {
        const rows = visibleSimulations.filter(({ sim }) => getJourneyMessageType(sim) === type);
        const used = getJourneyMessageLanguages(simulations, type);
        return (
          <React.Fragment key={type}>
            <JourneyMessageHeader
              type={type}
              hasMessage={hasJourneyMessage(simulations, type)}
              freeLanguages={languages.filter((l) => !used.includes(l.value.toLowerCase()))}
              onAddLanguage={(language) => handleAddJourneyMessage(type, language)}
              doorPosition={
                type === "door side" && rows.length > 0
                  ? getDoorMessagePosition(simulations)
                  : undefined
              }
              onDoorPositionChange={(position) => {
                const curList: Simulation[] = getValues(Tab.INTERNAL as any) || [];
                setValue(Tab.INTERNAL as any, withDoorMessagePosition(curList, position), {
                  shouldDirty: true,
                });
              }}
            />
            {rows.map((row, pos) => renderSlide(row, pos, rows.length))}
          </React.Fragment>
        );
      });
    };

    const handleClearAllSlides = () => {
      if (!isBoardSlidesTab(selectedTab) || isInternalStopsMode) return;
      const label =
        selectedTab === Tab.INTERNAL
          ? `${INTERNAL_SUB_TABS.find((t) => t.id === internalSubTab)?.label || "IN BUS"} simulations`
          : `all slides on ${getBoardLabel(selectedTab)} display`;
      if (window.confirm(`Are you sure you want to delete ${label}?`)) {
        if (playingSlideAudioUrl) {
          stopChainedAudio();
        }
        if (selectedTab === Tab.INTERNAL) {
          const list: Simulation[] = getValues(Tab.INTERNAL as any) || [];
          const remaining = list.filter((s) => !matchesInternalSubTab(s, internalSubTab));
          setValue(Tab.INTERNAL as any, remaining, { shouldDirty: true });
          setSelectedSimulationIndex(-1);
        } else {
          setValue(selectedTab as any, [], { shouldDirty: true });
          setSelectedSimulationIndex(-1);
        }
      }
    };

    const handleCopyAllToBoard = (destBoard: string) => {
      if (!isBoardSlidesTab(selectedTab)) return;
      const currentSims = getValues(selectedTab as any) || [];
      if (currentSims.length === 0 || !destBoard || destBoard === selectedTab) return;
      const cloned = JSON.parse(JSON.stringify(currentSims));
      setValue(destBoard as any, cloned, { shouldDirty: true });
      notify.success(`Copied all ${currentSims.length} slides to ${getBoardLabel(destBoard)} signboard!`);
    };

    const handleToggleFullscreen = () => {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
      } else {
        document.exitFullscreen().catch(() => {});
      }
    };

    const onSubmit: SubmitHandler<IRoute> = async (data: any) => {
      if (submitLockRef.current || isCreatingRoute || isUpdatingRoute) return;
      submitLockRef.current = true;
      setIsPreparingSubmit(true);
      let handedOffToMutation = false;

      try {
        const trimmedRouteNum1 = (data.route_number_1 || "").trim();
        const trimmedRouteNum2 = (data.route_number_2 || "").trim();
        const separator = (data.separation || "").trim() || "-";
        const routeNumberJoiner = /^[a-z]/i.test(separator) ? ` ${separator} ` : separator;
        const trimmedRouteNum = data.is_split_route
          ? `${trimmedRouteNum1}${routeNumberJoiner}${trimmedRouteNum2}`
          : (data.route_number || "").trim();

        if (data.is_split_route) {
          if (!trimmedRouteNum1 || !trimmedRouteNum2) {
            setError("route_number", {
              message: "Both Route #1 and Route #2 are required for Split Route",
            });
            setSelectedSimulationIndex(-1);
            setSelectedTab(Tab.ROUTE_INFO);
            notify.error("Both Route #1 and Route #2 are required for Split Route");
            return;
          }
        } else if (!trimmedRouteNum) {
          setError("route_number", { message: "Route number is required" });
          setSelectedSimulationIndex(-1);
          setSelectedTab(Tab.ROUTE_INFO);
          notify.error("Route number is required");
          return;
        }

        if (trimmedRouteNum) {
          const scopeFilter: Record<string, any> = {};
          if (data.depot_id) {
            scopeFilter.depot_id = data.depot_id;
          } else if (data.created_by) {
            scopeFilter.created_by = data.created_by;
          }

          const isReturnTrip = Boolean(data.return);
          const isDup = await checkActiveDuplicate(
            "routes",
            "route_number",
            trimmedRouteNum,
            scopeFilter,
            mode === "edit" && data.id ? data.id : undefined,
            (query) => (isReturnTrip ? query.eq("return", true) : query.not("return", "is", true))
          );

          if (isDup) {
            notify.error(
              `A ${isReturnTrip ? "return" : "outbound"} route with number "${trimmedRouteNum}" already exists in this depot.`
            );
            return;
          }
        }

        // Auto-sync via stops to depot or regular customer's personal stops
        if (data.via && (data.depot_id || data.created_by)) {
          try {
            const rawViaList = parseViaNames(data.via);
            if (rawViaList.length > 0) {
              let stopsCheck = supabase.from("stops").select("name");
              if (data.depot_id) {
                stopsCheck = stopsCheck.eq("depot_id", data.depot_id);
              } else if (data.created_by) {
                stopsCheck = stopsCheck
                  .is("depot_id", null)
                  .is("organization_id", null)
                  .eq("created_by", data.created_by);
              }
              const { data: existingStops } = await stopsCheck;
              const existingSet = new Set(
                (existingStops || []).map((s: any) => s.name?.toLowerCase().trim())
              );
              const newStops = rawViaList
                .filter((s: string) => !existingSet.has(s.toLowerCase()))
                .map((s: string) => ({
                  name: s,
                  depot_id: data.depot_id || null,
                  organization_id: data.depot_id ? data.organization_id || null : null,
                  ...(!data.depot_id && data.created_by ? { created_by: data.created_by } : {}),
                }));
              if (newStops.length > 0) {
                await supabase.from("stops").insert(newStops);
              }
            }
          } catch (e) {
            console.warn("Could not auto-sync via stops:", e);
          }
        }

        const cleanedData: Record<string, any> = sanitizeRouteBoards(data);
        const bitmapResults = await Promise.all(
          SLIDE_BOARDS.map((board) =>
            fillMissingSlideBitmaps(cleanedData[board], {
              isSplitRoute: Boolean(data.is_split_route),
              getFontFamily: getFontFileByLanguage,
            })
          )
        );

        let missingBitmaps = 0;
        SLIDE_BOARDS.forEach((board, i) => {
          if (Array.isArray(cleanedData[board])) cleanedData[board] = bitmapResults[i].slides;
          missingBitmaps += bitmapResults[i].failed;
        });

        if (missingBitmaps > 0) {
          notify.warning(
            `${missingBitmaps} slide text bitmap(s) could not be generated. Open those slides to regenerate them.`
          );
        }

        // Generate structured V2 stops records with desired languages & bitmaps
        let stopsPayload: IRouteStopRecord[] = [];
        if (simulationRouteStops.length > 0 && desiredLanguages.length > 0) {
          try {
            stopsPayload = await generateRouteStopRecords({
              stops: simulationRouteStops,
              languages: desiredLanguages,
              depotStops,
              getFontFamily: getFontFileByLanguage,
              fontHeight: stopsFontHeight,
              fontWeight: stopsFontWeight,
              vAlign: stopsVAlign,
              autoFit: stopsAutoFit,
              threshold: stopsThreshold,
              spaceWidth: stopsSpaceWidth,
              customTexts: stopsCustomTexts,
            });
            setValue("stops" as any, stopsPayload);
          } catch (stopGenError) {
            console.warn("Could not generate stops records on submit:", stopGenError);
            const currentFormStops = getValues("stops" as any) || [];
            stopsPayload = Array.isArray(currentFormStops)
              ? currentFormStops.filter((s: any) => s && s.stopId)
              : [];
          }
        } else {
          stopsPayload = [];
          setValue("stops" as any, []);
        }

        // Generate structured V2 stage audios records with desired languages & bitmaps
        let stageAudiosPayload: IRouteStageAudioRecord[] = [];
        if (desiredLanguages.length > 0) {
          try {
            stageAudiosPayload = await generateRouteStageAudioRecords({
              languages: desiredLanguages,
              stageAudios,
              getFontFamily: getFontFileByLanguage,
              fontHeight: stopsBoardHeight,
            });
            setValue("stage_audios" as any, stageAudiosPayload);
          } catch (stageGenError) {
            console.warn("Could not generate stage audios records on submit:", stageGenError);
            stageAudiosPayload = (getValues("stage_audios" as any) || []) as IRouteStageAudioRecord[];
          }
        } else {
          stageAudiosPayload = [];
          setValue("stage_audios" as any, []);
        }

        const [hasStageAudiosCol, hasAnnouncementDistancesCol, hasSideBCol] = await Promise.all([
          checkHasStageAudiosColumn(),
          checkHasAnnouncementDistancesColumn(),
          checkHasSideBColumn(),
        ]);

        let announcementDistancesPayload = null;
        if (canUsePasDistances && hasAnnouncementDistancesCol) {
          try {
            const { config } = await fetchPasAnnouncementDistancesConfig();
            announcementDistancesPayload = normalizePasAnnouncementDistances(config);
            setValue("announcement_distances" as any, announcementDistancesPayload);
          } catch (distErr) {
            console.warn("Could not pull PAS announcement distances on submit:", distErr);
            const fallbackProfileConfig = accessProfile?.feature_configs?.pas_announcement_distances;
            announcementDistancesPayload = normalizePasAnnouncementDistances(
              fallbackProfileConfig ?? getValues("announcement_distances" as any),
            );
          }
        }

        const payload: Record<string, any> = {
          ...cleanedData,
          route_number: trimmedRouteNum,
          route_number_1: data.is_split_route ? trimmedRouteNum1 : "",
          route_number_2: data.is_split_route ? trimmedRouteNum2 : "",
          separation: separator,
          stops: stopsPayload,
        };

        if (!hasSideBCol) {
          delete payload.side_b;
        }

        if (hasStageAudiosCol) {
          payload.stage_audios = stageAudiosPayload;
        } else {
          delete payload.stage_audios;
        }

        if (canUsePasDistances && hasAnnouncementDistancesCol && announcementDistancesPayload) {
          payload.announcement_distances = announcementDistancesPayload;
        } else {
          delete payload.announcement_distances;
        }

        const isOptionalColSchemaCacheError = (err: any) => {
          const msg = String(err?.message || "").toLowerCase();
          return (
            msg.includes("schema cache") &&
            (msg.includes("stage_audios") ||
              msg.includes("announcement_distances") ||
              msg.includes("side_b"))
          );
        };

        const stripUnsupportedOptionalColumns = (err: any, source: Record<string, any>) => {
          const msg = String(err?.message || "").toLowerCase();
          const next = { ...source };
          if (msg.includes("stage_audios")) {
            hasStageAudiosColumnCache = false;
            delete next.stage_audios;
          }
          if (msg.includes("announcement_distances")) {
            hasAnnouncementDistancesColumnCache = false;
            delete next.announcement_distances;
          }
          if (msg.includes("side_b")) {
            hasSideBColumnCache = false;
            delete next.side_b;
          }
          return next;
        };

        if (mode === "edit") {
          updateRoute(
            { id: data.id, payload: { ...payload, id: data.id } },
            {
              onSuccess: () => {
                releaseSubmitLock();
                notify.success("Route updated successfully");
                setHasBeenSaved(true);
                clearDesiredLanguages();
                navigate(-1);
              },
              onError: (err: any) => {
                if (isOptionalColSchemaCacheError(err)) {
                  const fallbackPayload = stripUnsupportedOptionalColumns(err, payload);
                  updateRoute(
                    { id: data.id, payload: { ...fallbackPayload, id: data.id } },
                    {
                      onSuccess: () => {
                        notify.success("Route updated successfully");
                        setHasBeenSaved(true);
                        clearDesiredLanguages();
                        navigate(-1);
                      },
                      onError: (retryErr: any) => {
                        notify.error(
                          retryErr?.code === "23505"
                            ? `Route number "${trimmedRouteNum}" is already used by another route in this depot.`
                            : `Error updating route: ${retryErr.message || "Unknown error"}`
                        );
                      },
                      onSettled: releaseSubmitLock,
                    }
                  );
                  return;
                }
                notify.error(
                  err?.code === "23505"
                    ? `Route number "${trimmedRouteNum}" is already used by another route in this depot.`
                    : `Error updating route: ${err.message || "Unknown error"}`
                );
                releaseSubmitLock();
              },
            }
          );
        } else {
          createRoute(payload, {
            onSuccess: () => {
              releaseSubmitLock();
              notify.success("Route created successfully");
              setHasBeenSaved(true);
              clearDesiredLanguages();
              navigate(-1);
            },
            onError: (err: any) => {
              if (isOptionalColSchemaCacheError(err)) {
                const fallbackPayload = stripUnsupportedOptionalColumns(err, payload);
                createRoute(fallbackPayload, {
                  onSuccess: () => {
                    notify.success("Route created successfully");
                    setHasBeenSaved(true);
                    clearDesiredLanguages();
                    navigate(-1);
                  },
                  onError: (retryErr: any) => {
                    notify.error(
                      retryErr?.code === "23505"
                        ? `Route number "${trimmedRouteNum}" is already used by another route in this depot.`
                        : `Error creating route: ${retryErr.message || "Unknown error"}`
                    );
                  },
                  onSettled: releaseSubmitLock,
                });
                return;
              }
              notify.error(
                err?.code === "23505"
                  ? `Route number "${trimmedRouteNum}" is already used by another route in this depot.`
                  : `Error creating route: ${err.message || "Unknown error"}`
              );
              releaseSubmitLock();
            },
          });
        }
        handedOffToMutation = true;
      } finally {
        if (!handedOffToMutation) releaseSubmitLock();
      }
    };

    const handleBackClick = () => {
      if (!hasBeenSaved && formState.isDirty) {
        setShowConfirmDialog(true);
      } else {
        clearDesiredLanguages();
        navigate(-1);
      }
    };

    const currentBoardItem = BOARD_ITEMS.find((b) => b.id === selectedTab) || BOARD_ITEMS[0];

    function openSimulation() {
      const draft = getValues();
      stopChainedAudio();
      setIsCycling(false);
      const sourceName = (draft.source || "").trim();
      const destinationName = (draft.destination || "").trim();
      const resolveEndpointId = (name: string) => {
        const norm = name.toLowerCase();
        if (!norm) return undefined;
        return (
          stopsRecords.find((record) => (record.stopName || "").trim().toLowerCase() === norm)?.stopId ||
          depotStops.find((stop) => (stop.name || "").trim().toLowerCase() === norm)?.id
        );
      };
      setSimulationSnapshot(structuredClone({
        routeNumber: draft.route_number,
        source: sourceName,
        sourceId: resolveEndpointId(sourceName),
        destination: destinationName,
        destinationId: resolveEndpointId(destinationName),
        waypoints: viaStops.length ? viaStops : parseViaNames(draft.via).map((name) => ({ id: "", name })),
        catalog: canUsePAS ? depotStops : [],
        canUsePAS,
        isReturn: Boolean(draft.return),
        splitRoute: Boolean(draft.is_split_route),
        boards: {
          front: Array.isArray(draft.front) ? draft.front : [],
          rear: Array.isArray(draft.rear) ? draft.rear : [],
          side: Array.isArray(draft.side) ? draft.side : [],
          side_b: Array.isArray(draft.side_b) ? draft.side_b : [],
          internal: Array.isArray(draft.internal) ? draft.internal : [],
        },
        pathScope: JSON.stringify([effectiveOrganizationId, effectiveDepotId, routeId]),
        pathEdits: journeyPathEdits,
        language: desiredLanguages[0] || "en",
        languages: desiredLanguages.length ? desiredLanguages : ["en"],
        stopRecords: canUsePAS ? stopsRecords : [],
        stageRecords: canUsePAS && Array.isArray(draft.stage_audios) ? draft.stage_audios : [],
        stageAudios: canUsePAS ? stageAudios : [],
        rules: normalizePasAnnouncementDistances(draft.announcement_distances),
        announcementDisplay: {
          width: stopsBoardWidth,
          height: stopsBoardHeight,
          fontHeight: stopsFontHeight,
          fontWeight: stopsFontWeight,
          position: stopsPosition,
          scrollType: stopsScrollType,
          scrollSpeed: stopsScrollSpeed,
          vAlign: stopsVAlign,
          autoFit: stopsAutoFit,
          threshold: stopsThreshold,
          spaceWidth: stopsSpaceWidth,
        },
      }));
    }

    if (simulationSnapshot) {
      return (
        <TooltipProvider>
          <div ref={ref} className={cn("flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-background", className)} {...otherProps}>
            <React.Suspense fallback={<div className="flex items-center gap-2 p-4" role="status"><Spinner /> Loading simulator…</div>}>
              <RouteSimulation snapshot={simulationSnapshot} onExit={exitSimulation} />
            </React.Suspense>
          </div>
        </TooltipProvider>
      );
    }

    return (
      <TooltipProvider>
        <div
          ref={ref}
          className={cn(
            "flex h-[100dvh] w-full flex-col bg-background text-foreground overflow-hidden select-none font-sans",
            className
          )}
          {...otherProps}
        >
          {/* ========================================================= */}
          {/* TOP APPLICATION BAR                                      */}
          {/* ========================================================= */}
          <header className="relative flex min-h-14 w-full flex-none flex-wrap items-center justify-between gap-3 border-b border-border bg-card px-3 sm:px-4 py-2 shadow-2xs select-none">
            {/* Left: Back & Editorial Route Identity */}
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <ActionTooltip content="Return to Routes list" side="bottom">
                <Button
                  variant="neutral"
                  size="sm"
                  onClick={handleBackClick}
                  className="shrink-0 border-transparent bg-transparent px-2 text-muted-foreground shadow-none hover:border-transparent hover:bg-accent hover:text-foreground"
                >
                  <ChevronLeft data-icon="inline-start" />
                  Back
                </Button>
              </ActionTooltip>

              <Separator orientation="vertical" className="hidden sm:block h-5" />

              <div className="flex min-w-0 items-center gap-2.5">
                <span className="hidden sm:flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                  <RouteIcon className="size-4" />
                </span>

                <div className="flex min-w-0 flex-col justify-center leading-tight">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-mono text-sm font-bold tracking-tight text-foreground">
                      {displayRouteNumberLabel || (mode === "create" ? "New Route" : "Untitled Route")}
                    </span>

                    {isReturn && (
                      <Badge variant="warning" className="h-4 shrink-0 px-1.5 text-[10px]">
                        Return
                      </Badge>
                    )}

                    {formState.isDirty && !hasBeenSaved ? (
                      <span
                        title="Unsaved changes"
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-warning-subtle px-2 py-0.5 text-[11px] font-medium text-warning-subtle-foreground"
                      >
                        <span className="size-1.5 rounded-full bg-warning animate-pulse" />
                        Unsaved
                      </span>
                    ) : (
                      <span className="hidden md:inline-flex shrink-0 items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                        <span className="size-1.5 rounded-full bg-success" />
                        Saved
                      </span>
                    )}
                  </div>

                  <div className="hidden sm:flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
                    {sourceVal || destVal ? (
                      <>
                        <span className="truncate max-w-[180px] font-medium text-foreground/80">
                          {sourceVal || "Origin"}
                        </span>
                        <ArrowRight className="size-3 shrink-0 text-brand-text" />
                        <span className="truncate max-w-[180px] font-medium text-foreground/80">
                          {destVal || "Destination"}
                        </span>
                      </>
                    ) : (
                      <span className="truncate">
                        Route Studio · Configure stops &amp; LED displays
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Right: Tiered Studio Actions */}
            <div className="ml-auto flex shrink-0 items-center gap-2">
              {/* Quiet Utility Cluster */}
              <div className="flex items-center gap-0.5 rounded-lg border border-border/75 bg-surface-sunken/70 p-0.5">
                <ThemeSwitcher triggerClassName="h-7 w-7 border-transparent bg-transparent px-0 text-muted-foreground shadow-none hover:border-transparent hover:bg-card hover:text-foreground" />

                {isMasterUser && (
                  <>
                    <ActionTooltip content="Inspect raw JSON configuration" side="bottom">
                      <Button
                        variant="neutral"
                        size="xs"
                        className="h-7 border-transparent bg-transparent px-2 text-muted-foreground shadow-none hover:border-transparent hover:bg-card hover:text-foreground"
                        onClick={async () => {
                          try {
                            const genStopsPromise =
                              simulationRouteStops.length > 0 && desiredLanguages.length > 0
                                ? generateRouteStopRecords({
                                    stops: simulationRouteStops,
                                    languages: desiredLanguages,
                                    depotStops,
                                    getFontFamily: getFontFileByLanguage,
                                    fontHeight: stopsFontHeight,
                                    fontWeight: stopsFontWeight,
                                    vAlign: stopsVAlign,
                                    autoFit: stopsAutoFit,
                                    threshold: stopsThreshold,
                                    spaceWidth: stopsSpaceWidth,
                                    customTexts: stopsCustomTexts,
                                  })
                                : Promise.resolve([]);
                            const genStagesPromise =
                              desiredLanguages.length > 0
                                ? generateRouteStageAudioRecords({
                                    languages: desiredLanguages,
                                    stageAudios,
                                    getFontFamily: getFontFileByLanguage,
                                    fontHeight: stopsBoardHeight,
                                  })
                                : Promise.resolve([]);
                            const [genStops, genStages] = await Promise.all([
                              genStopsPromise,
                              genStagesPromise,
                            ]);
                            setValue("stops" as any, genStops);
                            setValue("stage_audios" as any, genStages);
                          } catch (err) {
                            console.warn("Could not regenerate stops/stage audios for JSON preview:", err);
                          }
                          setIsJsonOpen(true);
                        }}
                      >
                        <Code2 className="size-3.5" data-icon="inline-start" />
                        JSON
                      </Button>
                    </ActionTooltip>
                    <JsonViewerDialog
                      open={isJsonOpen}
                      onOpenChange={setIsJsonOpen}
                      title="Route Configuration JSON"
                      data={{
                        ...sanitizeRouteBoards(getValues() as any),
                        stops: simulationRouteStops.length === 0 ? [] : (getValues("stops" as any) || []),
                        stage_audios:
                          desiredLanguages.length === 0 ? [] : (getValues("stage_audios" as any) || []),
                      }}
                    />
                  </>
                )}

                <ActionTooltip content="Toggle fullscreen editor view" side="bottom">
                  <Button
                    variant="neutral"
                    size="icon-xs"
                    aria-label="Toggle fullscreen editor view"
                    onClick={handleToggleFullscreen}
                    className="h-7 w-7 border-transparent bg-transparent text-muted-foreground shadow-none hover:border-transparent hover:bg-card hover:text-foreground"
                  >
                    <Maximize2 className="size-3.5" />
                  </Button>
                </ActionTooltip>
              </div>

              <Separator orientation="vertical" className="hidden sm:block h-5" />

              {/* Secondary Studio Action */}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={openSimulation}
                className="border-border bg-card text-foreground shadow-2xs hover:border-brand-border hover:bg-accent"
              >
                <Play className="size-3.5 text-brand-text" data-icon="inline-start" />
                Simulate Route
              </Button>

              {/* Primary CTA */}
              <ActionTooltip
                content={mode === "create" ? "Save new route to database" : "Save updates to route"}
                side="bottom"
              >
                <Button
                  type="submit"
                  onClick={handleSubmit(onSubmit)}
                  size="sm"
                  className="px-3.5 font-semibold shadow-xs"
                  disabled={isPreparingSubmit || isCreatingRoute || isUpdatingRoute}
                >
                  {isPreparingSubmit || isCreatingRoute || isUpdatingRoute ? (
                    <Spinner data-icon="inline-start" />
                  ) : (
                    <Save className="size-3.5" data-icon="inline-start" />
                  )}
                  {isPreparingSubmit || isCreatingRoute || isUpdatingRoute
                    ? mode === "create"
                      ? "Saving..."
                      : "Updating..."
                    : mode === "create"
                    ? "Save Route"
                    : "Update Route"}
                </Button>
              </ActionTooltip>
            </div>
          </header>

          {/* ========================================================= */}
          {/* TOP CANVAS & LED STAGE SECTION                           */}
          {/* ========================================================= */}
          {selectedTab !== Tab.ROUTE_INFO && (
            <div className="flex flex-col flex-none w-full border-b border-border/90 bg-surface-sunken px-4 py-2 shadow-2xs">
              {/* Centered Hardware Bezel LED Screen */}
              <div ref={setLedStageEl} className="flex flex-col items-center justify-center w-full py-0.5">
              <RouteLedBezel>
                <div
                  style={
                    ledMatrixSize
                      ? {
                          width: (ledMatrixSize.width * zoom) / 100,
                          height: (ledMatrixSize.height * zoom) / 100,
                          transition: "width 0.15s ease-out, height 0.15s ease-out",
                        }
                      : undefined
                  }
                >
                  <div
                    ref={setLedMatrixEl}
                    className="w-max"
                    style={{
                      transform: `scale(${zoom / 100})`,
                      transformOrigin: "top left",
                      transition: "transform 0.15s ease-out",
                    }}
                  >
                    <DisplayEditor
                      key={
                        isInternalStopsMode
                          ? `stops-${simStage}-${selectedStopLangRecord?.language || simLanguage}-${selectedStopRecord?.stopId || ""}-${activeHeight}x${activeWidth}`
                          : `${selectedTab}-${simulations.length > 0 && currentSimulation ? "active" : "empty"}-${activeHeight}x${activeWidth}`
                      }
                      listIndex={safeSimulationIndex}
                      stopScroll={isPaused}
                      ledColor={ledColor}
                      simulation={
                        isInternalStopsMode && simAnnouncementSlide
                          ? simAnnouncementSlide
                          : !isInternalStopsMode && simulations.length > 0 && currentSimulation
                            ? undefined
                            : ({
                                width: activeWidth,
                                height: activeHeight,
                                format: "single",
                                texts: {
                                  text: {
                                    text: "",
                                    language: "en",
                                    fontHeight: activeHeight,
                                    fontWeight: "Regular",
                                    position: "Center",
                                    scrollType: "Fixed",
                                    scrollSpeed: 4,
                                    bitmap: "",
                                    fontWidth: 0,
                                  },
                                },
                              } as unknown as Simulation)
                      }
                      onBitmapChange={
                        isInternalStopsMode
                          ? (bitmap) => {
                              setSimAnnouncementSlide((prev) => {
                                const currentText = (prev?.texts as any)?.text;
                                if (!prev || !currentText) return prev;
                                if (currentText.bitmap === bitmap) return prev;
                                return {
                                  ...prev,
                                  texts: {
                                    ...prev.texts,
                                    text: {
                                      ...currentText,
                                      bitmap,
                                      fontWidth: getBitmapColumns(bitmap),
                                    },
                                  },
                                };
                              });
                            }
                          : undefined
                      }
                    />
                  </div>
                </div>
              </RouteLedBezel>
              </div>
            </div>
          )}

          {/* ========================================================= */}
          {/* BOTTOM MULTI-COLUMN WORKSPACE                            */}
          {/* ========================================================= */}
          <div className="flex flex-col md:flex-row w-full overflow-y-auto md:overflow-hidden flex-1 min-h-0 bg-surface-sunken/60 p-2 sm:p-2 gap-2 sm:gap-2">
            {/* ------------------------------------------------------- */}
            {/* RAIL 0: BOARDS SELECTOR CARD                            */}
            {/* ------------------------------------------------------- */}
            <div className="flex flex-row md:flex-col flex-none w-full md:w-[88px] items-center justify-between rounded-xl border border-sidebar-border bg-sidebar text-sidebar-foreground shadow-surface px-3 md:px-0 py-2 md:py-3 gap-2 select-none overflow-x-auto md:overflow-x-hidden md:overflow-y-auto">
              <div className="flex flex-row md:flex-col items-center gap-1.5 md:gap-2 md:w-full md:px-2">
                <span className="hidden md:block text-[11px] font-semibold uppercase tracking-wider text-sidebar-foreground/60 mb-0.5">
                  Boards
                </span>
                {BOARD_ITEMS.map((item) => {
                  const isActive = selectedTab === item.id;
                  const count = boardSlideCounts[item.id];
                  const tooltipContent =
                    item.id === Tab.ROUTE_INFO
                      ? `Configure Route Info (${count} language${count === 1 ? "" : "s"})`
                      : `Switch to ${item.label} Signboard (${count} slide${count === 1 ? "" : "s"})`;
                  return (
                    <ActionTooltip
                      key={item.id}
                      content={tooltipContent}
                      side="right"
                    >
                      <button
                        type="button"
                        onClick={() => handleTabChange(item.id)}
                        className={cn(
                          "relative flex flex-col items-center justify-center min-w-[60px] md:w-full py-2 md:py-2.5 px-2 md:px-1 rounded-xl transition-all duration-150 cursor-pointer shrink-0",
                          isActive
                            ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-sm ring-1 ring-sidebar-primary/40"
                            : "bg-sidebar-accent/70 text-sidebar-foreground/85 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground border border-sidebar-border/70"
                        )}
                      >
                       
                        <span className="text-sm font-bold leading-none">{item.letter}</span>
                        <span className="text-[10px] font-semibold uppercase mt-1 leading-tight text-center">
                          {item.label}
                        </span>
                      </button>
                    </ActionTooltip>
                  );
                })}
              </div>

              <div className="text-xs font-mono text-sidebar-foreground/65 font-semibold tracking-wider shrink-0">
                V2.0
              </div>
            </div>

            {selectedTab === Tab.ROUTE_INFO ? (
              /* ------------------------------------------------------- */
              /* ROUTE INFO VIEW (Tab.ROUTE_INFO)                        */
              /* ------------------------------------------------------- */
              <div className="flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden">
                <div className={cn("min-h-0 flex-1 overflow-y-auto", isJourneyExpanded ? "md:overflow-hidden" : "lg:overflow-hidden")}>
                  <div className={cn(
                    "grid min-h-0 grid-cols-1 gap-2",
                    isJourneyExpanded ? "min-h-full md:h-full md:grid-rows-1" : "lg:h-full lg:grid-cols-3 lg:grid-rows-1",
                  )}>
                    {/* PANEL 1: ROUTE INFO */}
                    <Card hidden={isJourneyExpanded} className="flex flex-col lg:h-full min-h-0 gap-0 py-0">
                      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/80 bg-card px-4 py-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
                            <RouteIcon className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <CardTitle className="truncate text-sm font-semibold">Route Info</CardTitle>
                            <p className="truncate text-[11px] text-muted-foreground">
                              Numbering, origin, terminus &amp; via stops
                            </p>
                          </div>
                        </div>
                        <ActionTooltip
                          content="Swap source, destination & reverse via stops (Shortcut: R)"
                          side="bottom"
                        >
                          <Button
                            type="button"
                            size="xs"
                            variant={isReturn ? "primary" : "secondary"}
                            onClick={handleReturnRoute}
                            className="shrink-0"
                          >
                            <ArrowLeftRight data-icon="inline-start" />
                            {isReturn ? "Return" : "Reverse"}
                          </Button>
                        </ActionTooltip>
                      </CardHeader>

                      <CardContent className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3.5 p-4">
                        {/* Split Route Feature Tile */}
                        <div
                          className={cn(
                            "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition-colors",
                            isSplitRoute
                              ? "border-brand-border/75 bg-brand-subtle/40"
                              : "border-border/80 bg-surface-sunken/50"
                          )}
                        >
                          <div className="flex min-w-0 flex-col gap-0.5">
                            <label
                              htmlFor="split-route-switch"
                              className="text-xs font-semibold text-foreground cursor-pointer select-none"
                            >
                              Split Route Number
                            </label>
                            <span className="text-[11px] text-muted-foreground">
                              Display dual route identifiers (e.g. 101/102)
                            </span>
                          </div>
                          <Switch
                            id="split-route-switch"
                            size="sm"
                            checked={Boolean(isSplitRoute)}
                            onCheckedChange={handleToggleSplitRoute}
                          />
                        </div>

                        {/* Route Identity Card */}
                        <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
                          <div className="flex items-center gap-2 border-b border-border/70 pb-2">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                              <RouteIcon className="size-3.5" />
                            </span>
                            <span className="text-xs font-semibold text-foreground">
                              Route Identity
                            </span>
                          </div>

                          {/* Route Number + Separator Row */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start">
                            <div className="sm:col-span-8">
                              {!isSplitRoute ? (
                                <Field>
                                  <FieldLabel className="text-xs font-semibold">
                                    Route No <span className="text-destructive">*</span>
                                  </FieldLabel>
                                  <Input
                                    placeholder="e.g. 335-E"
                                    className="bg-card font-mono font-semibold"
                                    {...register("route_number", {
                                      onChange: () => formState.errors.route_number && clearErrors("route_number"),
                                    })}
                                  />
                                  {formState.errors.route_number && (
                                    <FieldError>
                                      {formState.errors.route_number.message as string}
                                    </FieldError>
                                  )}
                                </Field>
                              ) : (
                                <div className="grid grid-cols-2 gap-2.5">
                                  <Field>
                                    <FieldLabel className="text-xs font-semibold">
                                      Route #1 <span className="text-destructive">*</span>
                                    </FieldLabel>
                                    <Input
                                      placeholder="e.g. 101"
                                      maxLength={PAS_ROUTE_HALF_MAX}
                                      className="bg-card font-mono font-semibold"
                                      {...register("route_number_1", {
                                        onChange: () =>
                                          formState.errors.route_number && clearErrors("route_number"),
                                      })}
                                    />
                                  </Field>
                                  <Field>
                                    <FieldLabel className="text-xs font-semibold">
                                      Route #2 <span className="text-destructive">*</span>
                                    </FieldLabel>
                                    <Input
                                      placeholder="e.g. 102"
                                      maxLength={PAS_ROUTE_HALF_MAX}
                                      className="bg-card font-mono font-semibold"
                                      {...register("route_number_2", {
                                        onChange: () =>
                                          formState.errors.route_number && clearErrors("route_number"),
                                      })}
                                    />
                                  </Field>
                                  {formState.errors.route_number && (
                                    <FieldError className="col-span-2">
                                      {formState.errors.route_number.message as string}
                                    </FieldError>
                                  )}
                                </div>
                              )}
                            </div>

                            {/* Route Separator */}
                            <Field className="sm:col-span-4">
                              <FieldLabel className="text-xs font-semibold">Separator</FieldLabel>
                              <Select
                                value={separation || "-"}
                                onValueChange={(val) => {
                                  if (val) setValue("separation", val, { shouldDirty: true });
                                }}
                                items={separatorItems}
                              >
                                <SelectTrigger className="w-full bg-card" aria-label="Route Separator">
                                  <SelectValue placeholder="Select separator..." />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {separatorItems.map((opt) => (
                                      <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </Field>
                          </div>
                        </div>

                        {/* Origin & Terminus Card */}
                        <div className="flex flex-col gap-3 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
                          <div className="flex items-center gap-2 border-b border-border/70 pb-2">
                            <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-success/35 bg-success-subtle text-success-subtle-foreground">
                              <Navigation className="size-3.5" />
                            </span>
                            <span className="text-xs font-semibold text-foreground">
                              Origin &amp; Terminus
                            </span>
                          </div>

                          {/* Source Stop Picker */}
                          <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                <Badge variant="success" className="h-4 px-1.5 text-[10px]">
                                  Origin
                                </Badge>
                                <span>Source</span>
                              </label>
                              <div className="flex items-center gap-1.5">
                                {sourceVal && (
                                  <Button
                                    type="button"
                                    variant="destructive"
                                    size="xs"
                                    onClick={() => setValue("source", "", { shouldDirty: true })}
                                    title="Clear stop selection"
                                  >
                                    <X data-icon="inline-start" /> Clear
                                  </Button>
                                )}
                                {canSelectStops && depotStops.length > 0 && (
                                  <Button
                                    type="button"
                                    variant="neutral"
                                    size="xs"
                                    onClick={() =>
                                      setSourceInputMode((prev) => (prev === "select" ? "manual" : "select"))
                                    }
                                    className="text-muted-foreground hover:text-foreground"
                                  >
                                    {sourceInputMode === "select" ? (
                                      <>
                                        <Pencil data-icon="inline-start" /> Custom
                                      </>
                                    ) : (
                                      <>
                                        <ListFilter data-icon="inline-start" /> Catalog
                                      </>
                                    )}
                                  </Button>
                                )}
                              </div>
                            </div>
                            {sourceInputMode === "select" && canSelectStops && depotStops.length > 0 ? (
                              <Select
                                value={sourceVal ? sourceVal : null}
                                onValueChange={(val) => {
                                  setValue("source", val || "", { shouldDirty: true });
                                }}
                                items={sourceSelectItems}
                              >
                                <SelectTrigger className="w-full bg-card" aria-label="Source stop">
                                  <SelectValue placeholder="Select origin stop..." />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {sourceSelectItems.map((opt) => (
                                      <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                placeholder="e.g. KEMPEGOWDA BS"
                                className="bg-card font-medium"
                                {...register("source")}
                              />
                            )}
                          </div>

                          {/* Destination Stop Picker */}
                          <div className="flex flex-col gap-1.5 border-t border-border/60 pt-2.5">
                            <div className="flex items-center justify-between">
                              <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                                <Badge variant="destructive" className="h-4 px-1.5 text-[10px]">
                                  Terminus
                                </Badge>
                                <span>Destination</span>
                              </label>
                              <div className="flex items-center gap-1.5">
                                {destVal && (
                                  <Button
                                    type="button"
                                    variant="destructive"
                                    size="xs"
                                    onClick={() => setValue("destination", "", { shouldDirty: true })}
                                    title="Clear stop selection"
                                  >
                                    <X data-icon="inline-start" /> Clear
                                  </Button>
                                )}
                                {canSelectStops && depotStops.length > 0 && (
                                  <Button
                                    type="button"
                                    variant="neutral"
                                    size="xs"
                                    onClick={() =>
                                      setDestInputMode((prev) => (prev === "select" ? "manual" : "select"))
                                    }
                                    className="text-muted-foreground hover:text-foreground"
                                  >
                                    {destInputMode === "select" ? (
                                      <>
                                        <Pencil data-icon="inline-start" /> Custom
                                      </>
                                    ) : (
                                      <>
                                        <ListFilter data-icon="inline-start" /> Catalog
                                      </>
                                    )}
                                  </Button>
                                )}
                              </div>
                            </div>
                            {destInputMode === "select" && canSelectStops && depotStops.length > 0 ? (
                              <Select
                                value={destVal ? destVal : null}
                                onValueChange={(val) => {
                                  setValue("destination", val || "", { shouldDirty: true });
                                }}
                                items={destSelectItems}
                              >
                                <SelectTrigger className="w-full bg-card" aria-label="Destination stop">
                                  <SelectValue placeholder="Select terminus stop..." />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {destSelectItems.map((opt) => (
                                      <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            ) : (
                              <Input
                                placeholder="e.g. KADUGODI BS"
                                className="bg-card font-medium"
                                {...register("destination")}
                              />
                            )}
                          </div>
                        </div>

                        {/* Via (Waypoints) Card */}
                        <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
                          <div className="flex items-center justify-between border-b border-border/70 pb-2">
                            <label className="text-xs font-semibold text-foreground flex items-center gap-2">
                              <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-info/35 bg-info-subtle text-info-subtle-foreground">
                                <MapPin className="size-3.5" />
                              </span>
                              <span>Via Waypoints</span>
                              {viaStops.length > 0 && (
                                <Badge variant="brand" className="h-4 px-1.5 font-mono text-[10px] tabular-nums">
                                  {viaStops.length}
                                </Badge>
                              )}
                            </label>
                            {canSelectStops && depotStops.length > 0 && (
                              <Button
                                type="button"
                                variant="neutral"
                                size="xs"
                                onClick={() =>
                                  setViaInputMode((prev) => (prev === "select" ? "manual" : "select"))
                                }
                                className="text-muted-foreground hover:text-foreground"
                              >
                                {viaInputMode === "select" ? (
                                  <>
                                    <Pencil className="size-3" data-icon="inline-start" /> Custom
                                  </>
                                ) : (
                                  <>
                                    <ListFilter className="size-3" data-icon="inline-start" /> Catalog
                                  </>
                                )}
                              </Button>
                            )}
                          </div>

                          {/* Via Adder: Dropdown or Manual */}
                          {viaInputMode === "select" && canSelectStops && depotStops.length > 0 ? (
                            <div className="flex items-center gap-1.5">
                              <Select
                                value={selectedViaPickerId || null}
                                onValueChange={(val) => {
                                  if (val) handleAddViaFromSelect(val);
                                }}
                                items={viaSelectItems}
                              >
                                <SelectTrigger className="w-full" aria-label="Add via stop">
                                  <SelectValue
                                    placeholder={
                                      availableViaStops.length > 0
                                        ? "+ Add via from catalog..."
                                        : "All catalog stops selected"
                                    }
                                  />
                                </SelectTrigger>
                                <SelectContent>
                                  {viaSelectItems.length === 0 ? (
                                    <div className="p-2 text-center text-xs text-muted-foreground">
                                      No remaining catalog stops
                                    </div>
                                  ) : (
                                    <SelectGroup>
                                      {viaSelectItems.map((opt) => (
                                        <SelectItem key={opt.value} value={opt.value}>
                                          {opt.label}
                                        </SelectItem>
                                      ))}
                                    </SelectGroup>
                                  )}
                                </SelectContent>
                              </Select>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <Input
                                placeholder="Type via stop name..."
                                value={customViaInput}
                                onChange={(e) => setCustomViaInput(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleAddCustomVia();
                                  }
                                }}
                                className="flex-1"
                              />
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={handleAddCustomVia}
                                disabled={!customViaInput.trim()}
                              >
                                <Plus data-icon="inline-start" /> Add
                              </Button>
                            </div>
                          )}

                          {/* Reorderable Via List */}
                          <div className="flex flex-col gap-1.5 pr-0.5">
                            {viaStops.length === 0 ? (
                              <div className="rounded-md border border-dashed border-border/70 py-3 text-center text-xs text-muted-foreground">
                                Direct route (no intermediate via stops)
                              </div>
                            ) : (
                              viaStops.map((via, idx) => {
                                const isDragged = draggedViaIdx === idx;
                                const isDragOver = dragOverViaIdx === idx;
                                return (
                                  <div
                                    key={via.id || idx}
                                    draggable={editingViaIdx === null}
                                    onDragStart={() => handleViaDragStart(idx)}
                                    onDragOver={(e) => handleViaDragOver(e, idx)}
                                    onDrop={() => handleViaDrop(idx)}
                                    className={cn(
                                      "flex items-center justify-between gap-1.5 rounded-xl border p-2.5 text-xs shadow-2xs transition-colors",
                                      isDragOver
                                        ? "border-primary bg-brand-subtle/40"
                                        : isDragged
                                        ? "opacity-40 border-dashed border-muted-foreground bg-muted"
                                        : "border-border/80 bg-card hover:border-brand-border/70"
                                    )}
                                  >
                                    {editingViaIdx === idx ? (
                                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                        <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-brand-text shrink-0 tabular-nums">
                                          {idx + 1}
                                        </span>
                                        <Input
                                          value={editingViaName}
                                          onChange={(e) => setEditingViaName(e.target.value)}
                                          onKeyDown={(e) => {
                                            if (e.key === "Enter") {
                                              e.preventDefault();
                                              handleSaveEditVia(idx);
                                            } else if (e.key === "Escape") {
                                              handleCancelEditVia();
                                            }
                                          }}
                                          autoFocus
                                          className="h-(--control-height-sm) text-xs px-2 flex-1"
                                          placeholder="Edit waypoint name..."
                                        />
                                        <Button
                                          type="button"
                                          variant="secondary"
                                          size="icon-xs"
                                          onClick={() => handleSaveEditVia(idx)}
                                          className="text-success hover:text-success hover:bg-success/10"
                                          aria-label="Save waypoint edit"
                                        >
                                          <Check className="size-3.5" />
                                        </Button>
                                        <Button
                                          type="button"
                                          variant="neutral"
                                          size="icon-xs"
                                          onClick={handleCancelEditVia}
                                          aria-label="Cancel waypoint edit"
                                        >
                                          <X className="size-3.5" />
                                        </Button>
                                      </div>
                                    ) : (
                                      <>
                                        <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                          <GripVertical className="size-3.5 text-muted-foreground/60 cursor-grab active:cursor-grabbing shrink-0" />
                                          <span className="flex size-5 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-brand-text shrink-0 tabular-nums">
                                            {idx + 1}
                                          </span>
                                          <div className="flex flex-col min-w-0">
                                            <span className="font-medium text-foreground truncate text-xs">
                                              {via.name}
                                            </span>
                                            {via.name_kn && (
                                              <span className="text-xs text-muted-foreground truncate">
                                                {via.name_kn}
                                              </span>
                                            )}
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-0.5 shrink-0">
                                          <Button
                                            type="button"
                                            variant="neutral"
                                            size="icon-xs"
                                            disabled={idx === 0}
                                            onClick={() => handleMoveVia(idx, "up")}
                                            aria-label={`Move waypoint ${via.name} up`}
                                          >
                                            <ChevronUp className="size-3.5" />
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="neutral"
                                            size="icon-xs"
                                            disabled={idx === viaStops.length - 1}
                                            onClick={() => handleMoveVia(idx, "down")}
                                            aria-label={`Move waypoint ${via.name} down`}
                                          >
                                            <ChevronDown className="size-3.5" />
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="neutral"
                                            size="icon-xs"
                                            onClick={() => handleStartEditVia(idx, via.name)}
                                            aria-label={`Edit waypoint ${via.name}`}
                                          >
                                            <Pencil className="size-3" />
                                          </Button>
                                          <Button
                                            type="button"
                                            variant="destructive"
                                            size="icon-xs"
                                            onClick={() => handleRemoveVia(idx)}
                                            aria-label={`Remove waypoint ${via.name}`}
                                          >
                                            <Trash2 className="size-3" />
                                          </Button>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>

                    {/* PANEL 2: JOURNEY FLOW */}
                    <Card role="region" aria-label="Journey Flow" className="flex min-h-0 min-w-0 flex-col gap-0 py-0">
                      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/80 bg-card px-4 py-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
                            <GitBranch className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <CardTitle className="truncate text-sm font-semibold">
                              Journey Flow
                            </CardTitle>
                            <p className="truncate text-[11px] text-muted-foreground">
                              Live route corridor &amp; stop sequence
                            </p>
                          </div>
                        </div>
                        <CardAction className="self-center">
                          <Button
                            type="button"
                            size="xs"
                            variant="secondary"
                            aria-expanded={isJourneyExpanded}
                            aria-controls="route-journey-flow"
                            onClick={() => setIsJourneyExpanded((expanded) => !expanded)}
                          >
                            {isJourneyExpanded ? (
                              <Minimize2 data-icon="inline-start" />
                            ) : (
                              <Maximize2 data-icon="inline-start" />
                            )}
                            {isJourneyExpanded ? "Collapse" : "Expand"}
                          </Button>
                        </CardAction>
                      </CardHeader>

                      <CardContent id="route-journey-flow" className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
                        <JourneyFlow
                          canUsePAS={canUsePAS}
                          expanded={isJourneyExpanded}
                          source={sourceVal}
                          destination={destVal}
                          waypoints={viaStops}
                          catalog={depotStops}
                          isReturn={Boolean(isReturn)}
                          pathScope={JSON.stringify([effectiveOrganizationId, effectiveDepotId, routeId])}
                          pathEdits={journeyPathEdits}
                          onPathEdit={(legKey, point) => {
                            setJourneyPathEdits((edits) => setJourneyPathPoint(edits, legKey, point));
                          }}
                        />
                      </CardContent>
                    </Card>

                    {/* PANEL 3: LANGUAGE SELECTION (SHADCN CHECKBOX CARDS) */}
                    <Card hidden={isJourneyExpanded} className="flex flex-col lg:h-full min-h-0 gap-0 py-0">
                      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/80 bg-card px-4 py-3">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
                            <Languages className="size-4" />
                          </span>
                          <div className="min-w-0">
                            <CardTitle className="truncate text-sm font-semibold">
                              Route Languages
                            </CardTitle>
                            <p className="truncate text-[11px] text-muted-foreground">
                              Display scripts &amp; PAS voice languages
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant={desiredLanguages.length > 0 ? "brand" : "destructive"}
                          className="shrink-0 font-mono tabular-nums"
                        >
                          {desiredLanguages.length} selected
                        </Badge>
                      </CardHeader>

                      <div className="border-b border-border/75 bg-card px-4 py-2.5">
                        <SearchInput
                          value={languageSearch}
                          onChange={setLanguageSearch}
                          placeholder="Filter languages by name or code..."
                          containerClassName="w-full"
                        />
                      </div>

                      <CardContent className="flex-1 min-h-0 overflow-y-auto p-4">
                        {filteredAvailableLanguages.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-border bg-surface-sunken/40 p-6 text-center text-xs text-muted-foreground">
                            No languages match &ldquo;{languageSearch}&rdquo;.
                          </div>
                        ) : (
                          <FieldGroup className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            {filteredAvailableLanguages.map((lang) => {
                              const isChecked = desiredLanguages.some(
                                (d) => d.toLowerCase() === lang.code.toLowerCase()
                              );
                              const inputId = `route-language-${lang.code}`;
                              return (
                                <FieldLabel
                                  key={lang.code}
                                  htmlFor={inputId}
                                  className={cn(
                                    "cursor-pointer rounded-xl border px-3 py-2.5 transition-colors",
                                    isChecked
                                      ? "border-brand-border bg-brand-subtle/45 shadow-2xs"
                                      : "border-border/80 bg-surface-sunken/45 hover:border-brand-border/60 hover:bg-surface-tinted/35"
                                  )}
                                >
                                  <Field orientation="horizontal">
                                    <Checkbox
                                      id={inputId}
                                      checked={isChecked}
                                      onCheckedChange={(checked) => {
                                        if (checked) {
                                          addDesiredLanguage(lang.code);
                                        } else {
                                          removeDesiredLanguage(lang.code);
                                        }
                                      }}
                                    />
                                    <FieldContent>
                                      <FieldTitle className="text-xs font-semibold">
                                        {lang.label}
                                      </FieldTitle>
                                      <FieldDescription className="text-[11px] font-mono uppercase">
                                        {lang.code}
                                      </FieldDescription>
                                    </FieldContent>
                                  </Field>
                                </FieldLabel>
                              );
                            })}
                          </FieldGroup>
                        )}
                      </CardContent>

                      <CardFooter className="justify-between gap-2 border-t border-border/80 bg-card px-4 py-2.5 text-xs">
                        {desiredLanguages.length === 0 ? (
                          <span className="text-xs text-destructive font-medium">
                            Select at least one language for slides and stop announcements.
                          </span>
                        ) : (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {desiredLanguages.map((code) => {
                              const label =
                                AVAILABLE_LANGUAGES.find(
                                  (l) => l.code.toLowerCase() === code.toLowerCase()
                                )?.label || code.toUpperCase();
                              return (
                                <Badge key={code} variant="brand" className="gap-1">
                                  <span>{label}</span>
                                  {desiredLanguages.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => removeDesiredLanguage(code)}
                                      aria-label={`Remove ${label}`}
                                      className="rounded-full hover:text-destructive"
                                    >
                                      <X className="size-3" />
                                    </button>
                                  )}
                                </Badge>
                              );
                            })}
                          </div>
                        )}
                      </CardFooter>
                    </Card>
                  </div>
                </div>
              </div>
            ) : (
              <>
                {(isInternalStopsMode || (visibleSimulations.length > 0 && currentSimulation)) && (
                  /* ------------------------------------------------------- */
                  /* COLUMN 2: CONTENT & SETTINGS CARD                       */
                  /* ------------------------------------------------------- */
                  <Card className="flex flex-col flex-none w-full md:w-[360px] lg:w-[430px] min-h-0 gap-0 py-0">
                    <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/80 bg-card px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
                          <SlidersHorizontal className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <CardTitle className="truncate text-sm font-semibold">
                            Content &amp; Settings
                          </CardTitle>
                          <p className="truncate text-[11px] text-muted-foreground">
                            {isInternalStopsMode
                              ? "Stop announcement text & rendering"
                              : "Slide text, typography & scroll"}
                          </p>
                        </div>
                      </div>
                    </CardHeader>

              {/* Content Body */}
              {isInternalStopsMode ? (
                <CardContent className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-4">
                  {(() => {
                    const activeStopLang =
                      selectedStopLangRecord?.language || simLanguage || desiredLanguages[0] || "en";
                    const {
                      editKey: activeStopTextKey,
                      hasCustomOverride: hasCustomStopText,
                      displayText: activeStopInputText,
                    } = getCombinedStopDisplayText(
                      selectedStopRecord,
                      selectedStopLangRecord,
                      simStage,
                      activeStopLang
                    );

                    return (
                      <>
                        {/* SECTION 1: TEXT CONTENT */}
                        <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
                          <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                                <MessageSquare className="size-3.5" />
                              </span>
                              <span className="text-xs font-semibold text-foreground">Text Content</span>
                              {simStage !== "none" && (
                                <Badge variant="info" className="text-[10px] capitalize">
                                  {simStage} + Stop
                                </Badge>
                              )}
                            </div>
                            <Badge variant="secondary" className="font-mono text-[10px] tabular-nums shrink-0">
                              {activeStopInputText.length} chars
                            </Badge>
                          </div>

                          {selectedStopRecord ? (
                            <>
                              <IMEInput
                                langCode={activeStopLang}
                                className="w-full text-xs font-medium"
                                value={activeStopInputText}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setStopsCustomTexts((prev) => ({
                                    ...prev,
                                    [activeStopTextKey]: val,
                                  }));
                                }}
                              />

                              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                <div className="flex-1 min-w-[140px]">
                                  {(() => {
                                    const isCurrentLangInGlobal = selectedLanguageItems.some(
                                      (l) => l.value.toLowerCase() === activeStopLang.toLowerCase()
                                    );
                                    const currentLangLabel =
                                      AVAILABLE_LANGUAGES.find(
                                        (l) => l.code.toLowerCase() === activeStopLang.toLowerCase()
                                      )?.label || activeStopLang.toUpperCase();
                                    return (
                                      <Select
                                        value={isCurrentLangInGlobal ? activeStopLang : null}
                                        onValueChange={(val) => {
                                          if (!val) return;
                                          setSimLanguage(val);
                                        }}
                                        items={selectedLanguageItems}
                                        disabled={selectedLanguageItems.length === 0}
                                      >
                                        <SelectTrigger className="w-full" aria-label="Stop Language">
                                          <SelectValue
                                            placeholder={
                                              selectedLanguageItems.length === 0
                                                ? "Select languages in Route Info"
                                                : !isCurrentLangInGlobal && activeStopLang
                                                ? `${currentLangLabel} (not in Route Info)`
                                                : "Select language..."
                                            }
                                          />
                                        </SelectTrigger>
                                        <SelectContent className="max-h-60">
                                          <SelectGroup>
                                            {selectedLanguageItems.map((l) => (
                                              <SelectItem key={l.value} value={l.value}>
                                                {l.label}
                                              </SelectItem>
                                            ))}
                                          </SelectGroup>
                                        </SelectContent>
                                      </Select>
                                    );
                                  })()}
                                </div>

                                <Popover open={showStopsAutoText} onOpenChange={setShowStopsAutoText}>
                                  <PopoverTrigger
                                    render={
                                      <Button
                                        type="button"
                                        variant={showStopsAutoText ? "primary" : "neutral"}
                                        size="sm"
                                        title="Auto-generate destination variations & translations"
                                      >
                                        <Sparkles className="size-3.5 text-warning" data-icon="inline-start" />
                                        Auto Translate
                                      </Button>
                                    }
                                  />
                                  <PopoverContent
                                    side="bottom"
                                    align="start"
                                    sideOffset={6}
                                    className="w-80 max-h-[420px] p-2 flex flex-col font-sans"
                                  >
                                    <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-border px-1">
                                      <span className="text-xs font-bold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                                        <Sparkles className="size-3.5 text-warning" />
                                        Auto-Text Suggestions
                                      </span>
                                      <Button
                                        type="button"
                                        variant="neutral"
                                        size="icon-xs"
                                        aria-label="Close stop suggestions"
                                        onClick={() => setShowStopsAutoText(false)}
                                      >
                                        <X className="size-3.5" />
                                      </Button>
                                    </div>
                                    <AutoTextGenerator
                                      variant="list"
                                      route={autoTextRoute}
                                      text={activeStopInputText}
                                      simulationFormat="single"
                                      simulationType="stop"
                                      fieldKey="text"
                                      targetLang={activeStopLang}
                                      onSelect={(value) => {
                                        setStopsCustomTexts((prev) => ({
                                          ...prev,
                                          [activeStopTextKey]: value,
                                        }));
                                        setShowStopsAutoText(false);
                                      }}
                                    />
                                  </PopoverContent>
                                </Popover>

                                {hasCustomStopText && (
                                  <ActionTooltip content="Reset stop text to auto-translated value" side="top">
                                    <Button
                                      type="button"
                                      variant="neutral"
                                      size="sm"
                                      onClick={() => {
                                        setStopsCustomTexts((prev) => {
                                          const next = { ...prev };
                                          delete next[activeStopTextKey];
                                          return next;
                                        });
                                      }}
                                    >
                                      <RotateCcw className="size-3.5" data-icon="inline-start" />
                                      Reset Auto
                                    </Button>
                                  </ActionTooltip>
                                )}
                              </div>
                            </>
                          ) : (
                            <p className="text-xs text-muted-foreground rounded-md border border-dashed border-border p-2.5">
                              Add or select stops in Route Info to customize stop text.
                            </p>
                          )}
                        </div>

                        {/* SIGNBOARD, TYPOGRAPHY & ADVANCED RENDERING */}
                        <TypographyAndScrollSettings
                          fontHeight={stopsFontHeight}
                          maxAllowedFontHeight={stopsBoardHeight}
                          onFontHeightChange={setStopsFontHeight}
                          fontWeight={stopsFontWeight}
                          onFontWeightChange={setStopsFontWeight}
                          position={stopsPosition}
                          onPositionChange={setStopsPosition}
                          scrollType={stopsScrollType}
                          onScrollTypeChange={setStopsScrollType}
                          scrollSpeed={stopsScrollSpeed}
                          onScrollSpeedChange={setStopsScrollSpeed}
                          vAlign={stopsVAlign}
                          onVAlignChange={setStopsVAlign}
                          autoFit={stopsAutoFit}
                          onAutoFitChange={setStopsAutoFit}
                          threshold={stopsThreshold}
                          onThresholdChange={setStopsThreshold}
                          spaceWidth={stopsSpaceWidth}
                          onSpaceWidthChange={setStopsSpaceWidth}
                          ariaPrefix="Stops "
                        />
                      </>
                    );
                  })()}
                </CardContent>
              ) : !currentSimulation ? null : (
                <div className="flex flex-col flex-1 min-h-0">
                  {/* Zone Sub-Tabs */}
                  {currentSimulation && currentFormat !== "single" && (
                    <div className="flex flex-none flex-wrap items-center gap-1.5 border-b border-border/80 bg-surface-sunken/60 w-full px-4 py-2.5">
                      {isSplitRoute ? (
                        <>
                          <ActionTooltip content="Switch to Route #1 zone editor" side="top">
                            <Button
                              type="button"
                              size="xs"
                              variant={activeTextZone === "routeNumber1" ? "primary" : "secondary"}
                              onClick={() => setUserTextZone("routeNumber1")}
                              className="truncate"
                            >
                              Route #1
                            </Button>
                          </ActionTooltip>
                          <ActionTooltip content="Switch to Route #2 zone editor" side="top">
                            <Button
                              type="button"
                              size="xs"
                              variant={activeTextZone === "routeNumber2" ? "primary" : "secondary"}
                              onClick={() => setUserTextZone("routeNumber2")}
                              className="truncate"
                            >
                              Route #2
                            </Button>
                          </ActionTooltip>
                        </>
                      ) : (
                        <ActionTooltip content="Switch to Route Number zone editor" side="top">
                          <Button
                            type="button"
                            size="xs"
                            variant={activeTextZone === "routeNumber" ? "primary" : "secondary"}
                            onClick={() => setUserTextZone("routeNumber")}
                            className="truncate"
                          >
                            Route No
                          </Button>
                        </ActionTooltip>
                      )}

                      {currentFormat === "two" && (
                        <ActionTooltip content="Switch to Destination Text zone editor" side="top">
                          <Button
                            type="button"
                            size="xs"
                            variant={activeTextZone === "text" ? "primary" : "secondary"}
                            onClick={() => setUserTextZone("text")}
                            className="truncate"
                          >
                            Text
                          </Button>
                        </ActionTooltip>
                      )}

                      {currentFormat === "three" && (
                        <>
                          <ActionTooltip content="Switch to Upper Line zone editor" side="top">
                            <Button
                              type="button"
                              size="xs"
                              variant={activeTextZone === "upperHalfText" ? "primary" : "secondary"}
                              onClick={() => setUserTextZone("upperHalfText")}
                              className="truncate"
                            >
                              Upper Line
                            </Button>
                          </ActionTooltip>
                          <ActionTooltip content="Switch to Lower Line zone editor" side="top">
                            <Button
                              type="button"
                              size="xs"
                              variant={activeTextZone === "lowerHalfText" ? "primary" : "secondary"}
                              onClick={() => setUserTextZone("lowerHalfText")}
                              className="truncate"
                            >
                              Lower Line
                            </Button>
                          </ActionTooltip>
                        </>
                      )}
                    </div>
                  )}

                  <CardContent className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-4">
                    {/* SECTION 1: TEXT CONTENT */}
                    <div className="flex flex-col gap-2.5 rounded-xl border border-border/80 bg-surface-sunken/50 p-3.5">
                      <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                            <MessageSquare className="size-3.5" />
                          </span>
                          <span className="text-xs font-semibold text-foreground">Text Content</span>
                        </div>
                        <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                          {currentText.length} chars
                        </Badge>
                      </div>

                      <Controller
                        name={`${pathBase}.text` as any}
                        control={control}
                        render={({ field }) => (
                          <IMEInput
                            langCode={currentLanguage}
                            className="w-full text-xs font-medium"
                            {...field}
                          />
                        )}
                      />

                      {/* Quick tools row (Language | Auto Text | Add Icon) */}
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <div className="flex-1 min-w-[140px]">
                          {(() => {
                            const isCurrentLangInGlobal = selectedLanguageItems.some(
                              (l) => l.value.toLowerCase() === currentLanguage.toLowerCase()
                            );
                            const currentLangLabel =
                              AVAILABLE_LANGUAGES.find(
                                (l) => l.code.toLowerCase() === currentLanguage.toLowerCase()
                              )?.label || currentLanguage.toUpperCase();
                            return (
                              <Select
                                value={isCurrentLangInGlobal ? currentLanguage : null}
                                onValueChange={(val) => {
                                  if (!val) return;
                                  const nextHeight = Math.min(
                                    getDefaultFontHeightForLanguage(val, activeTextZoneKey),
                                    maxAllowedFontHeight
                                  );
                                  setValue(`${pathBase}.fontHeight` as any, nextHeight, { shouldDirty: true });
                                  setValue(`${pathBase}.language` as any, val, { shouldDirty: true });
                                }}
                                items={selectedLanguageItems}
                                disabled={selectedLanguageItems.length === 0}
                              >
                                <SelectTrigger className="w-full" aria-label="Zone Language">
                                  <SelectValue
                                    placeholder={
                                      selectedLanguageItems.length === 0
                                        ? "Select languages in Route Info"
                                        : !isCurrentLangInGlobal && currentLanguage
                                        ? `${currentLangLabel} (not in Route Info)`
                                        : "Select language..."
                                    }
                                  />
                                </SelectTrigger>
                                <SelectContent className="max-h-60">
                                  <SelectGroup>
                                    {selectedLanguageItems.map((l) => (
                                      <SelectItem key={l.value} value={l.value}>
                                        {l.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            );
                          })()}
                        </div>

                        <Popover open={showAutoText} onOpenChange={setShowAutoText}>
                          <PopoverTrigger
                            render={
                              <Button
                                type="button"
                                variant={showAutoText ? "primary" : "neutral"}
                                size="sm"
                                title="Auto-generate destination variations & translations"
                              >
                                <Sparkles className="size-3.5 text-warning" data-icon="inline-start" />
                                Auto Translate
                              </Button>
                            }
                          />
                          <PopoverContent
                            side="bottom"
                            align="start"
                            sideOffset={6}
                            className="w-80 max-h-[420px] p-2 flex flex-col font-sans"
                          >
                            <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-border px-1">
                              <span className="text-xs font-bold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                                <Sparkles className="size-3.5 text-warning" />
                                Auto-Text Suggestions
                              </span>
                              <Button
                                type="button"
                                variant="neutral"
                                size="icon-xs"
                                aria-label="Close suggestions"
                                onClick={() => setShowAutoText(false)}
                              >
                                <X className="size-3.5" />
                              </Button>
                            </div>
                            <AutoTextGenerator
                              variant="list"
                              route={autoTextRoute}
                              text={currentText}
                              simulationFormat={currentFormat}
                              simulationType={currentSimulation.type}
                              fieldKey={activeTextZoneKey}
                              targetLang={currentLanguage}
                              onSelect={(value) => {
                                setValue(`${pathBase}.text` as any, value, { shouldDirty: true });
                                setShowAutoText(false);
                              }}
                            />
                          </PopoverContent>
                        </Popover>

                        {iconsAllowed && (
                          <ActionTooltip content="Select and insert transit symbol icon" side="top">
                            <Button
                              variant="neutral"
                              size="sm"
                              onClick={() => setIsIconPickerOpen(true)}
                            >
                              <Smile data-icon="inline-start" />
                              Add Icon
                            </Button>
                          </ActionTooltip>
                        )}
                      </div>

                      {/* Selected Icon Settings Panel */}
                      {currentIcon && (
                        <div className="flex items-center justify-between rounded-xl border border-brand-border/70 bg-brand-subtle/40 px-3 py-2 mt-1">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-card text-brand-text">
                              <span className="material-symbols-outlined text-base">
                                {currentIcon}
                              </span>
                            </span>
                            <span className="text-xs font-mono font-semibold text-foreground truncate max-w-[120px]">
                              {currentIcon}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5">
                            {iconsAllowed && (
                              <ActionTooltip content="Choose different icon symbol" side="top">
                                <Button
                                  variant="neutral"
                                  size="xs"
                                  onClick={() => setIsIconPickerOpen(true)}
                                >
                                  Change
                                </Button>
                              </ActionTooltip>
                            )}
                            <ActionTooltip content="Remove icon from slide" side="top">
                              <Button
                                variant="destructive"
                                size="icon-xs"
                                aria-label="Remove icon from slide"
                                onClick={() => setValue(`${pathBase}.icon` as any, "", { shouldDirty: true })}
                              >
                                <X className="size-3.5" />
                              </Button>
                            </ActionTooltip>
                          </div>
                        </div>
                      )}
                    </div>

                    {currentIcon && iconsAllowed && (
                      <div className="flex flex-col gap-2 border-t border-border/60 pt-2">
                        <SettingRow label="Icon Position">
                          <ToggleGroup
                            size="sm"
                            variant="outline"
                            spacing={2}
                            className="w-full flex"
                            value={[currentIconPos || "start"]}
                            onValueChange={(val) => {
                              if (val.length > 0) {
                                const pos = val[0] as "start" | "center" | "end";
                                setZoneField("iconPosition", pos);
                                setZoneField(
                                  "iconWordIndex",
                                  pos === "center" ? Math.max(1, Math.floor(wordsCount / 2)) : undefined
                                );
                              }
                            }}
                          >
                            <ActionTooltip content="Place icon before text" side="top">
                              <ToggleGroupItem value="start" aria-label="Place icon before text" className="flex-1 text-xs">
                                Start
                              </ToggleGroupItem>
                            </ActionTooltip>
                            <ActionTooltip content="Place icon between words" side="top">
                              <ToggleGroupItem value="center" aria-label="Place icon between words" className="flex-1 text-xs">
                                Middle
                              </ToggleGroupItem>
                            </ActionTooltip>
                            <ActionTooltip content="Place icon after text" side="top">
                              <ToggleGroupItem value="end" aria-label="Place icon after text" className="flex-1 text-xs">
                                End
                              </ToggleGroupItem>
                            </ActionTooltip>
                          </ToggleGroup>
                        </SettingRow>
                        {currentIconPos === "center" && (
                          <SettingRow label="After Word">
                            <ToggleGroup
                              size="sm"
                              variant="outline"
                              spacing={1}
                              className="w-full flex flex-wrap"
                              value={currentWordIndex !== undefined ? [String(currentWordIndex)] : []}
                              onValueChange={(val) => {
                                if (val.length > 0) setZoneField("iconWordIndex", Number(val[0]));
                              }}
                            >
                              {Array.from({ length: maxWordIndex }, (_, i) => {
                                const idx = i + 1;
                                const word = wordsList[i];
                                const item = (
                                  <ToggleGroupItem
                                    key={idx}
                                    value={String(idx)}
                                    aria-label={`After word ${idx}`}
                                    className="flex-1 min-w-[28px] text-xs px-1.5"
                                  >
                                    {idx}
                                  </ToggleGroupItem>
                                );
                                return word ? (
                                  <ActionTooltip key={idx} content={`After "${word}"`} side="top">
                                    {item}
                                  </ActionTooltip>
                                ) : (
                                  item
                                );
                              })}
                            </ToggleGroup>
                          </SettingRow>
                        )}
                        <SettingRow label="Icon Spacing">
                          <ToggleGroup
                            size="sm"
                            variant="outline"
                            spacing={2}
                            className="w-full flex"
                            value={currentIconSpacing !== undefined ? [String(currentIconSpacing)] : ["2"]}
                            onValueChange={(val) => {
                              if (val.length > 0) setZoneField("iconSpacing", Number(val[0]));
                            }}
                          >
                            {[0, 1, 2, 3, 4, 6].map((v) => (
                              <ToggleGroupItem
                                key={v}
                                value={String(v)}
                                aria-label={`Icon spacing ${v}`}
                                className="flex-1 text-xs"
                              >
                                {v}
                              </ToggleGroupItem>
                            ))}
                          </ToggleGroup>
                        </SettingRow>
                        <SettingRow label="Icon Width">
                          <ToggleGroup
                            size="sm"
                            variant="outline"
                            spacing={2}
                            className="w-full flex"
                            value={currentIconScale !== undefined ? [String(currentIconScale)] : ["1"]}
                            onValueChange={(val) => {
                              if (val.length > 0) setZoneField("iconWidthScale", Number(val[0]));
                            }}
                          >
                            {[0.75, 1, 1.25, 1.5, 2].map((v) => (
                              <ToggleGroupItem
                                key={v}
                                value={String(v)}
                                aria-label={`Icon width scale ${v}x`}
                                className="flex-1 text-xs px-1"
                              >
                                {v}×
                              </ToggleGroupItem>
                            ))}
                          </ToggleGroup>
                        </SettingRow>
                      </div>
                    )}

                    {/* Material Symbol Picker Modal */}
                    <MaterialSymbolPicker
                      open={isIconPickerOpen}
                      onOpenChange={setIsIconPickerOpen}
                      selectedIcon={watch(`${pathBase}.icon` as any) || ""}
                      onSelectIcon={(iconName) =>
                        setValue(`${pathBase}.icon` as any, iconName, { shouldDirty: true })
                      }
                    />

                    {/* SIGNBOARD, TYPOGRAPHY & ADVANCED RENDERING */}
                    <TypographyAndScrollSettings
                      fontHeight={currentFontHeight}
                      maxAllowedFontHeight={maxAllowedFontHeight}
                      onFontHeightChange={(val) => setZoneField("fontHeight", val)}
                      fontWeight={currentWeight}
                      onFontWeightChange={(val) => setZoneField("fontWeight", val)}
                      position={currentPosition}
                      onPositionChange={(val) => setZoneField("position", val)}
                      scrollType={currentScrollType}
                      onScrollTypeChange={(val) => setZoneField("scrollType", val)}
                      scrollSpeed={currentSpeed}
                      onScrollSpeedChange={(val) => setZoneField("scrollSpeed", val)}
                      vAlign={watchZoneField("vAlign") as "Top" | "Center" | "Bottom" | undefined}
                      onVAlignChange={(val) => setZoneField("vAlign", val)}
                      autoFit={watchZoneField("autoFit") as boolean | undefined}
                      onAutoFitChange={(val) => setZoneField("autoFit", val)}
                      threshold={watchZoneField("threshold")}
                      onThresholdChange={(val) => setZoneField("threshold", val)}
                      spaceWidth={watchZoneField("spaceWidth")}
                      onSpaceWidthChange={(val) => setZoneField("spaceWidth", val)}
                      extraTypographyContent={
                        selectedTab !== Tab.INTERNAL ? (
                          <SettingRow label="Change Slide Format">
                            <ToggleGroup
                              size="sm"
                              variant="outline"
                              spacing={2}
                              className="w-full flex"
                              value={[currentFormat]}
                              onValueChange={(val) => {
                                if (val.length > 0) handleFormatChange(val[0] as SimulationFormat);
                              }}
                            >
                              <ActionTooltip content="Single line text" side="top">
                                <ToggleGroupItem value="single" aria-label="Single line" className="flex-1 text-xs">
                                  Single
                                </ToggleGroupItem>
                              </ActionTooltip>
                              <ActionTooltip content="Route number + text" side="top">
                                <ToggleGroupItem value="two" aria-label="Two line" className="flex-1 text-xs">
                                  Two Line
                                </ToggleGroupItem>
                              </ActionTooltip>
                              <ActionTooltip content="Route number + upper & lower lines" side="top">
                                <ToggleGroupItem value="three" aria-label="Three line" className="flex-1 text-xs">
                                  Three Line
                                </ToggleGroupItem>
                              </ActionTooltip>
                            </ToggleGroup>
                          </SettingRow>
                        ) : undefined
                      }
                    />

                    {/* SLIDE ANNOUNCEMENT AUDIO (Tab.INTERNAL, gated by PAS module) */}
                    {canUsePAS &&
                      selectedTab === Tab.INTERNAL &&
                      currentSimulation &&
                      (currentSimulation.type === "slogan" || currentJourneyMessage) && (
                        <SloganAudioStudioPanel
                          key={`slogan-audio-${safeSimulationIndex}`}
                          messageLabel={
                            currentJourneyMessage
                              ? JOURNEY_MESSAGE_LABELS[currentJourneyMessage]
                              : undefined
                          }
                          canUseTTS={canUseTTS}
                          canPickPremade={canUsePremadeAudios}
                          slideText={currentText}
                          slideLanguage={currentLanguage}
                          audioFileUrl={currentSimulation.audioFileUrl}
                          audioFileName={currentSimulation.audioFileName}
                          audioStoragePath={currentSimulation.audioStoragePath}
                          audioSource={currentSimulation.audioSource}
                          isPlayingAudio={Boolean(
                            currentSimulation.audioFileUrl &&
                              playingSlideAudioUrl === currentSimulation.audioFileUrl
                          )}
                          onTogglePlay={toggleSlideAudio}
                          onStopPlay={stopChainedAudio}
                          onAudioAttached={({ fileUrl, fileName, storagePath, source }) => {
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioFileUrl` as any, fileUrl, {
                              shouldDirty: true,
                            });
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioFileName` as any, fileName, {
                              shouldDirty: true,
                            });
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioStoragePath` as any, storagePath, {
                              shouldDirty: true,
                            });
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioSource` as any, source, {
                              shouldDirty: true,
                            });
                          }}
                          onAudioDeleted={() => {
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioFileUrl` as any, null, {
                              shouldDirty: true,
                            });
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioFileName` as any, null, {
                              shouldDirty: true,
                            });
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioStoragePath` as any, null, {
                              shouldDirty: true,
                            });
                            setValue(`${selectedTab}.${safeSimulationIndex}.audioSource` as any, null, {
                              shouldDirty: true,
                            });
                          }}
                          onOpenPremadePicker={() => setIsPremadePickerOpen(true)}
                        />
                      )}
                  </CardContent>
                </div>
              )}
            </Card>
                )}

            {/* ------------------------------------------------------- */}
            {/* COLUMN 3: SLIDES LOOP / IN BUS CONFIGURATION            */}
            {/* ------------------------------------------------------- */}
            <Card className="flex flex-col flex-1 min-w-0 min-h-0 gap-0 py-0">
              {/* IN BUS Sub-Tabs Bar */}
              {selectedTab === Tab.INTERNAL && (
                <div className="flex flex-none items-center justify-between gap-3 border-b border-border/80 bg-card px-4 py-2.5 overflow-x-auto">
                  <Tabs
                    value={internalSubTab}
                    onValueChange={(val) => {
                      if (!val) return;
                      const nextSub = val as InternalSubTab;
                      setInternalSubTab(nextSub);
                      setIsCycling(false);
                      if (nextSub !== "stops") {
                        const list: Simulation[] = getValues(Tab.INTERNAL as any) || [];
                        const firstMatch =
                          nextSub === "journey_messages"
                            ? JOURNEY_MESSAGE_TYPES.map((type) =>
                                list.findIndex((s) => getJourneyMessageType(s) === type)
                              ).find((idx) => idx >= 0) ?? -1
                            : list.findIndex((s) => matchesInternalSubTab(s, nextSub));
                        setSelectedSimulationIndex(firstMatch);
                      }
                    }}
                  >
                    <TabsList>
                      {visibleInternalSubTabs.map((sub) => {
                        const SubIcon = sub.icon;
                        const subCount =
                          sub.id === "stops"
                            ? stopsRecords.length
                            : internalSubTabCounts[sub.id];
                        return (
                          <TabsTrigger key={sub.id} value={sub.id}>
                            <SubIcon className="size-3.5" data-icon="inline-start" />
                            <span>{sub.label}</span>
                            {subCount > 0 && (
                              <Badge
                                variant={internalSubTab === sub.id ? "brand" : "secondary"}
                                className="ml-0.5 h-4 min-w-4 px-1 text-[10px] font-mono tabular-nums"
                              >
                                {subCount}
                              </Badge>
                            )}
                          </TabsTrigger>
                        );
                      })}
                    </TabsList>
                  </Tabs>
                </div>
              )}

              {/* Header */}
              <CardHeader className="flex shrink-0 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/80 bg-card px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/80 bg-brand-subtle text-brand-subtle-foreground shadow-2xs">
                    {isInternalStopsMode ? (
                      <MapPin className="size-4" />
                    ) : (
                      <Layers className="size-4" />
                    )}
                  </span>
                  <div className="flex min-w-0 items-center gap-2">
                    <CardTitle className="truncate text-sm font-semibold">
                      {isInternalStopsMode ? "Stops & Announcements" : "Simulations"}
                    </CardTitle>
                    <Badge variant="brand" className="font-mono tabular-nums">
                      {isInternalStopsMode ? stopsRecords.length : visibleSimulations.length}
                    </Badge>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  {isInternalStopsMode ? (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-medium text-muted-foreground">Stage</span>
                      <ToggleGroup
                        size="sm"
                        variant="outline"
                        spacing={1}
                        value={[simStage]}
                        onValueChange={(val) => {
                          if (val.length > 0) {
                            setSimStage(val[0] as "none" | "current" | "next" | "arriving");
                          }
                        }}
                      >
                        <ToggleGroupItem value="none">None</ToggleGroupItem>
                        <ToggleGroupItem value="current">Current</ToggleGroupItem>
                        <ToggleGroupItem value="next">Next</ToggleGroupItem>
                        <ToggleGroupItem value="arriving">Arriving</ToggleGroupItem>
                      </ToggleGroup>

                      {(playbackPhase !== "idle" || playingSlideAudioUrl) && (
                        <Button
                          type="button"
                          variant="neutral"
                          size="sm"
                          onClick={stopChainedAudio}
                        >
                          <Square className="size-3 fill-current" data-icon="inline-start" /> Stop Audio
                        </Button>
                      )}
                    </div>
                  ) : (
                    <ActionTooltip
                      content={
                        isCycling
                          ? "Stop the automatic slide preview"
                          : "Preview the loop: the LED board steps through each slide automatically (3.5s per slide)"
                      }
                      side="bottom"
                    >
                      <Button
                        variant={isCycling ? "primary" : "neutral"}
                        size="sm"
                        disabled={!isCycling && visibleSimulations.length <= 1}
                        onClick={() => setIsCycling(!isCycling)}
                      >
                        {isCycling ? (
                          <Pause className="size-3.5" data-icon="inline-start" />
                        ) : (
                          <Play className="size-3.5" data-icon="inline-start" />
                        )}
                        {isCycling ? "Stop" : "Auto Play"}
                      </Button>
                    </ActionTooltip>
                  )}

                  {/* Add Slide Dropdown (Welcome / Journey End has its own add buttons) */}
                  {!isInternalStopsMode && !isJourneyMessagesMode && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button type="button" size="sm" title="Add a new slide to this signboard loop">
                            <Plus className="size-3.5" data-icon="inline-start" /> Add Simulation
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end" className="min-w-[200px]">
                        <DropdownMenuGroup>
                          {(selectedTab !== Tab.INTERNAL || internalSubTab === "route") && (
                            <>
                              <DropdownMenuItem onClick={() => handleAddSlide("single", "route")}>
                                <Layers className="size-3.5 text-brand-text" />
                                <span>Single-Line</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleAddSlide("two", "route")}>
                                <Columns className="size-3.5 text-brand-text" />
                                <span>Two-Line</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => handleAddSlide("three", "route")}>
                                <Layers className="size-3.5 text-brand-text" />
                                <span>Three-Line</span>
                              </DropdownMenuItem>
                              {selectedTab !== Tab.INTERNAL && <DropdownMenuSeparator />}
                            </>
                          )}
                          {(selectedTab !== Tab.INTERNAL || internalSubTab === "announcements") && (
                            <DropdownMenuItem onClick={() => handleAddSlide("single", "slogan")}>
                              <Mic className="size-3.5 text-warning" />
                              <span>Slogan / Announcement</span>
                            </DropdownMenuItem>
                          )}
                          {(selectedTab !== Tab.INTERNAL || internalSubTab === "special_messages") && (
                            <DropdownMenuItem onClick={() => handleAddSlide("single", "special message")}>
                              <MessageSquare className="size-3.5 text-warning" />
                              <span>Special Message</span>
                            </DropdownMenuItem>
                          )}
                          {canUsePremadeAudios &&
                            selectedTab === Tab.INTERNAL &&
                            internalSubTab === "announcements" && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => setIsPremadePickerOpen(true)}>
                                  <FileAudio className="size-3.5 text-brand-text" />
                                  <span>Premade Audios</span>
                                </DropdownMenuItem>
                              </>
                            )}
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}

                  {/* Copy All Dropdown */}
                  {selectedTab !== Tab.INTERNAL && visibleSimulations.length > 0 && (
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button type="button" variant="secondary" size="sm" title="Copy all slides to another signboard display">
                            <Copy className="size-3.5" data-icon="inline-start" /> Copy To
                          </Button>
                        }
                      />
                      <DropdownMenuContent align="end" className="min-w-[170px]">
                        <DropdownMenuGroup>
                          <DropdownMenuLabel className="text-xs uppercase font-semibold text-muted-foreground">
                            Copy To
                          </DropdownMenuLabel>
                          {BOARD_ITEMS.filter(
                            (b) => isBoardSlidesTab(b.id) && b.id !== selectedTab
                          ).map((b) => (
                            <DropdownMenuItem key={b.id} onClick={() => handleCopyAllToBoard(b.id)}>
                              <span className="w-4 text-center font-bold text-xs text-foreground">
                                {b.letter}
                              </span>
                              <span>{b.label} DB</span>
                            </DropdownMenuItem>
                          ))}
                        </DropdownMenuGroup>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  )}

                  {!isInternalStopsMode && visibleSimulations.length > 0 && (
                    <ActionTooltip content="Delete all slides from current view" side="bottom">
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={handleClearAllSlides}
                        aria-label="Delete all slides from current view"
                      >
                        <Trash2 className="size-3.5" data-icon="inline-start" />
                        <span className="hidden sm:inline">Delete All</span>
                      </Button>
                    </ActionTooltip>
                  )}
                </div>
              </CardHeader>

              {/* Secondary Board & LED Preview Toolbar */}
              <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/80 bg-surface-sunken/70 px-4 py-2">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="brand" className="uppercase tracking-wide">
                      <Monitor data-icon="inline-start" />
                      {currentBoardItem.label} Board
                    </Badge>

                    {!isInternalStopsMode && visibleSimulations.length > 0 && (
                      <Badge variant="info" className="font-mono text-[10px] tabular-nums">
                        Slide {Math.max(1, visibleSimulations.findIndex((v) => v.index === safeSimulationIndex) + 1)} / {visibleSimulations.length}
                      </Badge>
                    )}
                    {isInternalStopsMode && stopsRecords.length > 0 && (
                      <Badge variant="info" className="font-mono text-[10px] tabular-nums">
                        {stopsRecords.length} Stops
                      </Badge>
                    )}
                  </div>

                  {/* Direct Board Height Selection */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      H
                    </span>
                    <ToggleGroup
                      size="sm"
                      variant="outline"
                      spacing={1}
                      aria-label={`${currentBoardItem.label} board height`}
                      value={[String(activeHeight)]}
                      onValueChange={(val) => {
                        if (val.length > 0)
                          handleHeightChange(Number(val[0]) as (typeof HEIGHT_OPTIONS)[number]);
                      }}
                      disabled={isInternalStopsMode ? false : simulations.length === 0}
                    >
                      {HEIGHT_OPTIONS.map((h) => (
                        <ToggleGroupItem
                          key={h}
                          value={String(h)}
                          aria-label={`Height ${h}`}
                          disabled={isInternalStopsMode ? false : simulations.length === 0}
                          className="h-7 min-w-8 px-2 font-mono text-[11px] tabular-nums"
                        >
                          {h}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>

                  {/* Direct Board Width Selection */}
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      W
                    </span>
                    <ToggleGroup
                      size="sm"
                      variant="outline"
                      spacing={1}
                      className="flex-wrap"
                      aria-label={`${currentBoardItem.label} board width`}
                      value={[String(activeWidth)]}
                      onValueChange={(val) => {
                        if (val.length > 0)
                          handleWidthChange(Number(val[0]) as (typeof WIDTH_OPTIONS)[number]);
                      }}
                      disabled={isInternalStopsMode ? false : simulations.length === 0}
                    >
                      {WIDTH_OPTIONS.map((w) => (
                        <ToggleGroupItem
                          key={w}
                          value={String(w)}
                          aria-label={`Width ${w}`}
                          disabled={isInternalStopsMode ? false : simulations.length === 0}
                          className="h-7 min-w-9 px-2 font-mono text-[11px] tabular-nums"
                        >
                          {w}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                  </div>
                </div>

                {/* Right: Scroll Pause & Zoom Controls */}
                <div className="flex items-center gap-1.5">
                  <ActionTooltip
                    content={isPaused ? "Resume LED scrolling animation" : "Freeze LED scrolling animation"}
                    side="bottom"
                  >
                    <Button
                      type="button"
                      variant={isPaused ? "primary" : "neutral"}
                      size="xs"
                      aria-pressed={isPaused}
                      onClick={() => setIsPaused((prev) => !prev)}
                    >
                      {isPaused ? (
                        <>
                          <Play data-icon="inline-start" />
                          Resume Scroll
                        </>
                      ) : (
                        <>
                          <Pause data-icon="inline-start" />
                          Pause Scroll
                        </>
                      )}
                    </Button>
                  </ActionTooltip>

                  <div className="flex items-center gap-1 rounded-lg border border-border bg-card px-1.5 py-0.5">
                    <Button
                      type="button"
                      variant="neutral"
                      size="icon-xs"
                      aria-label="Zoom out signboard preview"
                      disabled={zoom <= 40}
                      onClick={() => setManualZoom(Math.max(40, zoom - 15))}
                    >
                      <Minus className="size-3.5" />
                    </Button>
                    <span className="font-mono text-xs text-muted-foreground font-semibold flex items-center gap-1 min-w-[52px] justify-center tabular-nums select-none">
                      <Search className="size-3" /> {zoom}%
                    </span>
                    <Button
                      type="button"
                      variant="neutral"
                      size="icon-xs"
                      aria-label="Zoom in signboard preview"
                      disabled={zoom >= 175}
                      onClick={() => setManualZoom(Math.min(175, zoom + 15))}
                    >
                      <Plus className="size-3.5" />
                    </Button>
                    <ActionTooltip content="Reset display zoom to fit the available width" side="bottom">
                      <Button
                        type="button"
                        variant="neutral"
                        size="xs"
                        className="ml-0.5"
                        disabled={manualZoom === null}
                        onClick={() => setManualZoom(null)}
                      >
                        Fit
                      </Button>
                    </ActionTooltip>
                  </div>
                </div>
              </div>

              {/* List Area: Stops JSON List OR Filtered Slides Loop */}
              <CardContent className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3 p-4 pb-6">
                {isInternalStopsMode ? (
                  stopsRecords.length === 0 ? (
                    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card p-10 text-center gap-2">
                      <MapPin className="size-7 text-muted-foreground/50" />
                      <span className="text-sm font-semibold text-foreground">
                        No Stops Generated Yet
                      </span>
                      <span className="text-xs text-muted-foreground max-w-sm">
                        Select Source, Destination, or Via stops and at least one Route Language in Route Info to view stop languages, audio, and bitmaps.
                      </span>
                      <Button
                        type="button"
                        variant="neutral"
                        size="sm"
                        className="mt-1"
                        onClick={() => handleTabChange(Tab.ROUTE_INFO)}
                      >
                        Go to Route Info
                      </Button>
                    </div>
                  ) : (
                    <InternalStopsTimeline
                      stopsRecords={stopsRecords}
                      activeStopId={selectedStopRecord?.stopId}
                      activeLanguage={selectedStopLangRecord?.language}
                      playbackPhase={playbackPhase}
                      playingStopAnnouncementKey={playingStopAnnouncementKey}
                      playingSlideAudioUrl={playingSlideAudioUrl}
                      simStage={simStage}
                      onToggleStopAudio={toggleSlideAudio}
                      onPreviewStopLanguage={handlePreviewStopLanguage}
                    />
                  )
                ) : visibleSimulations.length === 0 && !isJourneyMessagesMode ? (
                  <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-brand-border/60 bg-surface-tinted/40 p-10 text-center gap-1.5">
                    <span className="font-semibold text-foreground text-sm">
                      No Simulations Added to{" "}
                      {selectedTab === Tab.INTERNAL
                        ? `${currentBoardItem.label} (${INTERNAL_SUB_TABS.find((t) => t.id === internalSubTab)?.label})`
                        : `${currentBoardItem.label} Board`}
                    </span>
                    <span className="text-xs text-muted-foreground max-w-sm">
                      Click &quot;+ Add Simulation&quot; above to create your first simulation on this board.
                    </span>
                  </div>
                ) : (
                  renderSlideGroups(({ sim, index }, visiblePos, groupSize) => {
                    const isSelected = index === safeSimulationIndex;
                    const format = sim.format || "two";
                    const simType = sim.type || "route";
                    const w = sim.width || activeWidth;
                    const h = sim.height || activeHeight;
                    const texts = (sim.texts || {}) as any;

                    const routeNumText = isSplitRoute
                      ? `${texts?.routeNumber1?.text || ""}/${texts?.routeNumber2?.text || ""}`
                      : texts?.sideText?.text ||
                        texts?.routeNumber?.text ||
                        routeNumber ||
                        "";
                    const destText = texts?.text?.text || "";
                    const singleText = texts?.text?.text || "";
                    const canChainToStop =
                      selectedTab === Tab.INTERNAL &&
                      (matchesInternalSubTab(sim, "announcements") ||
                        matchesInternalSubTab(sim, "special_messages"));
                    const chainedStage =
                      canChainToStop &&
                      (sim.chainAfterStopStage === "current" ||
                        sim.chainAfterStopStage === "next" ||
                        sim.chainAfterStopStage === "arriving")
                        ? sim.chainAfterStopStage
                        : "none";

                    return (
                      <div
                        key={`${selectedTab}_slide_${index}`}
                        onClick={() => setSelectedSimulationIndex(index)}
                        className={cn(
                          "flex shrink-0 flex-col overflow-hidden rounded-xl border cursor-pointer transition-all duration-150 shadow-2xs",
                          isSelected
                            ? "border-brand-border bg-card ring-2 ring-primary/20 shadow-surface"
                            : "border-border/85 bg-card hover:border-brand-border/70 hover:shadow-surface"
                        )}
                      >
                        {/* Slide Card Header */}
                        <div
                          className={cn(
                            "flex items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2.5",
                            isSelected
                              ? "bg-surface-tinted"
                              : "bg-muted"
                          )}
                        >
                          <div className="flex items-center gap-2 min-w-0 flex-wrap">
                            <span
                              className={cn(
                                "px-2 py-0.5 rounded-md font-mono font-bold text-xs tabular-nums",
                                isSelected
                                  ? "bg-primary text-primary-foreground shadow-2xs"
                                  : "border border-border bg-secondary text-secondary-foreground"
                              )}
                            >
                              #{visiblePos + 1}
                            </span>
                            <span className="text-xs font-semibold text-foreground capitalize">
                              {format === "two"
                                ? "Two Line"
                                : format === "three"
                                ? "Three Line"
                                : "Single Line"}
                            </span>
                            <Badge variant="outline" className="text-[10px] capitalize">
                              {simType}
                            </Badge>
                            <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                              {w}×{h}
                            </Badge>
                            {sim.audioFileUrl && (
                              <Badge variant="success" className="text-[10px]">
                                <Volume2 className="size-3" /> PAS Audio
                              </Badge>
                            )}
                            {chainedStage !== "none" && (
                              <Badge variant="info" className="text-[10px] capitalize">
                                After {chainedStage} stop
                              </Badge>
                            )}
                          </div>

                          {/* Reorder & Action Buttons */}
                          <div
                            className="flex items-center gap-1 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <ActionTooltip content="Move slide up in playback sequence" side="top">
                              <Button
                                variant="neutral"
                                size="icon-xs"
                                aria-label="Move slide up in playback sequence"
                                disabled={visiblePos === 0}
                                onClick={() => handleMoveSlide(index, "up")}
                              >
                                <ChevronUp className="size-3.5" />
                              </Button>
                            </ActionTooltip>
                            <ActionTooltip content="Move slide down in playback sequence" side="top">
                              <Button
                                variant="neutral"
                                size="icon-xs"
                                aria-label="Move slide down in playback sequence"
                                disabled={visiblePos === groupSize - 1}
                                onClick={() => handleMoveSlide(index, "down")}
                              >
                                <ChevronDown className="size-3.5" />
                              </Button>
                            </ActionTooltip>
                            {!isJourneyMessagesMode && (
                              <ActionTooltip content="Duplicate this slide" side="top">
                                <Button
                                  variant="secondary"
                                  size="icon-xs"
                                  aria-label="Duplicate this slide"
                                  onClick={() => handleDuplicateSlide(index)}
                                >
                                  <Copy className="size-3.5" />
                                </Button>
                              </ActionTooltip>
                            )}
                            <ActionTooltip content="Delete this slide from loop" side="top">
                              <Button
                                variant="destructive"
                                size="icon-xs"
                                aria-label="Delete this slide from loop"
                                onClick={() => handleRemoveSlide(index)}
                              >
                                <Trash2 className="size-3.5" />
                              </Button>
                            </ActionTooltip>
                          </div>
                        </div>

                        <div className="flex flex-col gap-2.5 p-3.5">
                        {/* Slide Card Body Zones */}
                        {format === "two" ? (
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                            <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Route Number Zone
                              </span>
                              <span className="truncate font-mono text-sm font-bold text-foreground">
                                {routeNumText || "—"}
                              </span>
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                                  {texts.sideText?.fontHeight || 14}px
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">
                                  {texts.sideText?.position || "Center"}
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">
                                  {texts.sideText?.scrollType || "Fixed"}
                                </Badge>
                              </div>
                            </div>

                            <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Destination Text Zone
                              </span>
                              <span className="truncate text-sm font-semibold text-foreground">
                                {destText || "—"}
                              </span>
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant="brand" className="font-mono uppercase text-[10px]">
                                  {(texts.text?.language || "en").toUpperCase()}
                                </Badge>
                                <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                                  {texts.text?.fontHeight || 14}px · {texts.text?.fontWeight || "Bold"}
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">
                                  {texts.text?.scrollType || "Right To Left"}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        ) : format === "single" ? (
                          <div className="flex flex-col gap-2">
                            <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                {isJourneyMessagesMode ? "Message Text" : "Destination Text Zone"}
                              </span>
                              <span className="truncate text-sm font-semibold text-foreground">
                                {singleText || "—"}
                              </span>
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant="brand" className="font-mono uppercase text-[10px]">
                                  {(texts.text?.language || "en").toUpperCase()}
                                </Badge>
                                <Badge variant="secondary" className="font-mono text-[10px] tabular-nums">
                                  {texts.text?.fontHeight || 14}px · {texts.text?.fontWeight || "Bold"}
                                </Badge>
                                <Badge variant="outline" className="text-[10px]">
                                  {texts.text?.scrollType || "Right To Left"}
                                </Badge>
                                <Badge variant="outline" className="font-mono text-[10px] tabular-nums">
                                  Speed {texts.text?.scrollSpeed ?? 4}
                                </Badge>
                              </div>
                            </div>

                            {sim.audioFileUrl && (
                              <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground font-mono">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="flex size-6 shrink-0 items-center justify-center rounded-md border border-success/35 bg-success-subtle text-success-subtle-foreground">
                                    <Volume2
                                      className={cn(
                                        "size-3.5",
                                        playingSlideAudioUrl === sim.audioFileUrl && "animate-pulse"
                                      )}
                                    />
                                  </span>
                                  <span className="truncate">
                                    PAS: {texts.text?.text} ({sim.audioFileName || "audio.mp3"})
                                  </span>
                                </div>
                                <Button
                                  type="button"
                                  size="xs"
                                  variant={playingSlideAudioUrl === sim.audioFileUrl ? "primary" : "secondary"}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleSlideAudio(sim.audioFileUrl);
                                  }}
                                  className="shrink-0 font-sans"
                                >
                                  {playingSlideAudioUrl === sim.audioFileUrl ? (
                                    <>
                                      <Square className="fill-current" data-icon="inline-start" />
                                      <span>Stop</span>
                                    </>
                                  ) : (
                                    <>
                                      <Play className="fill-current" data-icon="inline-start" />
                                      <span>Play</span>
                                    </>
                                  )}
                                </Button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                            <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-background p-3">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Route Zone
                              </span>
                              <span className="truncate font-mono text-sm font-bold text-foreground">
                                {routeNumText || "—"}
                              </span>
                            </div>
                            <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-background p-3">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Upper Line
                              </span>
                              <span className="truncate text-sm font-semibold text-foreground">
                                {texts.upperHalfText?.text || "—"}
                              </span>
                              <Badge variant="brand" className="font-mono uppercase text-[10px]">
                                {(texts.upperHalfText?.language || "en").toUpperCase()}
                              </Badge>
                            </div>
                            <div className="flex flex-col gap-1.5 rounded-xl border border-border bg-background p-3">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                Lower Line
                              </span>
                              <span className="truncate text-sm font-semibold text-foreground">
                                {texts.lowerHalfText?.text || "—"}
                              </span>
                              <Badge variant="brand" className="font-mono uppercase text-[10px]">
                                {(texts.lowerHalfText?.language || "en").toUpperCase()}
                              </Badge>
                            </div>
                          </div>
                        )}

                        {canChainToStop && (
                          <div
                            className={cn(
                              "flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors",
                              chainedStage !== "none"
                                ? "border-brand-border bg-surface-tinted"
                                : "border-border bg-background"
                            )}
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="text-xs font-medium text-foreground">
                              Chain after stop announcement
                            </span>
                            <Select
                              value={chainedStage}
                              items={CHAIN_STAGE_OPTIONS as unknown as { value: string; label: string }[]}
                              onValueChange={(val) => {
                                const nextStage =
                                  val === "current" || val === "next" || val === "arriving"
                                    ? val
                                    : undefined;
                                setValue(
                                  `internal.${index}.chainAfterStopStage` as any,
                                  nextStage,
                                  { shouldDirty: true },
                                );
                              }}
                            >
                              <SelectTrigger
                                size="sm"
                                className="w-44 bg-card"
                                aria-label="Chain after stop announcement"
                              >
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectGroup>
                                  {CHAIN_STAGE_OPTIONS.map((opt) => (
                                    <SelectItem key={opt.value} value={opt.value}>
                                      {opt.label}
                                    </SelectItem>
                                  ))}
                                </SelectGroup>
                              </SelectContent>
                            </Select>
                          </div>
                        )}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>
              </>
            )}
          </div>

          {/* Premade Audios Picker Modal (Tab.INTERNAL, gated by PAS & premade_audios feature) */}
          {canUsePremadeAudios && (
            <PremadeAudioPickerDialog
              open={isPremadePickerOpen}
              onOpenChange={setIsPremadePickerOpen}
              audios={premadeAudios}
              isLoading={isLoadingPremadeAudios}
              existingAudioUrls={(simulations || [])
                .map((s) => s.audioFileUrl)
                .filter((u): u is string => Boolean(u))}
              onAddPremadeAudio={handleAddPremadeSlide}
            />
          )}

          {/* Confirmation Dialog on Unsaved Exit */}
          <Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
            <DialogContent className="sm:max-w-[380px]">
              <DialogHeader>
                <DialogTitle>Unsaved Changes</DialogTitle>
                <DialogDescription>
                  You have unsaved changes. Are you sure you want to go back without saving?
                </DialogDescription>
              </DialogHeader>
              <div className="flex flex-col gap-2 w-full">
                <Button
                  variant="neutral"
                  onClick={() => setShowConfirmDialog(false)}
                >
                  Keep Editing
                </Button>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setShowConfirmDialog(false);
                    clearDesiredLanguages();
                    navigate(-1);
                  }}
                >
                  Go Back Without Saving
                </Button>
                <Button
                  onClick={() => {
                    setShowConfirmDialog(false);
                    handleSubmit(onSubmit)();
                  }}
                >
                  Save and Exit
                </Button>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </TooltipProvider>
    );
  }
);

RouteCreationLayout.displayName = "RouteCreationLayout";
export default RouteCreationLayout;
