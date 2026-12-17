import { useMemo, useState, useEffect } from "react";
import {
  Table,
  TableHeader,
  TableBody,
  TableHead,
  TableRow,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ActionTooltip } from "@/components/common/ActionTooltip";
import { DataTablePagination } from "@/components/common/DataTablePagination";
import { EmptyState } from "@/components/common/StateFeedback";
import { formatDate } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import {
  formatPacketAge,
  getBusTelemetryStatus,
  type BusTelemetryStatus,
} from "@/features/buses/services/busTelemetryService";
import type { IBusTelemetryLatest, IBusWithCameras } from "@/shared/types/bus";
import { Activity, Bus, Camera, Copy, Gauge, Pencil, Trash2, Wifi } from "lucide-react";

const TELEMETRY_BADGE_MAP: Record<
  BusTelemetryStatus,
  { label: string; variant: "success" | "info" | "destructive" | "warning" | "secondary" }
> = {
  moving: { label: "Moving", variant: "success" },
  idle: { label: "Idle", variant: "info" },
  fault: { label: "Fault", variant: "destructive" },
  offline: { label: "Offline", variant: "warning" },
  none: { label: "No Signal", variant: "secondary" },
};

interface BusTableProps {
  buses: IBusWithCameras[];
  isLoading?: boolean;
  canManage?: boolean;
  canUseITMS?: boolean;
  telemetryByBusId?: Map<string, IBusTelemetryLatest>;
  onOpenTelemetry?: (bus: IBusWithCameras) => void;
  onEdit: (bus: IBusWithCameras) => void;
  onDelete: (bus: IBusWithCameras) => void;
  selectedBusIds?: string[];
  onToggleSelect?: (id: string) => void;
  onSelectAll?: (checked: boolean) => void;
}

export function BusTable({
  buses,
  isLoading = false,
  canManage = false,
  canUseITMS = false,
  telemetryByBusId,
  onOpenTelemetry,
  onEdit,
  onDelete,
  selectedBusIds = [],
  onToggleSelect,
  onSelectAll,
}: BusTableProps) {
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!canUseITMS) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [canUseITMS]);

  const showActions = canManage || (canUseITMS && Boolean(onOpenTelemetry));

  const showSelection = Boolean(onToggleSelect);
  const allSelected =
    buses.length > 0 && buses.every((b) => selectedBusIds.includes(b.id));

  const totalPages = Math.max(1, Math.ceil(buses.length / pageSize));

  useEffect(() => {
    setCurrentPage(1);
  }, [buses.length, pageSize]);

  const paginatedBuses = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return buses.slice(start, start + pageSize);
  }, [buses, currentPage, pageSize]);

  const copyIp = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      notify.info(`Copied ${label}: ${value}`);
    } catch {
      notify.error("Failed to copy to clipboard");
    }
  };

  if (isLoading) {
    return (
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="space-y-3 p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (buses.length === 0) {
    return (
      <EmptyState
        icon={<Bus className="size-5 text-brand-text" />}
        title="No buses registered"
        description="No buses match the current depot or search criteria. Register a bus to assign its Wi-Fi IP and camera IP addresses."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card shadow-surface">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {showSelection && (
              <TableHead className="w-10 text-center">
                <Checkbox
                  checked={allSelected}
                  onCheckedChange={(checked) => onSelectAll?.(Boolean(checked))}
                  aria-label="Select all buses"
                />
              </TableHead>
            )}
            <TableHead className="w-[200px]">Registration Number</TableHead>
            <TableHead className="w-[180px]">Wi-Fi IP Address</TableHead>
            <TableHead>Attached Cameras</TableHead>
            {canUseITMS && <TableHead className="w-[190px]">Live CAN &amp; GPS</TableHead>}
            <TableHead className="w-[100px]">Status</TableHead>
            <TableHead className="w-[130px]">Registered</TableHead>
            {showActions && <TableHead className="w-[130px] text-right">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {paginatedBuses.map((bus) => {
            const cameras = bus.bus_cameras || [];
            const isSelected = selectedBusIds.includes(bus.id);
            return (
              <TableRow key={bus.id} data-state={isSelected ? "selected" : undefined}>
                {showSelection && (
                  <TableCell className="py-3 text-center align-top">
                    <Checkbox
                      checked={isSelected}
                      onCheckedChange={() => onToggleSelect?.(bus.id)}
                      aria-label={`Select bus ${bus.registration_number}`}
                    />
                  </TableCell>
                )}
                <TableCell className="py-3 align-top">
                  <div className="flex items-center gap-2">
                    <div className="flex size-7 shrink-0 items-center justify-center rounded-md border border-brand-border/60 bg-brand-subtle text-brand-subtle-foreground">
                      <Bus className="size-3.5" />
                    </div>
                    <div className="min-w-0">
                      <span className="block font-mono text-xs font-semibold text-foreground">
                        {bus.registration_number}
                      </span>
                      {canUseITMS && bus.device_id && (
                        <span className="block truncate font-mono text-[11px] text-muted-foreground">
                          OBU: {bus.device_id}
                        </span>
                      )}
                    </div>
                  </div>
                </TableCell>

                <TableCell className="py-3 align-top">
                  {bus.wifi_ip ? (
                    <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-sunken px-2 py-0.5">
                      <Wifi className="size-3 shrink-0 text-success" />
                      <span className="font-mono text-xs tabular-nums text-foreground">
                        {bus.wifi_ip}
                      </span>
                      <ActionTooltip label="Copy Wi-Fi IP">
                        <Button
                          type="button"
                          variant="neutral"
                          size="icon-xs"
                          onClick={() => copyIp(bus.wifi_ip!, "Wi-Fi IP")}
                          aria-label={`Copy Wi-Fi IP ${bus.wifi_ip}`}
                        >
                          <Copy className="size-3" />
                        </Button>
                      </ActionTooltip>
                    </div>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </TableCell>

                <TableCell className="py-3 align-top">
                  {cameras.length === 0 ? (
                    <span className="text-xs text-muted-foreground">No cameras attached</span>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {cameras.map((cam) => {
                        const metaParts = [
                          cam.label,
                          cam.maker,
                          cam.serial_number ? `SN: ${cam.serial_number}` : null,
                        ].filter(Boolean);

                        return (
                          <div
                            key={cam.id}
                            className="inline-flex items-center gap-1.5 rounded-md border border-brand-border/50 bg-surface-tinted/50 px-2 py-0.5 text-xs"
                            title={metaParts.length > 0 ? metaParts.join(" • ") : undefined}
                          >
                            <Camera className="size-3 shrink-0 text-brand-text" />
                            {cam.label && (
                              <span className="font-medium text-foreground">
                                {cam.label}:
                              </span>
                            )}
                            <span className="font-mono tabular-nums text-foreground">
                              {cam.camera_ip}
                            </span>
                            {(cam.maker || cam.serial_number) && (
                              <span className="hidden text-muted-foreground xl:inline">
                                ({[cam.maker, cam.serial_number].filter(Boolean).join(" / ")})
                              </span>
                            )}
                            <ActionTooltip
                              label={
                                metaParts.length > 0
                                  ? `Copy ${metaParts.join(" • ")}`
                                  : "Copy camera IP"
                              }
                            >
                              <Button
                                type="button"
                                variant="neutral"
                                size="icon-xs"
                                onClick={() =>
                                  copyIp(cam.camera_ip, cam.label || "Camera IP")
                                }
                                aria-label={`Copy camera IP ${cam.camera_ip}`}
                              >
                                <Copy className="size-3" />
                              </Button>
                            </ActionTooltip>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </TableCell>

                {canUseITMS && (
                  <TableCell className="py-3 align-top">
                    {(() => {
                      const latest = telemetryByBusId?.get(bus.id);
                      const status = getBusTelemetryStatus(latest, nowMs);
                      const badgeMeta = TELEMETRY_BADGE_MAP[status];
                      const dtcCount = latest?.dtc_codes?.length ?? 0;

                      if (!latest) {
                        return (
                          <div className="space-y-1">
                            <Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>
                            <p className="text-[11px] text-muted-foreground">
                              Awaiting packet
                            </p>
                          </div>
                        );
                      }

                      return (
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Badge variant={badgeMeta.variant}>{badgeMeta.label}</Badge>
                            {dtcCount > 0 && (
                              <Badge variant="destructive" className="text-[10px]">
                                {dtcCount} DTC
                              </Badge>
                            )}
                          </div>
                          <div className="flex items-center gap-2 text-[11px] tabular-nums text-muted-foreground">
                            {latest.speed_kmh != null && (
                              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                <Gauge className="size-3 text-brand-text" />
                                {Math.round(latest.speed_kmh)} km/h
                              </span>
                            )}
                            <span>{formatPacketAge(latest.recorded_at, nowMs)}</span>
                          </div>
                        </div>
                      );
                    })()}
                  </TableCell>
                )}

                <TableCell className="py-3 align-top">
                  <Badge variant={bus.active !== false ? "success" : "secondary"}>
                    {bus.active !== false ? "Active" : "Inactive"}
                  </Badge>
                </TableCell>

                <TableCell className="py-3 align-top text-xs tabular-nums text-muted-foreground">
                  {formatDate(bus.created_at)}
                </TableCell>

                {showActions && (
                  <TableCell className="py-3 text-right align-top">
                    <div className="inline-flex items-center justify-end gap-1">
                      {canUseITMS && onOpenTelemetry && (
                        <ActionTooltip label="Live Telemetry & Cameras">
                          <Button
                            variant="secondary"
                            size="icon-xs"
                            onClick={() => onOpenTelemetry(bus)}
                            aria-label={`Open live telemetry for ${bus.registration_number}`}
                          >
                            <Activity className="size-3.5" />
                          </Button>
                        </ActionTooltip>
                      )}
                      {canManage && (
                        <>
                          <ActionTooltip label="Edit bus">
                            <Button
                              variant="neutral"
                              size="icon-xs"
                              onClick={() => onEdit(bus)}
                              aria-label={`Edit bus ${bus.registration_number}`}
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                          </ActionTooltip>
                          <ActionTooltip label="Delete bus">
                            <Button
                              variant="destructive"
                              size="icon-xs"
                              onClick={() => onDelete(bus)}
                              aria-label={`Delete bus ${bus.registration_number}`}
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </ActionTooltip>
                        </>
                      )}
                    </div>
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <DataTablePagination
        page={currentPage}
        pageSize={pageSize}
        totalItems={buses.length}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
        onPageSizeChange={setPageSize}
        itemLabel="buses"
      />
    </div>
  );
}
