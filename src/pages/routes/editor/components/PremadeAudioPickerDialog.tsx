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
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { INDIAN_LANGUAGES } from "@/features/stops/services/edgeTtsService";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import {
  getPremadeSlideText,
  resolveRouteLanguageFromPremade,
} from "../utils/premadeAudioSlide";
import {
  Check,
  FileAudio,
  Languages,
  Loader2,
  Play,
  Plus,
  Search,
  Square,
  Volume2,
  X,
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

  const filteredAudios = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return audios;
    return audios.filter(
      (a) =>
        a.reference_text.toLowerCase().includes(q) ||
        (a.announcement_text && a.announcement_text.toLowerCase().includes(q)) ||
        (a.language && a.language.toLowerCase().includes(q)) ||
        a.file_name.toLowerCase().includes(q)
    );
  }, [audios, searchTerm]);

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
      <DialogContent className="sm:max-w-2xl p-0 gap-0 overflow-hidden bg-card">
        <DialogHeader className="px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-primary/10 border border-primary/20 text-primary flex items-center justify-center shrink-0">
              <Volume2 className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-foreground">
                Add Slide from Premade Audios
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Select a premade announcement to generate its LED bitmap and attach audio playback to the IN BUS board.
              </DialogDescription>
            </div>
          </div>

          <div className="relative mt-3">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by title, announcement text, or language..."
              className="pl-8 pr-8 h-8 text-xs"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Clear search"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </DialogHeader>

        <ScrollArea className="h-[360px] px-5 py-3">
          {isLoading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-border p-3 flex items-center justify-between gap-3"
                >
                  <div className="space-y-1.5 flex-1">
                    <Skeleton className="h-4 w-44" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                  <Skeleton className="h-7 w-24" />
                </div>
              ))}
            </div>
          ) : filteredAudios.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <FileAudio className="h-8 w-8 text-muted-foreground/40 mb-2" />
              <p className="text-xs font-semibold text-foreground">
                {searchTerm
                  ? "No matching premade audios found"
                  : "No premade audios available"}
              </p>
              <p className="text-[11px] text-muted-foreground mt-1 max-w-xs">
                {searchTerm
                  ? "Try clearing the search query or searching by a different language or phrase."
                  : "Premade announcement clips created in the Premade Audios repository will appear here."}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5 pr-1">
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
                      "rounded-xl border p-3 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3",
                      isAlreadyAdded
                        ? "border-primary/40 bg-primary/5"
                        : "border-border bg-card hover:bg-muted/30"
                    )}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-foreground truncate">
                          {audio.reference_text}
                        </span>
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 gap-1">
                          <Languages className="h-2.5 w-2.5" />
                          {langMeta?.name || routeLang.toUpperCase()}
                        </Badge>
                        {isAlreadyAdded && (
                          <Badge
                            variant="outline"
                            className="text-[10px] py-0 px-1.5 gap-1 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20"
                          >
                            <Check className="h-2.5 w-2.5" /> In Loop
                          </Badge>
                        )}
                      </div>

                      <p
                        className="text-xs text-muted-foreground line-clamp-2"
                        title={slideText}
                      >
                        {slideText || "—"}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        variant={isPlaying ? "default" : "outline"}
                        size="sm"
                        className="h-7 text-xs px-2.5 gap-1 cursor-pointer"
                        onClick={() => handleTogglePlay(audio)}
                        disabled={!audio.url}
                        title={isPlaying ? "Stop audio preview" : "Preview audio announcement"}
                      >
                        {isPlaying ? (
                          <>
                            <Square className="h-3 w-3 fill-current" />
                            <span>Stop</span>
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3 fill-current" />
                            <span>Play</span>
                          </>
                        )}
                      </Button>

                      <Button
                        type="button"
                        size="sm"
                        variant={isAlreadyAdded ? "outline" : "default"}
                        className="h-7 text-xs px-2.5 gap-1 font-semibold cursor-pointer"
                        disabled={addingId !== null}
                        onClick={() => handleAdd(audio)}
                      >
                        {isAdding ? (
                          <>
                            <Loader2 className="h-3 w-3 animate-spin" />
                            <span>Adding...</span>
                          </>
                        ) : (
                          <>
                            <Plus className="h-3 w-3" />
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

        <DialogFooter className="px-5 py-3 border-t border-border flex items-center justify-between sm:justify-between">
          <span className="text-[11px] text-muted-foreground">
            {filteredAudios.length} premade audio{filteredAudios.length === 1 ? "" : "s"}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => handleDialogOpenChange(false)}
            className="h-8 text-xs font-medium px-4 cursor-pointer"
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
