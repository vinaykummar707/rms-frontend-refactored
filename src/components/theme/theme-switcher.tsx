import { useMemo, useState } from "react";
import { Moon, Palette, SlidersHorizontal, Sun } from "lucide-react";
import { useTheme } from "@/hooks/use-theme";
import { THEME_COLLECTIONS_ORDER } from "@/lib/theme/theme.constants";
import type { ThemeCollection, ThemeDefinition, ThemeId } from "@/lib/theme/theme.types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "cn";
import { AppearanceSettingsDialog } from "./theme-selector";

export interface ThemeSwitcherProps {
  compact?: boolean;
  triggerClassName?: string;
}

/**
 * Compact quick theme switcher dropdown organized by theme collection, paired
 * with the full searchable Appearance & Theme Studio dialog.
 */
export function ThemeSwitcher({ compact = false, triggerClassName }: ThemeSwitcherProps) {
  const { theme, setTheme, themes, activeTheme } = useTheme();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const grouped = useMemo(() => {
    const map = new Map<ThemeCollection, ThemeDefinition[]>();
    for (const c of THEME_COLLECTIONS_ORDER) {
      map.set(c, []);
    }
    for (const item of themes) {
      map.get(item.collection)?.push(item);
    }
    return Array.from(map.entries()).filter(([, list]) => list.length > 0);
  }, [themes]);

  return (
    <>
      <DropdownMenu>
        <Tooltip>
          <TooltipTrigger
            render={
              <DropdownMenuTrigger
                render={
                  <Button
                    type="button"
                    variant="neutral"
                    size={compact ? "icon" : "sm"}
                    className={cn(compact ? "rounded-full" : "gap-1.5", triggerClassName)}
                    aria-label="Switch application theme"
                  >
                    <Palette className="size-4" />
                    {/* {!compact && (
                      <span className="hidden lg:inline text-xs font-medium">
                        {activeTheme.shortName}
                      </span>
                    )} */}
                  </Button>
                }
              />
            }
          />
          <TooltipContent side="bottom">
            Theme: {activeTheme.name}
          </TooltipContent>
        </Tooltip>

        <DropdownMenuContent align="end" className="w-72">
          <DropdownMenuGroup>
            <DropdownMenuLabel className="flex items-center justify-between text-xs">
              <span>Theme Presets ({themes.length})</span>
              <span className="font-normal text-muted-foreground capitalize">
                {activeTheme.mode}
              </span>
            </DropdownMenuLabel>
          </DropdownMenuGroup>

          <DropdownMenuSeparator />

          <div className="max-h-[340px] overflow-y-auto pr-0.5">
            <DropdownMenuRadioGroup
              value={theme}
              onValueChange={(nextValue) => setTheme(nextValue as ThemeId)}
            >
              {grouped.map(([collection, list], groupIdx) => (
                <DropdownMenuGroup key={collection}>
                  {groupIdx > 0 && <DropdownMenuSeparator />}
                  <DropdownMenuLabel className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {collection}
                  </DropdownMenuLabel>
                  {list.map((item) => (
                    <DropdownMenuRadioItem
                      key={item.id}
                      value={item.id}
                      className="flex cursor-pointer items-center justify-between py-1.5 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          data-theme={item.id}
                          aria-hidden="true"
                          className="flex items-center -space-x-1 shrink-0"
                        >
                          <span className="size-3 rounded-full border border-border bg-sidebar" />
                          <span className="size-3 rounded-full border border-border bg-primary" />
                          <span className="size-3 rounded-full border border-border bg-background" />
                        </div>
                        <span className="truncate font-medium">{item.name}</span>
                      </div>
                      {item.mode === "dark" ? (
                        <Moon className="size-3 text-muted-foreground mr-5 shrink-0" />
                      ) : (
                        <Sun className="size-3 text-muted-foreground mr-5 shrink-0" />
                      )}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuGroup>
              ))}
            </DropdownMenuRadioGroup>
          </div>

          <DropdownMenuSeparator />

          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => setSettingsOpen(true)}
              className="cursor-pointer text-xs font-medium text-brand-text"
            >
              <SlidersHorizontal />
              <span>Browse All {themes.length} Themes &amp; Preview...</span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      <AppearanceSettingsDialog
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
      />
    </>
  );
}
