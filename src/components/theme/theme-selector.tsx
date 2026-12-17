import { useMemo, useState } from "react";
import { Layers, Moon, Palette, RotateCcw, Sparkles, Sun } from "lucide-react";
import { useTheme } from "@/hooks/use-theme";
import {
  DEFAULT_THEME_ID,
  THEME_CATEGORIES_ORDER,
  THEME_COLLECTIONS_ORDER,
} from "@/lib/theme/theme.constants";
import type {
  ThemeCategory,
  ThemeCollection,
  ThemeDefinition,
  ThemeId,
  ThemeMode,
} from "@/lib/theme/theme.types";
import { filterThemes } from "@/lib/theme/theme.utils";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RadioGroup } from "@/components/ui/radio-group";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ThemeComponentPreview } from "./theme-component-preview";
import { ThemePreviewCard } from "./theme-preview-card";

/**
 * Full appearance settings workspace with collection organization, search/mode/category
 * filtering, miniature scoped theme cards, and live component sandbox.
 */
export function ThemeSelector() {
  const { theme, setTheme, themes, activeTheme, resetTheme } = useTheme();
  const [activeTab, setActiveTab] = useState("gallery");
  const [searchQuery, setSearchQuery] = useState("");
  const [modeFilter, setModeFilter] = useState<"all" | ThemeMode>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | ThemeCategory>("all");

  const filteredThemes = useMemo(
    () =>
      filterThemes(themes, {
        query: searchQuery,
        mode: modeFilter,
        category: categoryFilter,
      }),
    [themes, searchQuery, modeFilter, categoryFilter]
  );

  const groupedCollections = useMemo(() => {
    const map = new Map<ThemeCollection, ThemeDefinition[]>();
    for (const collection of THEME_COLLECTIONS_ORDER) {
      map.set(collection, []);
    }
    for (const def of filteredThemes) {
      map.get(def.collection)?.push(def);
    }
    return Array.from(map.entries()).filter(([, items]) => items.length > 0);
  }, [filteredThemes]);

  const hasFilters =
    searchQuery.trim().length > 0 || modeFilter !== "all" || categoryFilter !== "all";

  const lightCount = useMemo(
    () => themes.filter((t) => t.mode === "light").length,
    [themes]
  );
  const darkCount = useMemo(
    () => themes.filter((t) => t.mode === "dark").length,
    [themes]
  );

  return (
    <div className="space-y-4">
      {/* Active Theme Summary Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-border/60 bg-surface-tinted px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-muted-foreground">Active Theme:</span>
          <Badge variant="brand">{activeTheme.name}</Badge>
          <Badge variant="outline">{activeTheme.collection}</Badge>
          <span className="text-muted-foreground">
            ({activeTheme.mode} • {activeTheme.density} • {activeTheme.radiusLabel})
          </span>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="xs"
          onClick={resetTheme}
          disabled={theme === DEFAULT_THEME_ID}
        >
          <RotateCcw data-icon="inline-start" />
          Reset to Default
        </Button>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="gallery" className="gap-1.5">
            <Layers className="size-3.5" />
            <span>Theme Gallery ({themes.length})</span>
          </TabsTrigger>
          <TabsTrigger value="preview" className="gap-1.5">
            <Sparkles className="size-3.5" />
            <span>Live Component Preview</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="gallery" className="space-y-4 pt-2">
          {/* Search & Filter Toolbar */}
          <div className="space-y-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <SearchInput
                containerClassName="sm:max-w-xs"
                value={searchQuery}
                onChange={setSearchQuery}
                placeholder="Search themes by name, vibe, or color..."
                aria-label="Search themes"
              />

              <ToggleGroup
                size="sm"
                variant="outline"
                value={[modeFilter]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (next === "all" || next === "light" || next === "dark") {
                    setModeFilter(next);
                  }
                }}
                aria-label="Filter themes by appearance mode"
              >
                <ToggleGroupItem value="all" className="tabular-nums">
                  All ({themes.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="light" className="gap-1 tabular-nums">
                  <Sun className="size-3" />
                  Light ({lightCount})
                </ToggleGroupItem>
                <ToggleGroupItem value="dark" className="gap-1 tabular-nums">
                  <Moon className="size-3" />
                  Dark ({darkCount})
                </ToggleGroupItem>
              </ToggleGroup>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-muted-foreground">Category:</span>
              <ToggleGroup
                size="sm"
                variant="outline"
                spacing={1}
                className="flex flex-wrap"
                value={[categoryFilter]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (next) {
                    setCategoryFilter(next as "all" | ThemeCategory);
                  }
                }}
                aria-label="Filter themes by category"
              >
                <ToggleGroupItem value="all">All</ToggleGroupItem>
                {THEME_CATEGORIES_ORDER.map((category) => (
                  <ToggleGroupItem key={category} value={category}>
                    {category}
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </div>
          </div>

          {/* Collection-Grouped Theme Cards */}
          {filteredThemes.length === 0 ? (
            <EmptyState
              icon={<Palette className="size-5 text-brand-text" />}
              title="No matching themes"
              description="Try clearing your search query or switching appearance mode and category filters."
              action={
                hasFilters ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setModeFilter("all");
                      setCategoryFilter("all");
                    }}
                  >
                    Clear Filters
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <RadioGroup
              value={theme}
              onValueChange={(nextValue) => setTheme(nextValue as ThemeId)}
              aria-label="Application theme presets"
              className="space-y-6"
            >
              {groupedCollections.map(([collection, items]) => (
                <section key={collection} className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-border/70 pb-1.5">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {collection} Collection
                    </h3>
                    <Badge variant="outline" className="tabular-nums">
                      {items.length}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    {items.map((definition) => (
                      <ThemePreviewCard
                        key={definition.id}
                        definition={definition}
                        selected={theme === definition.id}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </RadioGroup>
          )}
        </TabsContent>

        <TabsContent value="preview" className="pt-2">
          <ThemeComponentPreview />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export interface AppearanceSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AppearanceSettingsDialog({
  open,
  onOpenChange,
}: AppearanceSettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-4xl">
        <DialogHeader className="border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
              <Palette className="size-4.5" />
            </span>
            <div>
              <DialogTitle>Appearance &amp; Theme Studio</DialogTitle>
              <DialogDescription>
                Explore 16 curated themes across light, dark, minimal, expressive, natural, and luxury design systems.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <ThemeSelector />
        </div>

        <DialogFooter className="mx-0 mb-0 rounded-b-xl px-5 py-3">
          <Button
            type="button"
            variant="neutral"
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
