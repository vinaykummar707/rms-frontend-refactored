import React, { useMemo, useState, useEffect } from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { formatDate } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import type { IBusWithCameras } from "@/shared/types/bus";
import {
  Bus,
  Camera,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Pencil,
  Trash2,
  Wifi,
} from "lucide-react";

const PAGE_SIZE_OPTIONS = [
  { label: "10", value: "10" },
  { label: "20", value: "20" },
  { label: "50", value: "50" },
  { label: "100", value: "100" },
];

const ActionTooltip: React.FC<{
  content: React.ReactNode;
  children: React.ReactElement;
}> = ({ content, children }) => {
  if (!content) return children;
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipContent
        side="top"
        className="text-[11px] font-medium py-1 px-2 z-50 shadow-sm"
      >
        {content}
      </TooltipContent>
    </Tooltip>
  );
};

interface BusTableProps {
  buses: IBusWithCameras[];
  isLoading?: boolean;
  canManage?: boolean;
  onEdit: (bus: IBusWithCameras) => void;
  onDelete: (bus: IBusWithCameras) => void;
}

export function BusTable({
  buses,
  isLoading = false,
  canManage = false,
  onEdit,
  onDelete,
}: BusTableProps) {
  const [pageSize, setPageSize] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);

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
      <div className="rounded-xl border border-border bg-card overflow-hidden">
        <div className="p-4 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>
    );
  }

  if (buses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-card/50 p-12 text-center">
        <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mb-3">
          <Bus className="h-6 w-6" />
        </div>
        <h3 className="text-sm font-bold text-foreground">No buses registered</h3>
        <p className="text-xs text-muted-foreground mt-1 max-w-sm">
          No buses match the current depot or search criteria. Register a bus to assign its Wi-Fi IP and camera IP addresses.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/30 hover:bg-muted/30">
              <TableHead className="text-xs font-semibold w-[200px]">
                Registration Number
              </TableHead>
              <TableHead className="text-xs font-semibold w-[170px]">
                Wi-Fi IP Address
              </TableHead>
              <TableHead className="text-xs font-semibold">
                Attached Cameras
              </TableHead>
              <TableHead className="text-xs font-semibold w-[100px]">
                Status
              </TableHead>
              <TableHead className="text-xs font-semibold w-[130px]">
                Registered
              </TableHead>
              {canManage && (
                <TableHead className="text-xs font-semibold text-right w-[100px]">
                  Actions
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedBuses.map((bus) => {
              const cameras = bus.bus_cameras || [];
              return (
                <TableRow key={bus.id} className="hover:bg-muted/20">
                  <TableCell className="align-top py-3">
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-7 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <Bus className="h-3.5 w-3.5" />
                      </div>
                      <span className="font-mono text-xs font-bold text-foreground">
                        {bus.registration_number}
                      </span>
                    </div>
                  </TableCell>

                  <TableCell className="align-top py-3">
                    {bus.wifi_ip ? (
                      <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-0.5">
                        <Wifi className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span className="font-mono text-xs text-foreground">
                          {bus.wifi_ip}
                        </span>
                        <button
                          type="button"
                          onClick={() => copyIp(bus.wifi_ip!, "Wi-Fi IP")}
                          className="text-muted-foreground hover:text-foreground ml-0.5"
                          title="Copy Wi-Fi IP"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>

                  <TableCell className="align-top py-3">
                    {cameras.length === 0 ? (
                      <span className="text-xs text-muted-foreground">
                        No cameras attached
                      </span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {cameras.map((cam) => {
                          const metaParts = [
                            cam.label,
                            cam.maker,
                            cam.serial_number ? `SN: ${cam.serial_number}` : null,
                          ].filter(Boolean);

                          return (
                            <ActionTooltip
                              key={cam.id}
                              content={
                                metaParts.length > 0
                                  ? metaParts.join(" • ")
                                  : "Click copy icon to copy camera IP"
                              }
                            >
                              <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-0.5 text-[11px]">
                                <Camera className="h-3 w-3 text-primary shrink-0" />
                                {cam.label && (
                                  <span className="font-medium text-foreground">
                                    {cam.label}:
                                  </span>
                                )}
                                <span className="font-mono text-foreground">
                                  {cam.camera_ip}
                                </span>
                                {(cam.maker || cam.serial_number) && (
                                  <span className="text-[10px] text-muted-foreground hidden xl:inline">
                                    (
                                    {[cam.maker, cam.serial_number]
                                      .filter(Boolean)
                                      .join(" / ")}
                                    )
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyIp(cam.camera_ip, cam.label || "Camera IP")
                                  }
                                  className="text-muted-foreground hover:text-foreground"
                                  aria-label={`Copy camera IP ${cam.camera_ip}`}
                                >
                                  <Copy className="h-2.5 w-2.5" />
                                </button>
                              </div>
                            </ActionTooltip>
                          );
                        })}
                      </div>
                    )}
                  </TableCell>

                  <TableCell className="align-top py-3">
                    <Badge
                      variant={bus.active !== false ? "default" : "secondary"}
                      className="text-[10px]"
                    >
                      {bus.active !== false ? "Active" : "Inactive"}
                    </Badge>
                  </TableCell>

                  <TableCell className="align-top py-3 text-xs text-muted-foreground">
                    {formatDate(bus.created_at)}
                  </TableCell>

                  {canManage && (
                    <TableCell className="align-top py-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <ActionTooltip content="Edit bus">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onEdit(bus)}
                            aria-label={`Edit bus ${bus.registration_number}`}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                        </ActionTooltip>
                        <ActionTooltip content="Delete bus">
                          <Button
                            variant="ghost"
                            size="icon-xs"
                            onClick={() => onDelete(bus)}
                            className="text-destructive hover:text-destructive hover:bg-destructive/10"
                            aria-label={`Delete bus ${bus.registration_number}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </ActionTooltip>
                      </div>
                    </TableCell>
                  )}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted-foreground px-1">
        <div className="flex items-center gap-2">
          <span>
            Showing {(currentPage - 1) * pageSize + 1}–
            {Math.min(currentPage * pageSize, buses.length)} of {buses.length} buses
          </span>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <span>Rows:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(val) => val && setPageSize(Number(val))}
              items={PAGE_SIZE_OPTIONS}
            >
              <SelectTrigger className="h-7 w-[68px] text-xs">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((opt) => (
                  <SelectItem key={opt.value} value={opt.value} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center gap-1">
            <Button
              variant="outline"
              size="icon-xs"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage(1)}
              aria-label="First page"
            >
              <ChevronsLeft className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon-xs"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              aria-label="Previous page"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="px-2 font-medium text-foreground">
              {currentPage} / {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon-xs"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              aria-label="Next page"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="outline"
              size="icon-xs"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage(totalPages)}
              aria-label="Last page"
            >
              <ChevronsRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
