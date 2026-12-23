import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { IBusWithCameras } from "@/shared/types/bus";
import type { IRoute } from "@/shared/types/route";
import type { IBusRouteAssignment } from "@/shared/types/routeAssignment";
import { formatDate } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import {
  DetailMetricGrid,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
import { RouteExportButton } from "@/pages/routes/components/RouteExportButton";
import {
  Bus,
  Calendar,
  Copy,
  Database,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  Route as RouteIcon,
  Trash2,
  Waypoints,
  Wifi,
  X,
} from "lucide-react";

interface BusAssignmentDetailViewProps {
  bus: IBusWithCameras | null;
  assignedRoutes: IRoute[];
  assignmentRows: IBusRouteAssignment[];
  scopeSubtitle: string;
  routeLinkBasePath: string;
  migrated: boolean;
  canManage: boolean;
  canUsePAS: boolean;
  canWifiTransfer: boolean;
  isExporting: boolean;
  isRemovingSingle: boolean;
  pasManualStop: "0" | "1" | "2";
  onPasManualStopChange: (value: "0" | "1" | "2") => void;
  onEdit: () => void;
  onOpenBulkAssign: () => void;
  onExport: (format: "pis" | "pas") => void;
  onPushWifi: () => void;
  onRemoveRoute: (route: IRoute) => void;
  onClearAll: () => void;
}

function getRouteDisplayNumber(route: IRoute): string {
  if (route.is_split_route && (route.route_number_1 || route.route_number_2)) {
    return `${route.route_number_1 || ""} / ${route.route_number_2 || ""}`.trim();
  }
  return route.route_number || "Untitled";
}

function getStopsCount(route: IRoute): number {
  if (Array.isArray(route.stops)) return route.stops.length;
  if (typeof route.stops === "string") {
    try {
      const parsed = JSON.parse(route.stops);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }
  return 0;
}

export function BusAssignmentDetailView({
  bus,
  assignedRoutes,
  assignmentRows,
  scopeSubtitle,
  routeLinkBasePath,
  migrated,
  canManage,
  canUsePAS,
  canWifiTransfer,
  isExporting,
  isRemovingSingle,
  pasManualStop,
  onPasManualStopChange,
  onEdit,
  onOpenBulkAssign,
  onExport,
  onPushWifi,
  onRemoveRoute,
  onClearAll,
}: BusAssignmentDetailViewProps) {
  const [routeSearch, setRouteSearch] = useState("");

  const v1Count = useMemo(
    () => assignedRoutes.filter((r) => r.version === "1.0").length,
    [assignedRoutes]
  );
  const v2Count = useMemo(
    () => assignedRoutes.filter((r) => r.version !== "1.0").length,
    [assignedRoutes]
  );

  const lastAssignedAt = useMemo(() => {
    if (assignmentRows.length === 0) return null;
    const timestamps = assignmentRows
      .map((r) => r.updated_at || r.created_at)
      .filter(Boolean)
      .sort();
    return timestamps[timestamps.length - 1] || null;
  }, [assignmentRows]);

  const filteredRoutes = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    if (!q) return assignedRoutes;
    return assignedRoutes.filter((r) => {
      const num = getRouteDisplayNumber(r).toLowerCase();
      return (
        num.includes(q) ||
        (r.source || "").toLowerCase().includes(q) ||
        (r.destination || "").toLowerCase().includes(q) ||
        (r.via || "").toLowerCase().includes(q)
      );
    });
  }, [assignedRoutes, routeSearch]);

  const copyIp = async (ip: string) => {
    try {
      await navigator.clipboard.writeText(ip);
      notify.info(`Copied Wi-Fi IP: ${ip}`);
    } catch {
      notify.error("Failed to copy Wi-Fi IP");
    }
  };

  if (!bus) {
    return (
      <DetailWorkspacePanel
        isEmpty
        emptyIcon={<Waypoints className="size-5 text-muted-foreground" />}
        emptyTitle="Select a bus to manage route assignments"
        emptyDescription="Pick any bus from the left panel to inspect its assigned routes and trigger 1-click export or Wi-Fi transfer, or open Bulk Assign to map multiple routes to multiple buses at once."
        emptyAction={
          canManage ? (
            <Button size="sm" onClick={onOpenBulkAssign}>
              <Plus data-icon="inline-start" />
              Bulk Assign Routes
            </Button>
          ) : undefined
        }
      />
    );
  }

  const hasAssignedRoutes = assignedRoutes.length > 0;
  const hasMixedVersions = v1Count > 0 && v2Count > 0;

  return (
    <DetailWorkspacePanel
      mode="view"
      icon={<Bus />}
      title={bus.registration_number}
      subtitle={scopeSubtitle}
      badges={
        <>
          <Badge variant={bus.active !== false ? "success" : "secondary"}>
            {bus.active !== false ? "Active" : "Inactive"}
          </Badge>
          <Badge variant={hasAssignedRoutes ? "brand" : "outline"} className="tabular-nums">
            {assignedRoutes.length} {assignedRoutes.length === 1 ? "route" : "routes"}
          </Badge>
          {bus.wifi_ip ? (
            <Badge variant="info" className="font-mono">
              {bus.wifi_ip}
            </Badge>
          ) : (
            <Badge variant="warning">No Wi-Fi IP</Badge>
          )}
        </>
      }
      actions={
        <>
          {hasAssignedRoutes && (
            <RouteExportButton
              selectedCount={assignedRoutes.length}
              isExporting={isExporting}
              canUsePAS={canUsePAS}
              pasManualStop={pasManualStop}
              onPasManualStopChange={onPasManualStopChange}
              onExport={onExport}
            />
          )}
          {hasAssignedRoutes && canWifiTransfer && (
            <Button
              size="sm"
              onClick={onPushWifi}
              disabled={isExporting}
              title={
                bus.wifi_ip
                  ? `Export assigned routes & connect to ${bus.wifi_ip}`
                  : "Export assigned routes & open Wi-Fi Transfer"
              }
            >
              {isExporting ? (
                <Spinner data-icon="inline-start" />
              ) : (
                <Wifi data-icon="inline-start" />
              )}
              <span>Push via Wi-Fi</span>
            </Button>
          )}
          {canManage && (
            <Button
              variant="secondary"
              size="sm"
              onClick={onEdit}
              disabled={!migrated}
            >
              <Pencil data-icon="inline-start" />
              Edit Assignments
            </Button>
          )}
          {canManage && hasAssignedRoutes && (
            <Button
              variant="destructive"
              size="sm"
              onClick={onClearAll}
              disabled={!migrated}
            >
              <Trash2 data-icon="inline-start" />
              Unassign All
            </Button>
          )}
        </>
      }
    >
      {!migrated && (
        <Alert variant="warning">
          <Database />
          <AlertTitle>Database Migration Required for Route Assignments</AlertTitle>
          <AlertDescription>
            Run{" "}
            <code className="rounded bg-surface-sunken px-1 py-0.5 font-mono text-xs text-foreground">
              supabase/migrations/20261222_create_route_assignments.sql
            </code>{" "}
            in your Supabase SQL Editor to enable bus-to-route assignments.
          </AlertDescription>
        </Alert>
      )}

      {hasMixedVersions && (
        <Alert variant="warning">
          <Layers />
          <AlertTitle>Mixed V1 &amp; V2 Routes Assigned</AlertTitle>
          <AlertDescription>
            This bus currently has {v1Count} V1 and {v2Count} V2 route(s). When exporting or pushing over Wi-Fi, you will be prompted to pick V1 or V2 format.
          </AlertDescription>
        </Alert>
      )}

      <DetailMetricGrid
        items={[
          {
            label: "Assigned Routes",
            value: assignedRoutes.length.toLocaleString(),
            caption: hasAssignedRoutes
              ? "Ready for export & Wi-Fi transfer"
              : "No routes assigned yet",
            icon: <RouteIcon />,
            tone: hasAssignedRoutes ? "brand" : "neutral",
          },
          {
            label: "Version Breakdown",
            value:
              hasAssignedRoutes
                ? `${v2Count} V2 · ${v1Count} V1`
                : "—",
            caption: hasMixedVersions
              ? "Mixed versions assigned"
              : v2Count > 0
                ? "V2 / PAS compatible"
                : v1Count > 0
                  ? "Legacy V1 format"
                  : "Assign routes to view mix",
            icon: <Layers />,
            tone: hasMixedVersions ? "warning" : "info",
          },
          {
            label: "Wi-Fi Hotspot IP",
            value: bus.wifi_ip ? (
              <span className="inline-flex items-center gap-1.5 font-mono text-sm">
                <span>{bus.wifi_ip}</span>
                <button
                  type="button"
                  onClick={() => copyIp(bus.wifi_ip!)}
                  className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-surface-hover hover:text-foreground"
                  aria-label="Copy bus Wi-Fi IP"
                  title="Copy Wi-Fi IP"
                >
                  <Copy className="size-3.5" />
                </button>
              </span>
            ) : (
              "Not configured"
            ),
            caption: bus.wifi_ip
              ? "Auto-filled in Wi-Fi Transfer"
              : "Defaults to 192.168.4.1 on transfer",
            icon: <Wifi />,
            tone: bus.wifi_ip ? "success" : "warning",
          },
          {
            label: "Last Updated",
            value: lastAssignedAt ? formatDate(lastAssignedAt) : "Never",
            caption: bus.device_id ? `Device: ${bus.device_id}` : "No device ID",
            icon: <Calendar />,
            tone: "neutral",
          },
        ]}
      />

      <DetailSection
        title="Assigned Routes"
        description="Routes linked to this bus are automatically bundled when you click Export or Push via Wi-Fi."
        icon={<Waypoints />}
        tone={hasAssignedRoutes ? "brand" : "neutral"}
        actions={
          <div className="flex items-center gap-2">
            {assignedRoutes.length > 4 && (
              <SearchInput
                value={routeSearch}
                onChange={setRouteSearch}
                placeholder="Filter assigned routes..."
                containerClassName="w-56"
              />
            )}
            {canManage && (
              <Button
                variant="secondary"
                size="xs"
                onClick={onEdit}
                disabled={!migrated}
              >
                <Plus data-icon="inline-start" />
                {hasAssignedRoutes ? "Add / Edit" : "Assign Routes"}
              </Button>
            )}
          </div>
        }
      >
        {!hasAssignedRoutes ? (
          <EmptyState
            icon={<RouteIcon className="size-5 text-muted-foreground" />}
            title="No Routes Assigned to This Bus"
            description="A bus can hold zero, one, or many routes. Assign routes to this bus so exporting or Wi-Fi transfer takes a single click."
            action={
              canManage ? (
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button size="sm" onClick={onEdit} disabled={!migrated}>
                    <Plus data-icon="inline-start" />
                    Assign Routes to {bus.registration_number}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={onOpenBulkAssign}
                    disabled={!migrated}
                  >
                    <Waypoints data-icon="inline-start" />
                    Bulk Assign Multiple Buses
                  </Button>
                </div>
              ) : undefined
            }
          />
        ) : filteredRoutes.length === 0 ? (
          <EmptyState
            icon={<RouteIcon className="size-5 text-muted-foreground" />}
            title="No matching assigned routes"
            description="Try a different route number, source, or destination keyword."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setRouteSearch("")}
              >
                Clear Filter
              </Button>
            }
          />
        ) : (
          <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-background">
            {filteredRoutes.map((route) => {
              const displayNum = getRouteDisplayNumber(route);
              const stopsCount = getStopsCount(route);
              const isV1 = route.version === "1.0";

              return (
                <div
                  key={route.id}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-surface-hover"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <Badge
                      variant="brand"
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
                        {route.return && <Badge variant="secondary">Return</Badge>}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        {route.via && <span className="truncate">Via: {route.via}</span>}
                        {stopsCount > 0 && (
                          <span className="tabular-nums">{stopsCount} stops</span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <Button
                      variant="neutral"
                      size="icon-xs"
                      render={
                        <Link to={`${routeLinkBasePath}?routeId=${route.id}`} />
                      }
                      nativeButton={false}
                      aria-label={`Inspect route ${displayNum}`}
                      title="Open route details"
                    >
                      <ExternalLink />
                    </Button>
                    {canManage && (
                      <Button
                        variant="neutral"
                        size="icon-xs"
                        onClick={() => onRemoveRoute(route)}
                        disabled={isRemovingSingle || !migrated}
                        aria-label={`Unassign route ${displayNum}`}
                        title="Unassign route from this bus"
                        className="text-muted-foreground hover:border-destructive/40 hover:bg-destructive-subtle hover:text-destructive-subtle-foreground"
                      >
                        <X />
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </DetailSection>
    </DetailWorkspacePanel>
  );
}
