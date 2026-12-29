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
  JOURNEY_MESSAGE_LABELS,
  type JourneyMessageType,
} from "@/shared/utils/journeyMessages";
import { Flag, Hand, Plus } from "lucide-react";

const HINTS: Record<JourneyMessageType, string> = {
  welcome: "Played when the trip starts",
  "journey end": "Played at the last stop",
};

export interface JourneyMessageHeaderProps {
  type: JourneyMessageType;
  hasMessage: boolean;
  /** Route languages that have no slide for this message yet. */
  freeLanguages: ReadonlyArray<{ value: string; label: string }>;
  onAddLanguage: (language: string) => void;
}

export function JourneyMessageHeader({
  type,
  hasMessage,
  freeLanguages,
  onAddLanguage,
}: JourneyMessageHeaderProps) {
  const label = JOURNEY_MESSAGE_LABELS[type];
  const Icon = type === "welcome" ? Hand : Flag;

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-2 not-first:mt-3">
      <div className="flex min-w-0 items-center gap-2">
        <Icon className="size-4 shrink-0 text-brand-text" />
        <span className="text-sm font-semibold text-foreground">{label}</span>
        {!hasMessage && <Badge variant="warning">Required</Badge>}
        <span className="truncate text-xs text-muted-foreground">{HINTS[type]}</span>
      </div>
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
  );
}
