import { useMemo, useState } from "react";
import { cn } from "cn";
import type { IBusWithCameras } from "@/shared/types/bus";
import type { IRoute } from "@/shared/types/route";
import type { BulkAssignmentMode } from "@/shared/types/routeAssignment";
import { computeBulkAssignmentImpact } from "@/features/routeAssignments/services/routeAssignmentService";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import {
  DetailFormFooter,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
import {
  AlertTriangle,
  Bus,
  MinusCircle,
  PlusCircle,
  RefreshCw,
  Route as RouteIcon,
  Waypoints,
  Wifi,
} from "lucide-react";

interface BulkRouteAssignmentStudioProps {
  buses: IBusWithCameras[];
  routes: IRoute[];
  initialBusIds: string[];
  assignedRouteIdsByBusId: ReadonlyMap<string, ReadonlySet<string>>;
  assignedBusIdsByRouteId: ReadonlyMap<string, ReadonlySet<string>>;
  isSubmitting: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onApply: (params: {
    busIds: string[];
    routeIds: string[];
    mode: BulkAssignmentMode;
  }) => Promise<void>;
}

const MODE_OPTIONS: Array<{
  value: BulkAssignmentMode;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    value: "add",
    title: "Add / Append",
    description: "Keep existing routes on each bus and append selected routes.",
    icon: PlusCircle,
    activeClass: "border-brand-border bg-brand-subtle/70",
  },
  {
    value: "replace",
    title: "Replace All",
    description: "Overwrite each selected bus's routes with only this selection.",
    icon: RefreshCw,
    activeClass: "border-warning/60 bg-warning-subtle/70",
  },
  {
    value: "remove",
    title: "Remove Routes",
    description: "Unassign selected routes from all selected buses.",
    icon: MinusCircle,
    activeClass: "border-destructive/60 bg-destructive-subtle/70",
  },
];

function getRouteDisplayNumber(route: IRoute): string {
  if (route.is_split_route && (route.route_number_1 || route.route_number_2)) {
    return `${route.route_number_1 || ""} / ${route.route_number_2 || ""}`.trim();
  }
  return route.route_number || "Untitled";
}

export function BulkRouteAssignmentStudio({
  buses,
  routes,
  initialBusIds,
  assignedRouteIdsByBusId,
  assignedBusIdsByRouteId,
  isSubmitting,
  onDirtyChange,
  onCancel,
  onApply,
}: BulkRouteAssignmentStudioProps) {
  const [mode, setMode] = useState<BulkAssignmentMode>("add");
  const [selectedBusIds, setSelectedBusIds] = useState<Set<string>>(
    () => new Set(initialBusIds)
  );
  const [selectedRouteIds, setSelectedRouteIds] = useState<Set<string>>(
    () => new Set()
  );

  const [busSearch, setBusSearch] = useState("");
  const [busFilter, setBusFilter] = useState<"all" | "unassigned" | "wifi">("all");
  const [routeSearch, setRouteSearch] = useState("");
  const [routeVersionFilter, setRouteVersionFilter] = useState<"all" | "v1" | "v2">("all");

  const markDirty = (nextBuses: Set<string>, nextRoutes: Set<string>) => {
    onDirtyChange(nextBuses.size > 0 && (nextRoutes.size > 0 || mode === "replace"));
  };

  const toggleBus = (busId: string) => {
    const next = new Set(selectedBusIds);
    if (next.has(busId)) next.delete(busId);
    else next.add(busId);
    setSelectedBusIds(next);
    markDirty(next, selectedRouteIds);
  };

  const toggleRoute = (routeId: string) => {
    const next = new Set(selectedRouteIds);
    if (next.has(routeId)) next.delete(routeId);
    else next.add(routeId);
    setSelectedRouteIds(next);
    markDirty(selectedBusIds, next);
  };

  const filteredBuses = useMemo(() => {
    const q = busSearch.trim().toLowerCase();
    return buses.filter((bus) => {
      const assignedCount = assignedRouteIdsByBusId.get(bus.id)?.size ?? 0;
      if (busFilter === "unassigned" && assignedCount > 0) return false;
      if (busFilter === "wifi" && !bus.wifi_ip) return false;
      if (!q) return true;
      return (
        bus.registration_number.toLowerCase().includes(q) ||
        (bus.wifi_ip || "").toLowerCase().includes(q) ||
        (bus.device_id || "").toLowerCase().includes(q)
      );
    });
  }, [buses, busSearch, busFilter, assignedRouteIdsByBusId]);

  const v1Count = useMemo(
    () => routes.filter((r) => r.version === "1.0").length,
    [routes]
  );
  const v2Count = useMemo(
    () => routes.filter((r) => r.version !== "1.0").length,
    [routes]
  );

  const filteredRoutes = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    return routes.filter((route) => {
      if (routeVersionFilter === "v1" && route.version !== "1.0") return false;
      if (routeVersionFilter === "v2" && route.version === "1.0") return false;
      if (!q) return true;
      const num = getRouteDisplayNumber(route).toLowerCase();
      return (
        num.includes(q) ||
        (route.source || "").toLowerCase().includes(q) ||
        (route.destination || "").toLowerCase().includes(q) ||
        (route.via || "").toLowerCase().includes(q)
      );
    });
  }, [routes, routeSearch, routeVersionFilter]);

  const impact = useMemo(
    () =>
      computeBulkAssignmentImpact(
        Array.from(selectedBusIds),
        Array.from(selectedRouteIds),
        mode,
        assignedRouteIdsByBusId
      ),
    [selectedBusIds, selectedRouteIds, mode, assignedRouteIdsByBusId]
  );

  const canSubmit =
    selectedBusIds.size > 0 &&
    (mode === "replace" ? true : selectedRouteIds.size > 0);

  const hasEffect = impact.toAdd > 0 || impact.toRemove > 0;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    await onApply({
      busIds: Array.from(selectedBusIds),
      routeIds: Array.from(selectedRouteIds),
      mode,
    });
  };

  const submitLabel =
    mode === "add"
      ? `Assign to ${selectedBusIds.size} ${selectedBusIds.size === 1 ? "Bus" : "Buses"}`
      : mode === "replace"
        ? `Replace on ${selectedBusIds.size} ${selectedBusIds.size === 1 ? "Bus" : "Buses"}`
        : `Remove from ${selectedBusIds.size} ${selectedBusIds.size === 1 ? "Bus" : "Buses"}`;

  return (
    <DetailWorkspacePanel
      mode="create"
      icon={<Waypoints />}
      title="Bulk Route Assignment Studio"
      subtitle="Select multiple buses and multiple routes to assign, replace, or remove in a single atomic operation."
      badges={
        <>
          <Badge variant="brand" className="tabular-nums">
            {selectedBusIds.size} {selectedBusIds.size === 1 ? "bus" : "buses"}
          </Badge>
          <Badge variant="info" className="tabular-nums">
            {selectedRouteIds.size} {selectedRouteIds.size === 1 ? "route" : "routes"}
          </Badge>
        </>
      }
      footer={
        <DetailFormFooter
          onCancel={onCancel}
          onSubmit={handleSubmit}
          submitLabel={submitLabel}
          submittingLabel="Applying..."
          isSubmitting={isSubmitting}
          submitDisabled={!canSubmit || !hasEffect}
          isDirty={canSubmit && hasEffect}
          leftContent={
            <span className="tabular-nums">
              {canSubmit
                ? `+${impact.toAdd} new · -${impact.toRemove} removed`
                : "Select target buses and routes to preview impact"}
            </span>
          }
        />
      }
    >
      {/* Step 1: Operation Mode */}
      <DetailSection
        title="1. Assignment Operation"
        description="Choose how selected routes should be applied to the selected buses."
        icon={<Waypoints />}
        tone={mode === "remove" ? "destructive" : mode === "replace" ? "warning" : "brand"}
      >
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {MODE_OPTIONS.map((option) => {
            const Icon = option.icon;
            const active = mode === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setMode(option.value)}
                aria-pressed={active}
                className={cn(
                  "flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-all outline-none",
                  "focus-visible:ring-2 focus-visible:ring-ring/60",
                  active
                    ? option.activeClass
                    : "border-border bg-background hover:border-brand-border/60 hover:bg-surface-hover"
                )}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Icon className="size-4 shrink-0 text-foreground" />
                    <span className="text-sm font-semibold text-foreground">
                      {option.title}
                    </span>
                  </div>
                  {active && (
                    <Badge
                      variant={
                        option.value === "remove"
                          ? "destructive"
                          : option.value === "replace"
                            ? "warning"
                            : "brand"
                      }
                    >
                      Active
                    </Badge>
                  )}
                </div>
                <p className="text-xs leading-snug text-muted-foreground">
                  {option.description}
                </p>
              </button>
            );
          })}
        </div>
      </DetailSection>

      {/* Step 2: Dual Multi-Select Picker (Buses x Routes) */}
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        {/* Left Picker: Target Buses */}
        <DetailSection
          title="2. Target Buses"
          description="Select one or more buses in the active scope."
          icon={<Bus />}
          tone="brand"
          actions={
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => {
                  const next = new Set(selectedBusIds);
                  for (const b of filteredBuses) next.add(b.id);
                  setSelectedBusIds(next);
                  markDirty(next, selectedRouteIds);
                }}
                disabled={filteredBuses.length === 0}
              >
                All ({filteredBuses.length})
              </Button>
              <Button
                type="button"
                variant="neutral"
                size="xs"
                onClick={() => {
                  const next = new Set<string>();
                  setSelectedBusIds(next);
                  markDirty(next, selectedRouteIds);
                }}
                disabled={selectedBusIds.size === 0}
              >
                Clear
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-2.5">
            <SearchInput
              value={busSearch}
              onChange={setBusSearch}
              placeholder="Search reg no, Wi-Fi IP..."
              containerClassName="w-full"
            />
            <ToggleGroup
              variant="outline"
              size="sm"
              spacing={0}
              value={[busFilter]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "all" || next === "unassigned" || next === "wifi") {
                  setBusFilter(next);
                }
              }}
              className="w-full"
              aria-label="Filter target buses"
            >
              <ToggleGroupItem value="all" className="flex-1 text-xs">
                All
              </ToggleGroupItem>
              <ToggleGroupItem value="unassigned" className="flex-1 text-xs">
                Unassigned (0)
              </ToggleGroupItem>
              <ToggleGroupItem value="wifi" className="flex-1 text-xs">
                Has Wi-Fi IP
              </ToggleGroupItem>
            </ToggleGroup>

            {filteredBuses.length === 0 ? (
              <EmptyState
                icon={<Bus className="size-5 text-muted-foreground" />}
                title="No matching buses"
                description="Adjust the search query or filter."
              />
            ) : (
              <div className="max-h-80 overflow-y-auto rounded-xl border border-border bg-background">
                <div className="flex flex-col divide-y divide-border">
                  {filteredBuses.map((bus) => {
                    const checked = selectedBusIds.has(bus.id);
                    const count = assignedRouteIdsByBusId.get(bus.id)?.size ?? 0;
                    return (
                      <label
                        key={bus.id}
                        className={cn(
                          "flex cursor-pointer items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors select-none",
                          checked ? "bg-surface-tinted" : "hover:bg-surface-hover"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleBus(bus.id)}
                            aria-label={`Select bus ${bus.registration_number}`}
                          />
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {bus.registration_number}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <Wifi className="size-3 shrink-0" />
                              <span className="truncate font-mono">
                                {bus.wifi_ip || "No Wi-Fi IP"}
                              </span>
                            </div>
                          </div>
                        </div>
                        <Badge
                          variant={count > 0 ? "secondary" : "outline"}
                          className="shrink-0 tabular-nums"
                        >
                          {count} {count === 1 ? "route" : "routes"}
                        </Badge>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </DetailSection>

        {/* Right Picker: Target Routes */}
        <DetailSection
          title="3. Routes to Apply"
          description="Select multiple routes to assign, replace, or remove."
          icon={<RouteIcon />}
          tone="info"
          actions={
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="secondary"
                size="xs"
                onClick={() => {
                  const next = new Set(selectedRouteIds);
                  for (const r of filteredRoutes) next.add(r.id);
                  setSelectedRouteIds(next);
                  markDirty(selectedBusIds, next);
                }}
                disabled={filteredRoutes.length === 0}
              >
                All ({filteredRoutes.length})
              </Button>
              <Button
                type="button"
                variant="neutral"
                size="xs"
                onClick={() => {
                  const next = new Set<string>();
                  setSelectedRouteIds(next);
                  markDirty(selectedBusIds, next);
                }}
                disabled={selectedRouteIds.size === 0}
              >
                Clear
              </Button>
            </div>
          }
        >
          <div className="flex flex-col gap-2.5">
            <SearchInput
              value={routeSearch}
              onChange={setRouteSearch}
              placeholder="Search route no, source, destination..."
              containerClassName="w-full"
            />
            {v1Count > 0 && v2Count > 0 && (
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                value={[routeVersionFilter]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (next === "all" || next === "v1" || next === "v2") {
                    setRouteVersionFilter(next);
                  }
                }}
                className="w-full"
                aria-label="Filter routes by version"
              >
                <ToggleGroupItem value="all" className="flex-1 tabular-nums text-xs">
                  All ({routes.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="v1" className="flex-1 tabular-nums text-xs">
                  V1 ({v1Count})
                </ToggleGroupItem>
                <ToggleGroupItem value="v2" className="flex-1 tabular-nums text-xs">
                  V2 ({v2Count})
                </ToggleGroupItem>
              </ToggleGroup>
            )}

            {filteredRoutes.length === 0 ? (
              <EmptyState
                icon={<RouteIcon className="size-5 text-muted-foreground" />}
                title="No matching routes"
                description="Adjust the search query or version filter."
              />
            ) : (
              <div className="max-h-80 overflow-y-auto rounded-xl border border-border bg-background">
                <div className="flex flex-col divide-y divide-border">
                  {filteredRoutes.map((route) => {
                    const checked = selectedRouteIds.has(route.id);
                    const displayNum = getRouteDisplayNumber(route);
                    const isV1 = route.version === "1.0";
                    const busCount = assignedBusIdsByRouteId.get(route.id)?.size ?? 0;

                    return (
                      <label
                        key={route.id}
                        className={cn(
                          "flex cursor-pointer items-center justify-between gap-2.5 px-3.5 py-2.5 transition-colors select-none",
                          checked ? "bg-surface-tinted" : "hover:bg-surface-hover"
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <Checkbox
                            checked={checked}
                            onCheckedChange={() => toggleRoute(route.id)}
                            aria-label={`Select route ${displayNum}`}
                          />
                          <Badge
                            variant={checked ? "brand" : "secondary"}
                            className="min-w-12 justify-center font-mono font-bold"
                          >
                            {displayNum}
                          </Badge>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-semibold text-foreground">
                              {route.source || "—"} → {route.destination || "—"}
                            </div>
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                              <span>{isV1 ? "V1" : "V2"}</span>
                              {route.via && (
                                <span className="truncate">· Via {route.via}</span>
                              )}
                            </div>
                          </div>
                        </div>
                        <Badge variant="outline" className="shrink-0 tabular-nums">
                          {busCount} {busCount === 1 ? "bus" : "buses"}
                        </Badge>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </DetailSection>
      </div>

      {/* Step 3: Live Impact Preview */}
      {canSubmit && (
        <Alert
          variant={
            mode === "remove"
              ? "destructive"
              : mode === "replace"
                ? "warning"
                : "default"
          }
        >
          <AlertTriangle />
          <AlertTitle>Assignment Impact Preview</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2 pt-1">
            <span>
              Targeting <strong>{impact.busesAffected}</strong>{" "}
              {impact.busesAffected === 1 ? "bus" : "buses"} and{" "}
              <strong>{impact.routesTargeted}</strong>{" "}
              {impact.routesTargeted === 1 ? "route" : "routes"}:
            </span>
            {impact.toAdd > 0 && (
              <Badge variant="success" className="tabular-nums">
                +{impact.toAdd} new assignment(s)
              </Badge>
            )}
            {impact.toRemove > 0 && (
              <Badge variant="destructive" className="tabular-nums">
                -{impact.toRemove} removed
              </Badge>
            )}
            {mode === "add" && impact.alreadyAssigned > 0 && (
              <Badge variant="secondary" className="tabular-nums">
                {impact.alreadyAssigned} already assigned (skipped)
              </Badge>
            )}
            {!hasEffect && (
              <Badge variant="outline">
                No changes needed — selected buses already match
              </Badge>
            )}
          </AlertDescription>
        </Alert>
      )}
    </DetailWorkspacePanel>
  );
}
