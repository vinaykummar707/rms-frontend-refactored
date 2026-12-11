import { useEffect, useRef, type ReactNode } from "react";
import { Box, Maximize2, Megaphone, Minus, Navigation, Plus, Route, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "cn";

function HudIconButton({
  label,
  tooltip,
  pressed,
  onClick,
  children,
}: {
  label: string;
  tooltip: string;
  pressed?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            size="icon-sm"
            variant={pressed ? "default" : "ghost"}
            aria-label={label}
            aria-pressed={pressed}
            onClick={onClick}
            className={cn(
              "size-8 rounded-lg [@media(pointer:coarse)]:size-11",
              pressed && "shadow-xs",
            )}
          >
            {children}
          </Button>
        }
      />
      <TooltipContent side="left" className="text-[11px] font-medium">
        {tooltip}
      </TooltipContent>
    </Tooltip>
  );
}

function VerticalHudToolbar({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const bar = ref.current;
    if (!bar || "focusGroup" in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));

    const syncTabIndices = (active?: HTMLElement | null) => {
      const items = getItems();
      const target = active && items.includes(active as HTMLButtonElement) ? active : items[0];
      items.forEach((button) => {
        button.tabIndex = button === target ? 0 : -1;
      });
    };

    syncTabIndices();

    const onFocusIn = (event: FocusEvent) => {
      syncTabIndices(event.target as HTMLElement);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      const items = getItems();
      if (!items.length) return;
      const delta = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : null;
      const isHome = event.key === "Home";
      const isEnd = event.key === "End";
      if (delta === null && !isHome && !isEnd) return;
      const current = items.indexOf(document.activeElement as HTMLButtonElement);
      const nextIndex = isHome
        ? 0
        : isEnd
          ? items.length - 1
          : current === -1
            ? 0
            : (current + delta! + items.length) % items.length;
      event.preventDefault();
      items[nextIndex]?.focus();
    };

    bar.addEventListener("focusin", onFocusIn);
    bar.addEventListener("keydown", onKeyDown);
    return () => {
      bar.removeEventListener("focusin", onFocusIn);
      bar.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={label}
      aria-orientation="vertical"
      {...({ focusgroup: "toolbar wrap block" } as Record<string, string>)}
      className={className}
    >
      {children}
    </div>
  );
}

export function SimulationMapHud({
  followBus,
  onToggleFollowBus,
  is3D,
  onToggle3D,
  turnHud,
  onToggleTurnHud,
  voice,
  onToggleVoice,
  showAnnouncements,
  onToggleAnnouncements,
  canShowAnnouncements,
  onFitRoute,
  onZoomIn,
  onZoomOut,
}: {
  followBus: boolean;
  onToggleFollowBus: () => void;
  is3D: boolean;
  onToggle3D: () => void;
  turnHud: boolean;
  onToggleTurnHud: () => void;
  voice: boolean;
  onToggleVoice: () => void;
  showAnnouncements: boolean;
  onToggleAnnouncements: () => void;
  canShowAnnouncements: boolean;
  onFitRoute: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
}) {
  return (
    <>
      <VerticalHudToolbar
        label="Map view controls"
        className="pointer-events-auto absolute top-2.5 right-2.5 z-10 flex flex-col items-center gap-0.5 rounded-xl border border-border bg-card/95 p-1 shadow-md backdrop-blur-sm"
      >
        <div role="group" aria-label="View options" className="flex flex-col items-center gap-0.5">
          <HudIconButton
            label="3D view"
            tooltip={is3D ? "Switch to 2D view" : "Switch to 3D view"}
            pressed={is3D}
            onClick={onToggle3D}
          >
            <Box aria-hidden="true" />
          </HudIconButton>
          <HudIconButton
            label="Turn directions"
            tooltip={turnHud ? "Hide turn directions" : "Show turn directions"}
            pressed={turnHud}
            onClick={onToggleTurnHud}
          >
            <Route aria-hidden="true" />
          </HudIconButton>
          <HudIconButton
            label="Turn voice"
            tooltip={voice ? "Mute turn voice" : "Enable turn voice"}
            pressed={voice}
            onClick={onToggleVoice}
          >
            {voice ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          </HudIconButton>
          {canShowAnnouncements && (
            <HudIconButton
              label="Announcement markers"
              tooltip={showAnnouncements ? "Hide announcement markers" : "Show announcement markers"}
              pressed={showAnnouncements}
              onClick={onToggleAnnouncements}
            >
              <Megaphone aria-hidden="true" />
            </HudIconButton>
          )}
        </div>
      </VerticalHudToolbar>

      <VerticalHudToolbar
        label="Map navigation controls"
        className="pointer-events-auto absolute right-2.5 bottom-8 z-10 flex flex-col items-center gap-2"
      >
        <div
          role="group"
          aria-label="Camera controls"
          className="flex flex-col items-center gap-0.5 rounded-xl border border-border bg-card/95 p-1 shadow-md backdrop-blur-sm"
        >
          <HudIconButton
            label="Follow bus"
            tooltip={followBus ? "Following bus (click to unlock)" : "Follow bus"}
            pressed={followBus}
            onClick={onToggleFollowBus}
          >
            <Navigation aria-hidden="true" className={followBus ? "fill-current" : undefined} />
          </HudIconButton>
          <Separator className="my-0.5 w-5" />
          <HudIconButton
            label="Fit route"
            tooltip="Fit entire route"
            onClick={onFitRoute}
          >
            <Maximize2 aria-hidden="true" />
          </HudIconButton>
        </div>

        <div
          role="group"
          aria-label="Zoom controls"
          className="flex flex-col items-center gap-0.5 rounded-xl border border-border bg-card/95 p-1 shadow-md backdrop-blur-sm"
        >
          <HudIconButton label="Zoom in" tooltip="Zoom in" onClick={onZoomIn}>
            <Plus aria-hidden="true" />
          </HudIconButton>
          <Separator className="my-0.5 w-5" />
          <HudIconButton label="Zoom out" tooltip="Zoom out" onClick={onZoomOut}>
            <Minus aria-hidden="true" />
          </HudIconButton>
        </div>
      </VerticalHudToolbar>
    </>
  );
}
