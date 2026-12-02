import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { Check, Grid } from "lucide-react";
import {
  ALL_MATERIAL_SYMBOLS,
  type MaterialSymbolItem,
} from "@/config/constants/materialSymbols";
import { cn } from "cn";

interface MaterialSymbolPickerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedIcon?: string;
  onSelectIcon: (iconName: string) => void;
}

const CATEGORIES = [
  "All",
  "Transit",
  "Navigation",
  "Amenities",
  "Alerts",
  "Places",
];

const INITIAL_RENDER_COUNT = 96;
const LOAD_MORE_STEP = 64;

export const MaterialSymbolPicker: React.FC<MaterialSymbolPickerProps> = ({
  open,
  onOpenChange,
  selectedIcon = "",
  onSelectIcon,
}) => {
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [visibleCount, setVisibleCount] = useState(INITIAL_RENDER_COUNT);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setVisibleCount(INITIAL_RENDER_COUNT);
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    } else {
      setSearch("");
      setSelectedCategory("All");
    }
  }, [open]);

  const filteredSymbols = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ALL_MATERIAL_SYMBOLS.filter((item: MaterialSymbolItem) => {
      const matchesCategory =
        selectedCategory === "All" || item.category === selectedCategory;
      if (!matchesCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q)
      );
    });
  }, [search, selectedCategory]);

  const displayedSymbols = useMemo(() => {
    return filteredSymbols.slice(0, visibleCount);
  }, [filteredSymbols, visibleCount]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollTop + clientHeight >= scrollHeight - 150) {
      if (visibleCount < filteredSymbols.length) {
        setVisibleCount((prev) =>
          Math.min(prev + LOAD_MORE_STEP, filteredSymbols.length)
        );
      }
    }
  };

  const handleSelect = (name: string) => {
    onSelectIcon(name);
    onOpenChange(false);
  };

  const handleClear = () => {
    onSelectIcon("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] sm:max-w-2xl">
        <DialogHeader className="flex-row items-start justify-between gap-4 pr-8">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Grid className="size-5 text-primary" />
              <DialogTitle>Select Signboard Symbol</DialogTitle>
            </div>
            <DialogDescription>
              Search over 4,000 transit icons, arrows, facilities, and destination glyphs.
            </DialogDescription>
          </div>
          {selectedIcon && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              Clear Symbol
            </Button>
          )}
        </DialogHeader>

        <div className="space-y-2.5 border-y border-border -mx-4 bg-muted/25 px-4 py-3">
          <SearchInput
            ref={searchInputRef}
            placeholder="Search symbols by name (e.g. bus, arrow, train, airport)..."
            value={search}
            onChange={(nextValue) => {
              setSearch(nextValue);
              setVisibleCount(INITIAL_RENDER_COUNT);
            }}
          />

          <div className="overflow-x-auto pb-0.5">
            <ToggleGroup
              variant="outline"
              size="sm"
              value={[selectedCategory]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next) {
                  setSelectedCategory(next);
                  setVisibleCount(INITIAL_RENDER_COUNT);
                }
              }}
              aria-label="Symbol categories"
            >
              {CATEGORIES.map((cat) => (
                <ToggleGroupItem key={cat} value={cat} className="shrink-0">
                  {cat}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </div>
        </div>

        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="max-h-[380px] min-h-[260px] overflow-y-auto py-1"
        >
          {displayedSymbols.length === 0 ? (
            <EmptyState
              icon={<Grid className="size-5 text-muted-foreground" />}
              title="No symbols found"
              description="Try searching with a different keyword or category."
              className="min-h-[240px]"
            />
          ) : (
            <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
              {displayedSymbols.map((item) => {
                const isSelected = selectedIcon === item.name;
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => handleSelect(item.name)}
                    aria-pressed={isSelected}
                    className={cn(
                      "group relative flex min-h-[72px] cursor-pointer flex-col items-center justify-center overflow-hidden rounded-lg border p-2 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      isSelected
                        ? "border-primary bg-primary/10 text-primary ring-1 ring-primary"
                        : "border-border/70 text-foreground hover:border-primary/50 hover:bg-muted/50"
                    )}
                    title={item.label}
                  >
                    <span className="material-symbols-outlined shrink-0 text-2xl leading-none select-none transition-transform group-hover:scale-110">
                      {item.name}
                    </span>
                    <span className="mt-1.5 block w-full truncate text-xs font-medium text-muted-foreground group-hover:text-foreground">
                      {item.label}
                    </span>
                    {isSelected && (
                      <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Check className="size-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <DialogFooter className="sm:items-center sm:justify-between">
          <span className="text-xs text-muted-foreground tabular-nums">
            Showing {displayedSymbols.length} of {filteredSymbols.length} symbols
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default MaterialSymbolPicker;
