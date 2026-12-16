import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { routeCrud } from "@/features/routes/api/routeCrud";
import { useStops } from "@/features/stops/hooks/useStops";
import { stageAudioCrud } from "@/features/stageAudios/api/stageAudioCrud";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useAccess } from "@/core/access/useAccess";
import { notify } from "@/core/notifications/notificationService";
import { sortByLatestCreated } from "@/shared/utils/dateUtils";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { EmptyState } from "@/components/common/StateFeedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import type { IRoute } from "@/shared/types/route";
import type { IStageAudio } from "@/shared/types/stageAudio";
import type { IStopWithAudio } from "@/shared/types/stop";
import type { IRouteStageAudioRecord } from "@/shared/types/routeConfigV2";
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Film,
  Gauge,
  LocateFixed,
  MapPin,
  Maximize2,
  Minimize2,
  MonitorPlay,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  Route as RouteIcon,
  Save,
  Signpost,
  SkipBack,
  SkipForward,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
} from "lucide-react";
import { buildKioskRoute } from "@/features/busKiosk/utils/kioskRouteBuilder";
import { normalizePasAnnouncementDistances } from "@/features/routes/utils/pasAnnouncementDistances";
import { useKioskSimulation } from "@/features/busKiosk/hooks/useKioskSimulation";
import { KioskRouteMap } from "@/features/busKiosk/components/KioskRouteMap";
import {
  createLocalKioskVideoAd,
  fetchKioskVideoAds,
  saveKioskVideoAds,
  validateMp4File,
} from "@/features/busKiosk/api/kioskAdsApi";
import type { KioskStopStatus, KioskVideoAd } from "@/features/busKiosk/types/kiosk.types";

type KioskCenterStage = "ad" | "map" | "stops";
type KioskStagePin = "auto" | KioskCenterStage;

const STOP_STATUS_META: Record<
  KioskStopStatus,
  { label: string; badgeVariant: "default" | "secondary" | "outline" }
> = {
  passed: { label: "PASSED", badgeVariant: "secondary" },
  current: { label: "AT STOP", badgeVariant: "default" },
  arriving: { label: "ARRIVING", badgeVariant: "default" },
  next: { label: "NEXT", badgeVariant: "outline" },
  upcoming: { label: "UPCOMING", badgeVariant: "outline" },
};

export function BusKioskPage() {
  const { selectedOrganization } = useOrganizationStore();
  const { user, isRegularCustomer } = useAccess();
  const isPersonalMode = isRegularCustomer;
  const resolvedOrgId = isPersonalMode
    ? ""
    : selectedOrganization?.id || user?.organization_id || "";

  // 1. Regions for active organization
  const { data: regionData, isLoading: isLoadingRegions } = regionCrud.useList({
    filters: { organization_id: resolvedOrgId || "" },
    orderBy: { column: "created_at", ascending: true },
    skip: isPersonalMode || !resolvedOrgId,
  });
  const regions = useMemo(
    () => (regionData?.data as IRegion[]) || [],
    [regionData]
  );

  const [selectedRegionId, setSelectedRegionId] = useState<string>("");
  const effectiveRegionId = useMemo(() => {
    if (selectedRegionId && regions.some((r) => r.id === selectedRegionId)) {
      return selectedRegionId;
    }
    return regions[0]?.id || "";
  }, [selectedRegionId, regions]);

  // 2. Depots for selected region
  const { data: depotData, isLoading: isLoadingDepots } = depotCrud.useList({
    filters: { region_id: effectiveRegionId || "" },
    orderBy: { column: "created_at", ascending: true },
    skip: isPersonalMode || !effectiveRegionId,
  });
  const depots = useMemo(
    () => (depotData?.data as IDepot[]) || [],
    [depotData]
  );

  const [selectedDepotId, setSelectedDepotId] = useState<string>("");
  const effectiveDepotId = useMemo(() => {
    if (selectedDepotId && depots.some((d) => d.id === selectedDepotId)) {
      return selectedDepotId;
    }
    return depots[0]?.id || "";
  }, [selectedDepotId, depots]);

  // 3. Routes filtered by Regular Customer ownership or Depot / Organization
  const routeFilters = useMemo(() => {
    if (isPersonalMode) {
      return { created_by: user?.id || "" };
    }
    const f: Record<string, string> = {};
    if (resolvedOrgId) f.organization_id = resolvedOrgId;
    if (effectiveDepotId) f.depot_id = effectiveDepotId;
    return f;
  }, [isPersonalMode, user?.id, resolvedOrgId, effectiveDepotId]);

  const { data: routesData, isLoading: isLoadingRoutes } = routeCrud.useList({
    filters: routeFilters,
    orderBy: { column: "created_at", ascending: false },
    skip: isPersonalMode ? !user?.id : false,
  });
  const routes = useMemo(
    () => sortByLatestCreated((routesData?.data as IRoute[]) || []),
    [routesData]
  );

  const [selectedRouteId, setSelectedRouteId] = useState<string>("");
  const effectiveRouteId = useMemo(() => {
    if (selectedRouteId && routes.some((r) => r.id === selectedRouteId)) {
      return selectedRouteId;
    }
    return routes[0]?.id || "";
  }, [selectedRouteId, routes]);

  const selectedRoute: IRoute | null = useMemo(
    () => routes.find((r) => r.id === effectiveRouteId) || null,
    [routes, effectiveRouteId]
  );

  const { stops: directoryStops } = useStops(
    isPersonalMode ? null : selectedRoute?.depot_id || effectiveDepotId || undefined,
    isPersonalMode ? null : resolvedOrgId || undefined,
    {
      isRegular: isPersonalMode,
      createdBy: selectedRoute?.created_by || user?.id || null,
      skip: isPersonalMode ? !user?.id : false,
    }
  );
  const { data: stageAudiosRes } = stageAudioCrud.useList({
    orderBy: { column: "created_at", ascending: true },
  });
  const dbStageAudios = (stageAudiosRes?.data as IStageAudio[]) || [];

  const [fallbackLegKm, setFallbackLegKm] = useState<number>(2.5);
  const [roadLegsByRoute, setRoadLegsByRoute] = useState<{
    routeId: string;
    legMeters: Array<number | null>;
  } | null>(null);
  const [mapNavEnabled, setMapNavEnabled] = useState(true);
  const [mapTurnHud, setMapTurnHud] = useState(false);
  const [map3D, setMap3D] = useState(true);
  const [mapFollowBus, setMapFollowBus] = useState(true);
  const [mapVoiceEnabled, setMapVoiceEnabled] = useState(false);
  const [mapFitRequestKey, setMapFitRequestKey] = useState(0);
  const [stagePin, setStagePin] = useState<KioskStagePin>("auto");
  const [autoStage, setAutoStage] = useState<KioskCenterStage>("ad");
  const [stageIntervalSec, setStageIntervalSec] = useState<number>(8);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  );

  // Video ads state (local-first + Supabase saved)
  const [videoAds, setVideoAds] = useState<KioskVideoAd[]>([]);
  const [removedSavedAds, setRemovedSavedAds] = useState<KioskVideoAd[]>([]);
  const [activeAdIndex, setActiveAdIndex] = useState(0);
  const [adMuted, setAdMuted] = useState(false);
  const [isSavingAds, setIsSavingAds] = useState(false);
  const [isLoadingAds, setIsLoadingAds] = useState(false);

  const kioskFrameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Live clock
  useEffect(() => {
    const id = window.setInterval(() => {
      setClockText(
        new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
      );
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  const routeStageAudios = useMemo<IRouteStageAudioRecord[]>(() => {
    if (!selectedRoute?.stage_audios) return [];
    if (Array.isArray(selectedRoute.stage_audios)) {
      return selectedRoute.stage_audios as IRouteStageAudioRecord[];
    }
    if (typeof selectedRoute.stage_audios === "string") {
      try {
        const parsed = JSON.parse(selectedRoute.stage_audios);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }, [selectedRoute]);

  const parsedRoute = useMemo(() => {
    if (!selectedRoute) return null;
    return buildKioskRoute(
      selectedRoute,
      directoryStops as IStopWithAudio[],
      fallbackLegKm
    );
  }, [selectedRoute, directoryStops, fallbackLegKm]);

  const activeRoadLegMeters = parsedRoute && roadLegsByRoute?.routeId === parsedRoute.routeId
    ? roadLegsByRoute.legMeters
    : undefined;

  const activeParsedRouteId = parsedRoute?.routeId;
  const handleRoadLegsResolved = useCallback(
    (legMeters: Array<number | null>) => {
      if (!activeParsedRouteId) return;
      setRoadLegsByRoute((prev) => {
        if (
          prev &&
          prev.routeId === activeParsedRouteId &&
          prev.legMeters.length === legMeters.length &&
          prev.legMeters.every((v, i) => v === legMeters[i])
        ) {
          return prev;
        }
        return { routeId: activeParsedRouteId, legMeters };
      });
    },
    [activeParsedRouteId]
  );

  const {
    state: sim,
    configuredSpeedKmh,
    setSpeedKmh,
    setTimeScale,
    setPasMuted,
    play,
    pause,
    reset,
    jumpToStop,
  } = useKioskSimulation({
    parsedRoute,
    routeStageAudios,
    dbStageAudios,
    language: "en",
    roadLegMeters: activeRoadLegMeters,
    announcementDistances: normalizePasAnnouncementDistances(selectedRoute?.announcement_distances),
  });

  // Load saved MP4 ads from Supabase when route changes
  useEffect(() => {
    let cancelled = false;
    if (!effectiveRouteId) return;
    fetchKioskVideoAds(effectiveRouteId).then((saved) => {
      if (!cancelled) {
        setVideoAds(saved);
        setRemovedSavedAds([]);
        setActiveAdIndex(0);
        setIsLoadingAds(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [effectiveRouteId]);

  const activePlaylist = useMemo(
    () => videoAds.filter((a) => a.active),
    [videoAds]
  );
  const hasActiveAds = activePlaylist.length > 0;
  const currentAd = hasActiveAds
    ? activePlaylist[activeAdIndex % activePlaylist.length]
    : null;
  const currentAdSrc = currentAd?.localPreviewUrl || currentAd?.publicUrl || "";

  // Derive active center stage (skip "ad" automatically if no active MP4 ads)
  const displayedStage: KioskCenterStage = useMemo(() => {
    if (stagePin !== "auto") return stagePin;
    if (autoStage === "ad" && !hasActiveAds) return "map";
    return autoStage;
  }, [stagePin, autoStage, hasActiveAds]);

  const handleVideoCompleted = useCallback(() => {
    if (activePlaylist.length > 0) {
      setActiveAdIndex((i) => (i + 1) % activePlaylist.length);
    }
    if (stagePin === "auto") {
      setAutoStage("map");
    }
  }, [activePlaylist.length, stagePin]);

  // Interval rotation for "map" -> "stops" -> "ad" (or "map")
  useEffect(() => {
    if (stagePin !== "auto") return;
    if (displayedStage === "ad") return;

    const timer = window.setTimeout(() => {
      if (displayedStage === "map") {
        setAutoStage("stops");
      } else {
        setAutoStage(hasActiveAds ? "ad" : "map");
      }
    }, stageIntervalSec * 1000);

    return () => window.clearTimeout(timer);
  }, [stagePin, displayedStage, stageIntervalSec, hasActiveAds]);

  // Duck video ad volume while PAS speaks
  useEffect(() => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.muted = adMuted;
    vid.volume = sim.isPasSpeaking ? 0.15 : 0.85;
  }, [sim.isPasSpeaking, adMuted, currentAdSrc]);

  // Abort active video media buffers cleanly on unmount / source swap
  useEffect(() => {
    const vid = videoRef.current;
    return () => {
      if (vid) {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      }
    };
  }, [currentAdSrc]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    if (!kioskFrameRef.current) return;
    if (!document.fullscreenElement) {
      await kioskFrameRef.current.requestFullscreen().catch(() => {});
    } else {
      await document.exitFullscreen().catch(() => {});
    }
  };

  const handleFilesSelected = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const added: KioskVideoAd[] = [];
    for (const file of Array.from(files)) {
      const err = validateMp4File(file);
      if (err) {
        notify.error(err);
        continue;
      }
      added.push(createLocalKioskVideoAd(file, videoAds.length + added.length));
    }
    if (added.length > 0) {
      setVideoAds((prev) => [...prev, ...added]);
      if (stagePin === "auto") {
        setAutoStage("ad");
      }
      notify.success(
        `Added ${added.length} local MP4 ad${added.length > 1 ? "s" : ""} for preview`
      );
    }
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleRemoveAd = (ad: KioskVideoAd) => {
    if (ad.localPreviewUrl) {
      URL.revokeObjectURL(ad.localPreviewUrl);
    }
    if (ad.isSaved) {
      setRemovedSavedAds((prev) => [...prev, ad]);
    }
    setVideoAds((prev) => prev.filter((item) => item.id !== ad.id));
  };

  const handleSaveAdsToSupabase = async () => {
    if (!effectiveRouteId) {
      notify.error("Select a route before saving video ads.");
      return;
    }
    setIsSavingAds(true);
    try {
      const updated = await saveKioskVideoAds({
        ads: videoAds,
        removedSavedAds,
        organizationId: resolvedOrgId || selectedRoute?.organization_id || "",
        routeId: effectiveRouteId,
      });
      setVideoAds(updated);
      setRemovedSavedAds([]);
      notify.success("Saved video ad playlist to Supabase.");
    } catch (err) {
      notify.error(
        err instanceof Error ? err.message : "Failed to save video ads."
      );
    } finally {
      setIsSavingAds(false);
    }
  };

  const hasUnsavedAdChanges =
    removedSavedAds.length > 0 || videoAds.some((a) => !a.isSaved);

  const regionItems = useMemo(
    () => regions.map((r) => ({ value: r.id, label: r.name })),
    [regions]
  );

  const depotItems = useMemo(
    () => depots.map((d) => ({ value: d.id, label: d.name })),
    [depots]
  );

  const routeItems = useMemo(
    () =>
      routes.map((r) => ({
        value: r.id,
        label: `${r.route_number} â€” ${r.source} â†’ ${r.destination}`,
      })),
    [routes]
  );

  const mapNavigationControls = useMemo(
    () => ({
      navEnabled: mapNavEnabled,
      showTurnHud: mapTurnHud,
      is3D: map3D,
      followBus: mapFollowBus,
      onFollowBusChange: setMapFollowBus,
      voiceEnabled: mapVoiceEnabled,
      fitRequestKey: mapFitRequestKey,
    }),
    [map3D, mapFitRequestKey, mapFollowBus, mapNavEnabled, mapTurnHud, mapVoiceEnabled],
  );

  const canSpeakTurns = typeof window !== "undefined" && "speechSynthesis" in window;

  const speedPercent = Math.min(100, Math.round((sim.speedKmh / 100) * 100));
  const displayTotalKm = parsedRoute
    ? (sim.totalDistanceKm || parsedRoute.totalDistanceKm)
    : 0;
  const coveredKm = parsedRoute
    ? Math.max(0, Math.round((displayTotalKm - sim.totalRemainingKm) * 10) / 10)
    : 0;

  return (
    <PageContainer className="space-y-4">
      <PageHeader
        title="Bus Kiosk Simulation"
        description="Top, center, and footer passenger display with auto-cycling ads, map, and stops."
        icon={<MonitorPlay className="size-5" />}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={toggleFullscreen}
          >
            {isFullscreen ? (
              <>
                <Minimize2 className="size-3.5" data-icon="inline-start" />
                <span>Exit Fullscreen</span>
              </>
            ) : (
              <>
                <Maximize2 className="size-3.5" data-icon="inline-start" />
                <span>Fullscreen Kiosk</span>
              </>
            )}
          </Button>
        }
      />

      {/* Operator Controls: Region, Depot, Route, Speed & Stage Controls */}
      <Card>
        <CardContent className="pt-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            {!isPersonalMode && (
              <>
                <div className="lg:col-span-3 space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Region
                  </label>
                  <Select
                    value={effectiveRegionId}
                    onValueChange={(val) => {
                      if (val) {
                        setSelectedRegionId(val);
                        setSelectedDepotId("");
                        setSelectedRouteId("");
                      }
                    }}
                    items={regionItems}
                    disabled={isLoadingRegions || regions.length === 0}
                  >
                    <SelectTrigger className="w-full" aria-label="Select region">
                      <SelectValue
                        placeholder={
                          isLoadingRegions ? "Loading regions..." : "Select region..."
                        }
                      />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false} className="max-h-72">
                      <SelectGroup>
                        {regionItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>

                <div className="lg:col-span-3 space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    Depot
                  </label>
                  <Select
                    value={effectiveDepotId}
                    onValueChange={(val) => {
                      if (val) {
                        setSelectedDepotId(val);
                        setSelectedRouteId("");
                      }
                    }}
                    items={depotItems}
                    disabled={isLoadingDepots || depots.length === 0}
                  >
                    <SelectTrigger className="w-full" aria-label="Select depot">
                      <SelectValue
                        placeholder={
                          isLoadingDepots ? "Loading depots..." : "Select depot..."
                        }
                      />
                    </SelectTrigger>
                    <SelectContent alignItemWithTrigger={false} className="max-h-72">
                      <SelectGroup>
                        {depotItems.map((item) => (
                          <SelectItem key={item.value} value={item.value}>
                            {item.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}

            <div
              className={
                isPersonalMode
                  ? "sm:col-span-2 lg:col-span-12 space-y-1.5"
                  : "sm:col-span-2 lg:col-span-6 space-y-1.5"
              }
            >
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Route
              </label>
              <Select
                value={effectiveRouteId}
                onValueChange={(val) => {
                  if (val) {
                    setIsLoadingAds(true);
                    setSelectedRouteId(val);
                    setAutoStage("map");
                  }
                }}
                items={routeItems}
                disabled={isLoadingRoutes || routes.length === 0}
              >
                <SelectTrigger className="w-full" aria-label="Select route for kiosk">
                  <SelectValue
                    placeholder={
                      isLoadingRoutes
                        ? "Loading routes..."
                        : routes.length === 0
                          ? isPersonalMode
                            ? "No personal routes created yet"
                            : "No routes in this depot"
                          : "Select a route..."
                    }
                  />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false} className="max-h-72">
                  <SelectGroup>
                    {routeItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-center pt-2 border-t border-border">
            <div className="lg:col-span-3 space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground uppercase tracking-wider">
                  Target Speed
                </span>
                <span className="font-mono font-bold text-foreground">
                  {configuredSpeedKmh} km/h
                </span>
              </div>
              <Slider
                value={[configuredSpeedKmh]}
                min={0}
                max={100}
                step={5}
                onValueChange={(vals) => {
                  const v = Array.isArray(vals) ? vals[0] : vals;
                  if (typeof v === "number") setSpeedKmh(v);
                }}
                aria-label="Bus speed km/h"
              />
            </div>

            <div className="lg:col-span-4 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant={sim.isPlaying ? "secondary" : "default"}
                onClick={sim.isPlaying ? pause : play}
                disabled={!parsedRoute || parsedRoute.stops.length < 2}
              >
                {sim.isPlaying ? (
                  <>
                    <Pause className="size-3.5" data-icon="inline-start" />
                    <span>Pause</span>
                  </>
                ) : (
                  <>
                    <Play className="size-3.5" data-icon="inline-start" />
                    <span>{sim.isFinished ? "Replay" : "Start"}</span>
                  </>
                )}
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => jumpToStop(Math.max(0, sim.currentSegmentIndex - 1))}
                disabled={!parsedRoute || sim.currentSegmentIndex === 0}
                title="Previous Stop"
              >
                <SkipBack className="size-3.5" />
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() =>
                  jumpToStop(
                    Math.min(
                      (parsedRoute?.stops.length || 1) - 1,
                      sim.currentSegmentIndex + 1
                    )
                  )
                }
                disabled={
                  !parsedRoute ||
                  sim.isFinished ||
                  parsedRoute.stops.length < 2
                }
                title="Next Stop"
              >
                <SkipForward className="size-3.5" />
              </Button>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={reset}
                disabled={!parsedRoute}
                title="Reset Simulation"
              >
                <RotateCcw className="size-3.5" />
              </Button>

              <Button
                type="button"
                size="sm"
                variant={sim.pasMuted ? "outline" : "secondary"}
                onClick={() => setPasMuted(!sim.pasMuted)}
                title={sim.pasMuted ? "Unmute PAS Audio" : "Mute PAS Audio"}
              >
                {sim.pasMuted ? (
                  <VolumeX className="size-3.5 text-destructive" />
                ) : (
                  <Volume2 className="size-3.5 text-primary" />
                )}
              </Button>
            </div>

            <div className="lg:col-span-5 flex flex-wrap items-center justify-end gap-1.5 text-xs">
              {(["auto", "ad", "map", "stops"] as const).map((pin) => (
                <Button
                  key={pin}
                  type="button"
                  size="xs"
                  variant={stagePin === pin ? "default" : "outline"}
                  onClick={() => setStagePin(pin)}
                  className="capitalize"
                >
                  {pin === "auto"
                    ? "Auto Cycle"
                    : pin === "ad"
                      ? "Ad"
                      : pin === "map"
                        ? "Map"
                        : "Stops"}
                </Button>
              ))}
              {[5, 8, 12].map((sec) => (
                <Button
                  key={sec}
                  type="button"
                  size="xs"
                  variant={stageIntervalSec === sec ? "secondary" : "ghost"}
                  onClick={() => setStageIntervalSec(sec)}
                  title="Map & Stops display interval"
                >
                  {sec}s
                </Button>
              ))}
              {[1, 10, 20, 40].map((scale) => (
                <Button
                  key={scale}
                  type="button"
                  size="xs"
                  variant={sim.timeScale === scale ? "secondary" : "ghost"}
                  onClick={() => setTimeScale(scale)}
                >
                  {scale}x
                </Button>
              ))}
              {parsedRoute && !parsedRoute.hasCoordinates && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    setFallbackLegKm((prev) =>
                      prev === 2.5 ? 5 : prev === 5 ? 1.5 : 2.5
                    )
                  }
                >
                  {fallbackLegKm} km/leg
                </Button>
              )}
            </div>
          </div>

          {parsedRoute && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-muted-foreground uppercase tracking-wider">
                  Map Controls
                </span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {parsedRoute.hasCoordinates
                    ? `${displayTotalKm.toFixed(1)} km`
                    : "Schematic view"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant={mapNavEnabled ? "default" : "outline"}
                  aria-pressed={mapNavEnabled}
                  disabled={!parsedRoute.hasCoordinates}
                  onClick={() => setMapNavEnabled((prev) => !prev)}
                >
                  <Navigation className="size-3.5" data-icon="inline-start" />
                  <span>Turn-by-Turn</span>
                </Button>

                <Button
                  type="button"
                  size="xs"
                  variant={mapTurnHud ? "default" : "outline"}
                  aria-pressed={mapTurnHud}
                  disabled={!parsedRoute.hasCoordinates}
                  onClick={() => {
                    if (!mapTurnHud && !mapNavEnabled) setMapNavEnabled(true);
                    setMapTurnHud((prev) => !prev);
                  }}
                >
                  <Signpost className="size-3.5" data-icon="inline-start" />
                  <span>Turn HUD</span>
                </Button>

                <Button
                  type="button"
                  size="xs"
                  variant={map3D ? "secondary" : "outline"}
                  aria-pressed={map3D}
                  disabled={!parsedRoute.hasCoordinates || !mapNavEnabled}
                  onClick={() => setMap3D((prev) => !prev)}
                >
                  {map3D ? "3D View" : "2D View"}
                </Button>

                <Button
                  type="button"
                  size="xs"
                  variant={mapFollowBus ? "soft" : "outline"}
                  aria-pressed={mapFollowBus}
                  disabled={!parsedRoute.hasCoordinates}
                  onClick={() => setMapFollowBus((prev) => !prev)}
                >
                  <LocateFixed className="size-3.5" data-icon="inline-start" />
                  <span>{mapFollowBus ? "Following Bus" : "Re-center Bus"}</span>
                </Button>

                {canSpeakTurns && (
                  <Button
                    type="button"
                    size="xs"
                    variant={mapVoiceEnabled ? "soft" : "outline"}
                    aria-pressed={mapVoiceEnabled}
                    disabled={!parsedRoute.hasCoordinates || !mapNavEnabled}
                    onClick={() => setMapVoiceEnabled((prev) => !prev)}
                  >
                    {mapVoiceEnabled ? (
                      <Volume2 className="size-3.5" data-icon="inline-start" />
                    ) : (
                      <VolumeX className="size-3.5" data-icon="inline-start" />
                    )}
                    <span>Turn Voice</span>
                  </Button>
                )}

                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  disabled={!parsedRoute.hasCoordinates}
                  onClick={() => {
                    setMapFollowBus(false);
                    setMapFitRequestKey((k) => k + 1);
                  }}
                >
                  <Maximize2 className="size-3.5" data-icon="inline-start" />
                  <span>Fit Route</span>
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {!parsedRoute ? (
        <EmptyState
          icon={<RouteIcon className="size-8 text-muted-foreground" />}
          title="No Route Selected"
          description="Select a Region, Depot, and Route above to start the Bus Kiosk display."
        />
      ) : (
        /* Traditional Bordered Kiosk Display with Theme-Adaptive Pastel Zones & Infographics */
        <div
          ref={kioskFrameRef}
          className={`flex flex-col overflow-hidden bg-background text-foreground ${
            isFullscreen
              ? "h-screen w-screen"
              : "h-[calc(100vh-11rem)] min-h-[560px] border-2 border-border"
          }`}
        >
          {/* 1. TOP BAR: Large Distance-Readable Telemetry */}
          <header className="flex-none flex flex-wrap lg:flex-nowrap items-stretch border-b-2 border-border divide-y-2 lg:divide-y-0 lg:divide-x-2 divide-border">
            {/* Route Identity Zone */}
            <div className="flex-1 min-w-0 bg-brand-subtle text-brand-subtle-foreground px-5 py-3 flex items-center gap-4">
              <div className="flex flex-col items-center justify-center border-2 border-brand-border bg-card text-foreground px-4 py-1.5 shrink-0">
                <span className="text-[11px] font-extrabold uppercase tracking-widest text-muted-foreground">
                  ROUTE
                </span>
                <span className="text-3xl sm:text-4xl font-black tracking-tight leading-none">
                  {parsedRoute.routeNumber}
                </span>
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2.5 text-2xl sm:text-3xl lg:text-4xl font-black text-foreground tracking-tight truncate">
                  <span className="truncate">{parsedRoute.source}</span>
                  <ArrowRight className="size-7 sm:size-8 text-primary shrink-0" />
                  <span className="truncate">{parsedRoute.destination}</span>
                </div>
                {parsedRoute.via && (
                  <div className="text-sm sm:text-base font-extrabold uppercase tracking-wide opacity-85 truncate mt-0.5">
                    VIA: {parsedRoute.via}
                  </div>
                )}
              </div>
            </div>

            {/* Speed Infographic Zone */}
            <div className="shrink-0 bg-info-subtle text-info-subtle-foreground px-5 py-2.5 flex items-center gap-3">
              <div className="relative flex size-12 shrink-0 items-center justify-center">
                <svg viewBox="0 0 36 36" className="size-12 -rotate-90">
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    className="stroke-current opacity-20"
                    strokeWidth="4"
                  />
                  <circle
                    cx="18"
                    cy="18"
                    r="15"
                    fill="none"
                    className="stroke-current transition-all duration-300"
                    strokeWidth="4"
                    strokeDasharray={`${speedPercent}, 100`}
                    strokeLinecap="round"
                  />
                </svg>
                <Gauge className="size-4 absolute" />
              </div>
              <div className="leading-none whitespace-nowrap">
                <div className="text-4xl sm:text-5xl font-black font-mono tabular-nums text-foreground">
                  {sim.speedKmh}
                </div>
                <div className="text-xs font-extrabold uppercase tracking-wider mt-0.5">
                  KM/H
                </div>
              </div>
            </div>

            {/* Distance Covered / Total Distance Zone */}
            <div className="shrink-0 bg-surface-tinted text-foreground px-5 py-2.5 flex items-center gap-3">
              <div className="leading-none whitespace-nowrap">
                <div className="text-3xl sm:text-4xl font-black font-mono tabular-nums text-foreground">
                  {coveredKm.toFixed(1)}
                  <span className="text-muted-foreground mx-1">/</span>
                  {displayTotalKm.toFixed(1)}
                  <span className="text-sm font-extrabold text-muted-foreground ml-1">KM</span>
                </div>
                <div className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground mt-1">
                  COVERED / TOTAL
                </div>
              </div>
            </div>

            {/* Clock Zone */}
            <div className="shrink-0 bg-card text-foreground px-5 py-2.5 flex items-center gap-2.5 whitespace-nowrap">
              <Clock className="size-6 text-primary shrink-0" />
              <span className="text-3xl sm:text-4xl font-black font-mono tabular-nums">
                {clockText}
              </span>
            </div>
          </header>

          {/* 2. CENTER STAGE: Full-Width Bordered Workspace (Ad / Map / Transit Line Infographic) */}
          <main className="relative flex-1 min-h-0 overflow-hidden bg-surface-sunken">
            {/* VIEW A: Full-Width Video Ad */}
            {displayedStage === "ad" && (
              <div className="relative h-full w-full flex items-center justify-center bg-surface-sunken overflow-hidden">
                {currentAdSrc ? (
                  <>
                    <video
                      ref={videoRef}
                      key={`${currentAdSrc}-${activeAdIndex}`}
                      src={currentAdSrc}
                      autoPlay
                      playsInline
                      onEnded={handleVideoCompleted}
                      onError={handleVideoCompleted}
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute top-3 left-3">
                      <Badge
                        variant="secondary"
                        className="bg-card/90 border border-border text-sm font-bold px-3 py-1"
                      >
                        {currentAd?.title}
                      </Badge>
                    </div>
                    <div className="absolute bottom-3 right-3">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => setAdMuted((m) => !m)}
                      >
                        {adMuted ? (
                          <VolumeX className="size-4" />
                        ) : (
                          <Volume2 className="size-4" />
                        )}
                      </Button>
                    </div>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center text-center gap-2 p-6">
                    <Film className="size-12 text-muted-foreground/60" />
                    <div className="text-2xl font-black text-foreground">
                      VIDEO AD
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* VIEW B: Full-Width Live Route Map */}
            {displayedStage === "map" && (
              <KioskRouteMap
                key={parsedRoute.routeId}
                route={parsedRoute}
                isReturn={Boolean(selectedRoute?.return)}
                stopStatuses={sim.stopStatuses}
                currentStopIndex={sim.isFinished ? parsedRoute.stops.length - 1 : sim.currentSegmentIndex}
                segmentProgress={sim.isFinished ? 0 : sim.segmentProgress}
                speedKmh={sim.speedKmh}
                isPlaying={sim.isPlaying}
                isFinished={sim.isFinished}
                suppressVoice={sim.isPasSpeaking || sim.pasMuted}
                navigationControls={mapNavigationControls}
                onRoadLegsResolved={handleRoadLegsResolved}
              />
            )}

            {/* VIEW C: Full-Width Traditional Transit Route Infographic (Pastel Grid, Zero Scroll) */}
            {displayedStage === "stops" && (
              <div className="h-full w-full flex flex-col bg-surface-tinted overflow-hidden">
                <div className="flex-none flex items-center justify-between border-b border-border bg-card px-5 py-2">
                  <div className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-foreground">
                    <MapPin className="size-4 text-primary" />
                    <span>LIVE ROUTE TIMELINE</span>
                  </div>
                  <div className="text-xs font-mono font-bold text-muted-foreground">
                    {parsedRoute.stops.length} STOPS • {parsedRoute.totalDistanceKm.toFixed(1)} KM TOTAL
                  </div>
                </div>

                <div
                  className={`flex-1 min-h-0 grid auto-rows-fr overflow-hidden ${
                    parsedRoute.stops.length <= 4
                      ? "grid-cols-2 lg:grid-cols-4"
                      : parsedRoute.stops.length <= 8
                        ? "grid-cols-2 sm:grid-cols-4"
                        : parsedRoute.stops.length <= 12
                          ? "grid-cols-3 sm:grid-cols-4"
                          : "grid-cols-3 sm:grid-cols-5"
                  }`}
                >
                  {parsedRoute.stops.map((stop, idx) => {
                    const status = sim.stopStatuses[idx] || "upcoming";
                    const meta = STOP_STATUS_META[status];
                    const isCurrentOrArriving =
                      status === "current" || status === "arriving";
                    const zoneBg =
                      status === "passed"
                        ? "bg-success-subtle/60 text-success-subtle-foreground"
                        : isCurrentOrArriving
                          ? "bg-warning-subtle text-warning-subtle-foreground"
                          : status === "next"
                            ? "bg-info-subtle text-info-subtle-foreground"
                            : "bg-card text-foreground";
                    return (
                      <div
                        key={stop.id}
                        onClick={() => jumpToStop(idx)}
                        className={`relative cursor-pointer border-r border-b border-border px-3 py-2 flex flex-col justify-between gap-1 overflow-hidden transition-colors ${zoneBg}`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`flex size-6 shrink-0 items-center justify-center rounded-full border text-xs font-black ${
                                status === "passed"
                                  ? "border-success bg-success text-success-foreground"
                                  : isCurrentOrArriving
                                    ? "border-primary bg-primary text-primary-foreground"
                                    : status === "next"
                                      ? "border-info bg-card text-foreground"
                                      : "border-border bg-card text-muted-foreground"
                              }`}
                            >
                              {status === "passed" ? (
                                <CheckCircle2 className="size-3.5" />
                              ) : (
                                idx + 1
                              )}
                            </span>
                            <span className="text-xs font-mono font-extrabold opacity-80">
                              {stop.cumulativeDistanceKm.toFixed(1)} KM
                            </span>
                          </div>
                          <Badge
                            variant={meta.badgeVariant}
                            className="text-[11px] font-extrabold px-2 py-0.5 shrink-0"
                          >
                            {meta.label}
                          </Badge>
                        </div>

                        <div className="my-auto text-xl sm:text-2xl lg:text-3xl font-black text-foreground leading-none line-clamp-2 break-words">
                          {stop.name}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </main>

          {/* 3. FOOTER BAR: Traditional Bordered Strip with Pastel PAS & Progress Infographic */}
          <footer className="flex-none grid grid-cols-1 lg:grid-cols-12 border-t-2 border-border divide-y-2 lg:divide-y-0 lg:divide-x-2 divide-border">
            <div
              className={`lg:col-span-8 px-5 py-3 flex items-center gap-4 min-w-0 ${
                sim.isAtStop || sim.isFinished
                  ? "bg-success-subtle text-success-subtle-foreground"
                  : sim.kmToNextStop <= 0.35
                    ? "bg-warning-subtle text-warning-subtle-foreground"
                    : "bg-brand-subtle text-brand-subtle-foreground"
              }`}
            >
              <div className="flex items-end gap-1 h-9 px-2.5 py-2 border border-current/25 bg-card/70 shrink-0">
                <span
                  className={`w-1.5 bg-primary rounded-xs ${
                    sim.isPasSpeaking ? "h-5 animate-pulse" : "h-2"
                  }`}
                />
                <span
                  className={`w-1.5 bg-primary rounded-xs ${
                    sim.isPasSpeaking ? "h-7 animate-pulse" : "h-4"
                  }`}
                />
                <span
                  className={`w-1.5 bg-primary rounded-xs ${
                    sim.isPasSpeaking ? "h-4 animate-pulse" : "h-2.5"
                  }`}
                />
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-xs sm:text-sm font-extrabold uppercase tracking-widest">
                  {sim.isFinished
                    ? "TERMINUS REACHED"
                    : sim.isAtStop
                      ? "CURRENT STOP"
                      : sim.kmToNextStop <= 0.35
                        ? "ARRIVING SOON"
                        : "NEXT STOP"}
                </div>
                <div className="text-3xl sm:text-4xl lg:text-5xl font-black text-foreground tracking-tight truncate">
                  {sim.isAtStop || sim.isFinished
                    ? sim.currentStop?.name || "—"
                    : sim.nextStop?.name || "—"}
                </div>
              </div>
            </div>

            <div className="lg:col-span-4 bg-warning-subtle text-warning-subtle-foreground px-5 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="flex size-12 shrink-0 items-center justify-center border border-current/25 bg-card/70">
                  <Navigation className="size-7" />
                </div>
                <div className="leading-none">
                  <div className="text-xs sm:text-sm font-extrabold uppercase tracking-wider">
                    NEXT STOP IN
                    {sim.etaMinutesToNextStop !== null
                      ? ` • ~${sim.etaMinutesToNextStop} MIN`
                      : ""}
                  </div>
                  <div className="text-4xl sm:text-5xl font-black font-mono tabular-nums text-foreground mt-0.5">
                    {sim.kmToNextStop.toFixed(1)}
                    <span className="text-base font-extrabold ml-1">KM</span>
                  </div>
                </div>
              </div>
            </div>
          </footer>
        </div>
      )}

      {/* MP4 Video Ads Manager (Local-First + Save to Supabase) */}
      <Card>
        <CardHeader className="border-b py-3 flex flex-row flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Film className="size-4 text-primary" />
            <CardTitle className="text-sm">Video Advertisements (.mp4)</CardTitle>
            {isLoadingAds && <Spinner className="size-3.5" />}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,.mp4"
              multiple
              className="hidden"
              onChange={(e) => handleFilesSelected(e.target.files)}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="size-3.5" data-icon="inline-start" />
              <span>Add Local MP4</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveAdsToSupabase}
              disabled={isSavingAds || !effectiveRouteId || !hasUnsavedAdChanges}
            >
              {isSavingAds ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Save className="size-3.5" data-icon="inline-start" />
              )}
              <span>{isSavingAds ? "Saving..." : "Save Ads to Supabase"}</span>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          {videoAds.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface-sunken py-6 text-center">
              <Film className="size-7 text-muted-foreground mb-1.5" />
              <p className="text-xs font-medium text-foreground">
                No MP4 video ads loaded
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {videoAds.map((ad, idx) => (
                <div
                  key={ad.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card p-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-foreground truncate">
                      {idx + 1}. {ad.title}
                    </div>
                    <div className="flex items-center gap-1.5 mt-1">
                      <Badge
                        variant={ad.isSaved ? "secondary" : "outline"}
                        className="text-[10px]"
                      >
                        {ad.isSaved ? "Saved" : "Local"}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground truncate">
                        {ad.fileName}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Switch
                      size="sm"
                      checked={ad.active}
                      onCheckedChange={(checked) => {
                        setVideoAds((prev) =>
                          prev.map((item) =>
                            item.id === ad.id ? { ...item, active: checked } : item
                          )
                        );
                      }}
                      aria-label={`Toggle ${ad.title}`}
                    />
                    <Button
                      type="button"
                      size="icon-xs"
                      variant="ghost"
                      className="text-destructive hover:text-destructive hover:bg-destructive-subtle"
                      onClick={() => handleRemoveAd(ad)}
                      aria-label={`Remove ${ad.title}`}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </PageContainer>
  );
}
