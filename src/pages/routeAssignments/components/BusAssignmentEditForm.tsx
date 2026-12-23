import { useMemo, useState } from "react";
import { cn } from "cn";
import type { IBusWithCameras } from "@/shared/types/bus";
import type { IRoute } from "@/shared/types/route";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import {
  DetailFormFooter,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
import {
  Bus,
  Copy,
  Layers,
  Route as RouteIcon,
} from "lucide-react";

interface BusAssignmentEditFormProps {
  bus: IBusWithCameras;
  availableRoutes: IRoute[];
  initialRouteIds: string[];
  allBuses: IBusWithCameras[];
  assignedRouteIdsByBusId: ReadonlyMap<string, ReadonlySet<string>>;
  assignedBusIdsByRouteId: ReadonlyMap<string, ReadonlySet<string>>;
  isSaving: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onCancel: () => void;
  onSave: (routeIds: string[]) => Promise<void>;
}

function getRouteDisplayNumber(route: IRoute): string {
  if (route.is_split_route && (route.route_number_1 || route.route_number_2)) {
    return `${route.route_number_1 || ""} / ${route.route_number_2 || ""}`.trim();
  }
  return route.route_number || "Untitled";
}

export function BusAssignmentEditForm({
  bus,
  availableRoutes,
  initialRouteIds,
  allBuses,
  assignedRouteIdsByBusId,
  assignedBusIdsByRouteId,
  isSaving,
  onDirtyChange,
  onCancel,
  onSave,
}: BusAssignmentEditFormProps) {
  const initialSet = useMemo(() => new Set(initialRouteIds), [initialRouteIds]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(initialRouteIds)
  );
  const [search, setSearch] = useState("");
  const [versionFilter, setVersionFilter] = useState<"all" | "v1" | "v2">("all");
  const [copySourceBusId, setCopySourceBusId] = useState<string>("");

  const updateSelection = (next: Set<string>) => {
    setSelectedIds(next);
    const changed =
      next.size !== initialSet.size ||
      Array.from(next).some((id) => !initialSet.has(id));
    onDirtyChange(changed);
  };

  const toggleRoute = (routeId: string) => {
    const next = new Set(selectedIds);
    if (next.has(routeId)) {
      next.delete(routeId);
    } else {
      next.add(routeId);
    }
    updateSelection(next);
  };

  const v1Count = useMemo(
    () => availableRoutes.filter((r) => r.version === "1.0").length,
    [availableRoutes]
  );
  const v2Count = useMemo(
    () => availableRoutes.filter((r) => r.version !== "1.0").length,
    [availableRoutes]
  );

  const filteredRoutes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return availableRoutes.filter((route) => {
      if (versionFilter === "v1" && route.version !== "1.0") return false;
      if (versionFilter === "v2" && route.version === "1.0") return false;
      if (!q) return true;
      const num = getRouteDisplayNumber(route).toLowerCase();
      return (
        num.includes(q) ||
        (route.source || "").toLowerCase().includes(q) ||
        (route.destination || "").toLowerCase().includes(q) ||
        (route.via || "").toLowerCase().includes(q)
      );
    });
  }, [availableRoutes, search, versionFilter]);

  const copyableBuses = useMemo(
    () =>
      allBuses.filter(
        (candidate) =>
          candidate.id !== bus.id &&
          (assignedRouteIdsByBusId.get(candidate.id)?.size ?? 0) > 0
      ),
    [allBuses, bus.id, assignedRouteIdsByBusId]
  );

  const copyableBusItems = useMemo(
    () =>
      copyableBuses.map((candidate) => {
        const count = assignedRouteIdsByBusId.get(candidate.id)?.size ?? 0;
        return {
          value: candidate.id,
          label: `${candidate.registration_number} (${count} routes)`,
        };
      }),
    [copyableBuses, assignedRouteIdsByBusId]
  );

  const diff = useMemo(() => {
    let adding = 0;
    let removing = 0;
    for (const id of selectedIds) {
      if (!initialSet.has(id)) adding += 1;
    }
    for (const id of initialSet) {
      if (!selectedIds.has(id)) removing += 1;
    }
    return { adding, removing, isDirty: adding > 0 || removing > 0 };
  }, [selectedIds, initialSet]);

  const selectedVersionMix = useMemo(() => {
    let v1 = 0;
    let v2 = 0;
    for (const route of availableRoutes) {
      if (!selectedIds.has(route.id)) continue;
      if (route.version === "1.0") v1 += 1;
      else v2 += 1;
    }
    return { v1, v2, isMixed: v1 > 0 && v2 > 0 };
  }, [availableRoutes, selectedIds]);

  const handleCopyFromBus = (sourceBusId: string | null) => {
    if (!sourceBusId) return;
    setCopySourceBusId(sourceBusId);
    const sourceRoutes = assignedRouteIdsByBusId.get(sourceBusId);
    if (!sourceRoutes) return;
    const validIds = new Set(availableRoutes.map((r) => r.id));
    const copied = new Set(
      Array.from(sourceRoutes).filter((id) => validIds.has(id))
    );
    updateSelection(copied);
  };

  const handleSelectFiltered = () => {
    const next = new Set(selectedIds);
    for (const route of filteredRoutes) {
      next.add(route.id);
    }
    updateSelection(next);
  };

  const handleClearAll = () => {
    updateSelection(new Set());
  };

  const handleSubmit = async () => {
    await onSave(Array.from(selectedIds));
  };

  return (
    <DetailWorkspacePanel
      mode="edit"
      icon={<Bus />}
      title={`Edit Assignments — ${bus.registration_number}`}
      subtitle="Check the routes that should belong to this bus. Unchecking all routes leaves the bus unassigned."
      badges={
        <>
          <Badge variant="brand" className="tabular-nums">
            {selectedIds.size} selected
          </Badge>
          {diff.adding > 0 && (
            <Badge variant="success" className="tabular-nums">
              +{diff.adding} adding
            </Badge>
          )}
          {diff.removing > 0 && (
            <Badge variant="destructive" className="tabular-nums">
              -{diff.removing} removing
            </Badge>
          )}
        </>
      }
      footer={
        <DetailFormFooter
          onCancel={onCancel}
          onSubmit={handleSubmit}
          submitLabel={`Save Assignments (${selectedIds.size})`}
          submittingLabel="Saving..."
          isSubmitting={isSaving}
          submitDisabled={!diff.isDirty}
          isDirty={diff.isDirty}
          leftContent={
            <span className="tabular-nums">
              {diff.isDirty
                ? `+${diff.adding} adding · -${diff.removing} removing`
                : "No pending changes"}
            </span>
          }
        />
      }
    >
      {selectedVersionMix.isMixed && (
        <Alert variant="warning">
          <Layers />
          <AlertTitle>Mixed V1 &amp; V2 Selection</AlertTitle>
          <AlertDescription>
            You selected {selectedVersionMix.v1} V1 and {selectedVersionMix.v2} V2 route(s). Both can be stored on this bus, and export/Wi-Fi transfer will let you choose which version bundle to generate.
          </AlertDescription>
        </Alert>
      )}

      <DetailSection
        title="Available Routes in Current Scope"
        description="Toggle individual routes or clone an existing bus schedule."
        icon={<RouteIcon />}
        tone="brand"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="xs"
              onClick={handleSelectFiltered}
              disabled={filteredRoutes.length === 0}
            >
              Select Filtered ({filteredRoutes.length})
            </Button>
            <Button
              type="button"
              variant="neutral"
              size="xs"
              onClick={handleClearAll}
              disabled={selectedIds.size === 0}
            >
              Clear All
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <SearchInput
              value={search}
              onChange={setSearch}
              placeholder="Search route number, source, destination, via..."
              containerClassName="min-w-[220px] flex-1"
            />

            {v1Count > 0 && v2Count > 0 && (
              <ToggleGroup
                variant="outline"
                size="sm"
                spacing={0}
                value={[versionFilter]}
                onValueChange={(vals) => {
                  const next = vals[0];
                  if (next === "all" || next === "v1" || next === "v2") {
                    setVersionFilter(next);
                  }
                }}
                aria-label="Filter routes by version"
              >
                <ToggleGroupItem value="all" className="tabular-nums text-xs">
                  All ({availableRoutes.length})
                </ToggleGroupItem>
                <ToggleGroupItem value="v1" className="tabular-nums text-xs">
                  V1 ({v1Count})
                </ToggleGroupItem>
                <ToggleGroupItem value="v2" className="tabular-nums text-xs">
                  V2 ({v2Count})
                </ToggleGroupItem>
              </ToggleGroup>
            )}

            {copyableBuses.length > 0 && (
              <Select
                value={copySourceBusId}
                onValueChange={handleCopyFromBus}
                items={copyableBusItems}
              >
                <SelectTrigger
                  aria-label="Copy assignments from another bus"
                  className="w-56"
                >
                  <Copy className="size-3.5 text-muted-foreground" />
                  <SelectValue placeholder="Copy from bus..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {copyableBuses.map((candidate) => {
                      const count =
                        assignedRouteIdsByBusId.get(candidate.id)?.size ?? 0;
                      return (
                        <SelectItem key={candidate.id} value={candidate.id}>
                          {candidate.registration_number} ({count} routes)
                        </SelectItem>
                      );
                    })}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </div>

          {availableRoutes.length === 0 ? (
            <EmptyState
              icon={<RouteIcon className="size-5 text-muted-foreground" />}
              title="No Routes Available in This Scope"
              description="Create routes first before assigning them to buses."
            />
          ) : filteredRoutes.length === 0 ? (
            <EmptyState
              icon={<RouteIcon className="size-5 text-muted-foreground" />}
              title="No matching routes"
              description="Adjust your search keyword or version filter."
              action={
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setVersionFilter("all");
                  }}
                >
                  Reset Filters
                </Button>
              }
            />
          ) : (
            <div className="max-h-[460px] overflow-y-auto rounded-xl border border-border bg-background">
              <div className="flex flex-col divide-y divide-border">
                {filteredRoutes.map((route) => {
                  const isChecked = selectedIds.has(route.id);
                  const wasAssigned = initialSet.has(route.id);
                  const isAdding = isChecked && !wasAssigned;
                  const isRemoving = !isChecked && wasAssigned;
                  const displayNum = getRouteDisplayNumber(route);
                  const isV1 = route.version === "1.0";
                  const busCount = assignedBusIdsByRouteId.get(route.id)?.size ?? 0;

                  return (
                    <label
                      key={route.id}
                      className={cn(
                        "flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors select-none",
                        isAdding
                          ? "bg-success-subtle/60"
                          : isRemoving
                            ? "bg-destructive-subtle/50"
                            : isChecked
                              ? "bg-surface-tinted"
                              : "hover:bg-surface-hover"
                      )}
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <Checkbox
                          checked={isChecked}
                          onCheckedChange={() => toggleRoute(route.id)}
                          aria-label={`Assign route ${displayNum}`}
                        />
                        <Badge
                          variant={isChecked ? "brand" : "secondary"}
                          className="min-w-14 justify-center font-mono font-bold"
                        >
                          {displayNum}
                        </Badge>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-foreground">
                              {route.source || "—"} → {route.destination || "—"}
                            </span>
                            <Badge variant={isV1 ? "warning" : "info"}>
                              {isV1 ? "V1" : "V2"}
                            </Badge>
                          </div>
                          {route.via && (
                            <span className="truncate text-xs text-muted-foreground">
                              Via: {route.via}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {isAdding && <Badge variant="success">+ Adding</Badge>}
                        {isRemoving && <Badge variant="destructive">- Removing</Badge>}
                        {!isAdding && !isRemoving && isChecked && (
                          <Badge variant="outline">Assigned</Badge>
                        )}
                        <Badge variant="secondary" className="tabular-nums">
                          {busCount} {busCount === 1 ? "bus" : "buses"}
                        </Badge>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </DetailSection>
    </DetailWorkspacePanel>
  );
}
