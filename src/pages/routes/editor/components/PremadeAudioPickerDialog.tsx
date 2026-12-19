import { useEffect, useMemo, useRef, useState } from "react";
import { cn } from "cn";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { INDIAN_LANGUAGES } from "@/features/stops/services/edgeTtsService";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import {
  getPremadeSlideText,
  resolveRouteLanguageFromPremade,
} from "../utils/premadeAudioSlide";
import {
  Building2,
  Check,
  FileAudio,
  Globe,
  Languages,
  Play,
  Plus,
  Square,
  Volume2,
} from "lucide-react";

export interface PremadeAudioPickerDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  audios: IPremadeAudio[];
  isLoading?: boolean;
  existingAudioUrls?: string[];
  onAddPremadeAudio: (audio: IPremadeAudio) => Promise<void>;
}

export function PremadeAudioPickerDialog({
  open,
  onOpenChange,
  audios,
  isLoading = false,
  existingAudioUrls = [],
  onAddPremadeAudio,
}: PremadeAudioPickerDialogProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [scopeFilter, setScopeFilter] = useState<"all" | "org" | "global">("all");
  const [addingId, setAddingId] = useState<string | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopPreview = () => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
    }
    setPlayingId(null);
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      stopPreview();
      setSearchTerm("");
      setScopeFilter("all");
    }
    onOpenChange(nextOpen);
  };

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute("src");
      }
    };
  }, []);

  const handleTogglePlay = (audio: IPremadeAudio) => {
    if (!audio.url) return;
    if (!audioRef.current) {
      audioRef.current = new Audio();
      audioRef.current.onended = () => setPlayingId(null);
      audioRef.current.onerror = () => setPlayingId(null);
    }

    if (playingId === audio.id) {
      stopPreview();
      return;
    }

    const player = audioRef.current;
    player.pause();
    player.src = audio.url;
    player
      .play()
      .then(() => setPlayingId(audio.id))
      .catch(() => setPlayingId(null));
  };

  const existingUrlSet = useMemo(() => new Set(existingAudioUrls), [existingAudioUrls]);

  const hasOrgAudios = useMemo(
    () => audios.some((a) => Boolean(a.organization_id)),
    [audios]
  );

  const filteredAudios = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return audios.filter((a) => {
      if (scopeFilter === "org" && !a.organization_id) return false;
      if (scopeFilter === "global" && a.organization_id) return false;
      if (!q) return true;
      return (
        a.reference_text.toLowerCase().includes(q) ||
        (a.announcement_text && a.announcement_text.toLowerCase().includes(q)) ||
        (a.language && a.language.toLowerCase().includes(q)) ||
        (a.organization?.name && a.organization.name.toLowerCase().includes(q)) ||
        a.file_name.toLowerCase().includes(q)
      );
    });
  }, [audios, searchTerm, scopeFilter]);

  const handleAdd = async (audio: IPremadeAudio) => {
    if (addingId) return;
    try {
      setAddingId(audio.id);
      await onAddPremadeAudio(audio);
    } finally {
      setAddingId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="size-8 rounded-lg bg-primary/10 border border-primary/20 text-brand-text flex items-center justify-center shrink-0">
              <Volume2 className="size-4" />
            </div>
            <div>
              <DialogTitle>Add Slide from Premade Audios</DialogTitle>
              <DialogDescription>
                Select a premade announcement to generate its LED bitmap and attach audio playback to the IN BUS board.
              </DialogDescription>
            </div>
          </div>

          <SearchInput
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search by title, announcement text, or language..."
            containerClassName="mt-2"
            aria-label="Search premade audios"
          />

          {hasOrgAudios && (
            <Tabs
              value={scopeFilter}
              onValueChange={(val) => {
                if (val === "all" || val === "org" || val === "global") {
                  setScopeFilter(val);
                }
              }}
              className="mt-1.5"
            >
              <TabsList>
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="org" className="gap-1.5">
                  <Building2 className="size-3" />
                  <span>Organization</span>
                </TabsTrigger>
                <TabsTrigger value="global" className="gap-1.5">
                  <Globe className="size-3" />
                  <span>Global</span>
                </TabsTrigger>
              </TabsList>
            </Tabs>
          )}
        </DialogHeader>

        <ScrollArea className="h-[360px] pr-2">
          {isLoading ? (
            <div className="flex flex-col gap-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-sunken/45 p-3"
                >
                  <div className="flex flex-1 flex-col gap-1.5">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                  <Skeleton className="h-8 w-24" />
                </div>
              ))}
            </div>
          ) : filteredAudios.length === 0 ? (
            <EmptyState
              icon={<FileAudio className="size-5" />}
              title={
                searchTerm
                  ? "No matching premade audios found"
                  : "No premade audios available"
              }
              description={
                searchTerm
                  ? "Try clearing the search query or searching by a different language or phrase."
                  : "Premade announcement clips created in the Premade Audios repository will appear here."
              }
              className="border-0 py-10"
            />
          ) : (
            <div className="flex flex-col gap-2.5 pr-1">
              {filteredAudios.map((audio) => {
                const isPlaying = playingId === audio.id;
                const isAdding = addingId === audio.id;
                const isAlreadyAdded = Boolean(audio.url && existingUrlSet.has(audio.url));
                const slideText = getPremadeSlideText(audio);
                const routeLang = resolveRouteLanguageFromPremade(audio.language);
                const langMeta = INDIAN_LANGUAGES.find(
                  (l) => l.code.toLowerCase() === (audio.language || "").toLowerCase()
                );

                return (
                  <div
                    key={audio.id}
                    className={cn(
                      "flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors sm:flex-row sm:items-center",
                      isAlreadyAdded
                        ? "border-brand-border bg-brand-subtle/40"
                        : "border-border/80 bg-surface-sunken/45 hover:border-brand-border/60 hover:bg-surface-tinted/35"
                    )}
                  >
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {audio.reference_text}
                        </span>
                        <Badge variant={audio.organization_id ? "info" : "brand"} className="gap-1">
                          {audio.organization_id ? (
                            <>
                              <Building2 className="size-3" />
                              <span>{audio.organization?.name || "Organization"}</span>
                            </>
                          ) : (
                            <>
                              <Globe className="size-3" />
                              <span>Global</span>
                            </>
                          )}
                        </Badge>
                        <Badge variant="outline" className="gap-1">
                          <Languages className="size-3" />
                          {langMeta?.name || routeLang.toUpperCase()}
                        </Badge>
                        {isAlreadyAdded && (
                          <Badge variant="success" className="gap-1">
                            <Check className="size-3" /> In Loop
                          </Badge>
                        )}
                      </div>

                      <p
                        className="line-clamp-2 text-xs text-muted-foreground"
                        title={slideText}
                      >
                        {slideText || "—"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        variant={isPlaying ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => handleTogglePlay(audio)}
                        disabled={!audio.url}
                        title={isPlaying ? "Stop audio preview" : "Preview audio announcement"}
                      >
                        {isPlaying ? (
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

                      <Button
                        type="button"
                        size="sm"
                        variant={isAlreadyAdded ? "neutral" : "primary"}
                        disabled={addingId !== null}
                        onClick={() => handleAdd(audio)}
                      >
                        {isAdding ? (
                          <>
                            <Spinner data-icon="inline-start" />
                            <span>Adding...</span>
                          </>
                        ) : (
                          <>
                            <Plus className="size-3.5" data-icon="inline-start" />
                            <span>{isAlreadyAdded ? "Add Again" : "Add Slide"}</span>
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="items-center sm:justify-between">
          <span className="text-xs text-muted-foreground tabular-nums">
            {filteredAudios.length} premade audio{filteredAudios.length === 1 ? "" : "s"}
          </span>
          <Button
            type="button"
            variant="neutral"
            onClick={() => handleDialogOpenChange(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
