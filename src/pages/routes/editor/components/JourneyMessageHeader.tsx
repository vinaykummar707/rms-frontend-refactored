import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { DoorMessagePosition } from "@/shared/types/routeConfigV2";
import {
  isJourneyMessageRequired,
  JOURNEY_MESSAGE_LABELS,
  type JourneyMessageType,
} from "@/shared/utils/journeyMessages";
import { DoorOpen, Flag, Hand, Plus } from "lucide-react";

const HINTS: Record<JourneyMessageType, string> = {
  welcome: "Played when the trip starts",
  "journey end": "Played at the last stop",
  "door side": "Optional, played with every current stop announcement",
};

const ICONS = { welcome: Hand, "journey end": Flag, "door side": DoorOpen } as const;

const DOOR_POSITION_OPTIONS: Array<{ value: DoorMessagePosition; label: string }> = [
  { value: "before", label: "Before current stop" },
  { value: "after", label: "After current stop" },
];

export interface JourneyMessageHeaderProps {
  type: JourneyMessageType;
  hasMessage: boolean;
  /** Route languages that have no slide for this message yet. */
  freeLanguages: ReadonlyArray<{ value: string; label: string }>;
  onAddLanguage: (language: string) => void;
  /** Door side only, once it has a slide. */
  doorPosition?: DoorMessagePosition;
  onDoorPositionChange?: (position: DoorMessagePosition) => void;
}

export function JourneyMessageHeader({
  type,
  hasMessage,
  freeLanguages,
  onAddLanguage,
  doorPosition,
  onDoorPositionChange,
}: JourneyMessageHeaderProps) {
  const label = JOURNEY_MESSAGE_LABELS[type];
  const Icon = ICONS[type];

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-2 not-first:mt-3">
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0 text-brand-text" />
        <span className="text-sm font-semibold text-foreground">{label}</span>
        {!hasMessage && isJourneyMessageRequired(type) && <Badge variant="warning">Required</Badge>}
        <span className="truncate text-xs text-muted-foreground">{HINTS[type]}</span>
      </div>
      <div className="flex items-center gap-2">
        {doorPosition && (
          <Select
            value={doorPosition}
            items={DOOR_POSITION_OPTIONS}
            onValueChange={(val) => onDoorPositionChange?.(val === "before" ? "before" : "after")}
          >
            <SelectTrigger size="sm" className="w-44 bg-card" aria-label="Door side message position">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {DOOR_POSITION_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value}>
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger
            disabled={freeLanguages.length === 0}
            render={
              <Button
                type="button"
                size="sm"
                variant="secondary"
                aria-label={`Add ${label} language`}
                title={
                  freeLanguages.length === 0
                    ? "Every route language has this message"
                    : `Add the ${label} message in another language`
                }
              >
                <Plus className="size-3.5" data-icon="inline-start" /> Add language
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="min-w-[160px]">
            <DropdownMenuGroup>
              {freeLanguages.map((lang) => (
                <DropdownMenuItem key={lang.value} onClick={() => onAddLanguage(lang.value)}>
                  {lang.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
