import React, { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  busSchema,
  normalizeRegistrationNumber,
} from "@/shared/schemas/bus.schema";
import { checkBusRegistrationDuplicate } from "@/features/buses/services/busService";
import type {
  IBusCameraInput,
  IBusCreate,
  IBusUpdate,
  IBusWithCameras,
} from "@/shared/types/bus";
import {
  AlertCircle,
  Bus,
  Camera,
  Loader2,
  Plus,
  Trash2,
  Wifi,
} from "lucide-react";

interface CameraDraft {
  key: string;
  id?: string;
  camera_ip: string;
  label: string;
  serial_number: string;
  maker: string;
}

interface BusDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  bus?: IBusWithCameras | null;
  organizationId: string;
  regionId: string;
  depotId: string;
  depotName?: string;
  createdBy?: string | null;
  onSave: (
    payload: IBusCreate | IBusUpdate,
    cameras: IBusCameraInput[],
    existingBusId?: string
  ) => Promise<any>;
}

function makeCameraDraft(partial?: Partial<CameraDraft>): CameraDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    camera_ip: "",
    label: "",
    serial_number: "",
    maker: "",
    ...partial,
  };
}

function FieldErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="text-[11px] font-medium text-destructive mt-1 flex items-center gap-1">
      <AlertCircle className="h-3 w-3 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

export function BusDialog({
  open,
  onOpenChange,
  bus,
  organizationId,
  regionId,
  depotId,
  depotName,
  createdBy,
  onSave,
}: BusDialogProps) {
  const isEdit = Boolean(bus);

  const [registrationNumber, setRegistrationNumber] = useState("");
  const [wifiIp, setWifiIp] = useState("");
  const [active, setActive] = useState(true);
  const [cameras, setCameras] = useState<CameraDraft[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (bus) {
      setRegistrationNumber(bus.registration_number || "");
      setWifiIp(bus.wifi_ip || "");
      setActive(bus.active !== false);
      setCameras(
        (bus.bus_cameras || []).map((cam) =>
          makeCameraDraft({
            id: cam.id,
            camera_ip: cam.camera_ip || "",
            label: cam.label || "",
            serial_number: cam.serial_number || "",
            maker: cam.maker || "",
          })
        )
      );
    } else {
      setRegistrationNumber("");
      setWifiIp("");
      setActive(true);
      setCameras([]);
    }
  }, [open, bus]);

  const clearError = (key: string) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const handleAddCamera = () => {
    setCameras((prev) => [...prev, makeCameraDraft()]);
  };

  const handleRemoveCamera = (idx: number) => {
    setCameras((prev) => prev.filter((_, i) => i !== idx));
    setErrors({});
  };

  const handleCameraFieldChange = (
    idx: number,
    field: keyof Omit<CameraDraft, "key" | "id">,
    value: string
  ) => {
    setCameras((prev) =>
      prev.map((cam, i) => (i === idx ? { ...cam, [field]: value } : cam))
    );
    clearError(`cameras.${idx}.${field}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!organizationId || !regionId || !depotId) return;

    const normalizedReg = normalizeRegistrationNumber(registrationNumber);
    const trimmedWifi = wifiIp.trim();

    // Ignore completely blank trailing camera rows only if all fields are empty
    const nonEmptyCameras = cameras.filter(
      (c) =>
        c.camera_ip.trim() !== "" ||
        c.label.trim() !== "" ||
        c.serial_number.trim() !== "" ||
        c.maker.trim() !== ""
    );

    const parsed = busSchema.safeParse({
      organization_id: organizationId,
      region_id: regionId,
      depot_id: depotId,
      registration_number: normalizedReg,
      wifi_ip: trimmedWifi || null,
      active,
      cameras: nonEmptyCameras.map((c, idx) => ({
        id: c.id,
        camera_ip: c.camera_ip.trim(),
        label: c.label.trim() || null,
        serial_number: c.serial_number.trim() || null,
        maker: c.maker.trim() || null,
        display_order: idx,
      })),
    });

    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      parsed.error.issues.forEach((issue) => {
        const path = issue.path.join(".");
        if (path && !nextErrors[path]) {
          nextErrors[path] = issue.message;
        }
      });
      // Map filtered camera indexes back to rendered camera row indexes
      if (nonEmptyCameras.length !== cameras.length) {
        const mappedErrors: Record<string, string> = {};
        Object.entries(nextErrors).forEach(([k, v]) => {
          if (k.startsWith("cameras.")) {
            const parts = k.split(".");
            const filteredIdx = Number(parts[1]);
            const targetKey = nonEmptyCameras[filteredIdx]?.key;
            const origIdx = cameras.findIndex((c) => c.key === targetKey);
            if (origIdx >= 0) {
              mappedErrors[`cameras.${origIdx}.${parts.slice(2).join(".")}`] = v;
              return;
            }
          }
          mappedErrors[k] = v;
        });
        setErrors(mappedErrors);
      } else {
        setErrors(nextErrors);
      }
      return;
    }

    try {
      setIsSubmitting(true);
      const isDuplicate = await checkBusRegistrationDuplicate(
        normalizedReg,
        organizationId,
        bus?.id
      );
      if (isDuplicate) {
        setErrors({
          registration_number: `Bus "${normalizedReg}" is already registered in this organization.`,
        });
        return;
      }

      const cameraInputs: IBusCameraInput[] = parsed.data.cameras.map((c, idx) => ({
        id: c.id,
        camera_ip: c.camera_ip,
        label: c.label || null,
        serial_number: c.serial_number || null,
        maker: c.maker || null,
        display_order: idx,
      }));

      if (isEdit && bus) {
        const updatePayload: IBusUpdate = {
          registration_number: normalizedReg,
          wifi_ip: trimmedWifi || null,
          active,
        };
        await onSave(updatePayload, cameraInputs, bus.id);
      } else {
        const createPayload: IBusCreate = {
          organization_id: organizationId,
          region_id: regionId,
          depot_id: depotId,
          registration_number: normalizedReg,
          wifi_ip: trimmedWifi || null,
          active,
          created_by: createdBy || null,
        };
        await onSave(createPayload, cameraInputs);
      }

      onOpenChange(false);
    } catch {
      // Error toast handled by hook
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && isSubmitting) return;
        onOpenChange(next);
      }}
      disablePointerDismissal={true}
    >
      <DialogContent className="sm:max-w-2xl p-0 overflow-hidden max-h-[90vh] flex flex-col">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <Bus className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">
                {isEdit ? "Edit Bus Details" : "Register New Bus"}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {depotName
                  ? `Depot: ${depotName} — Registration number is required and unique per organization.`
                  : "Enter bus registration details, optional Wi-Fi IP, and attached cameras."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="px-6 py-5 space-y-5 overflow-y-auto flex-1">
            {/* Primary Bus Details */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="bus-reg-number" className="text-xs font-semibold">
                  Registration Number <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="bus-reg-number"
                  value={registrationNumber}
                  onChange={(e) => {
                    setRegistrationNumber(e.target.value.toUpperCase());
                    clearError("registration_number");
                  }}
                  placeholder="e.g. KA-01-FA-1234"
                  className="h-9 text-xs font-mono uppercase"
                  autoFocus
                />
                <FieldErrorText message={errors.registration_number} />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="bus-wifi-ip"
                  className="text-xs font-semibold flex items-center gap-1.5"
                >
                  <Wifi className="h-3.5 w-3.5 text-muted-foreground" />
                  <span>Wi-Fi IP Address</span>
                  <span className="text-[10px] font-normal text-muted-foreground">
                    (Optional)
                  </span>
                </Label>
                <Input
                  id="bus-wifi-ip"
                  value={wifiIp}
                  onChange={(e) => {
                    setWifiIp(e.target.value);
                    clearError("wifi_ip");
                  }}
                  placeholder="e.g. 192.168.4.1"
                  className="h-9 text-xs font-mono"
                />
                <FieldErrorText message={errors.wifi_ip} />
              </div>
            </div>

            {/* Active Status */}
            <div className="flex items-center justify-between rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
              <div>
                <p className="text-xs font-semibold text-foreground">Bus Active Status</p>
                <p className="text-[11px] text-muted-foreground">
                  Mark whether this bus is currently active in depot operations.
                </p>
              </div>
              <Switch checked={active} onCheckedChange={setActive} />
            </div>

            {/* Attached Cameras Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-primary" />
                  <div>
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                      <span>Attached Cameras</span>
                      <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                        {cameras.length}
                      </Badge>
                    </h4>
                    <p className="text-[11px] text-muted-foreground">
                      Optional — attach one or more IP cameras with label, serial number, and maker.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddCamera}
                  className="h-8 text-xs gap-1.5"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Camera</span>
                </Button>
              </div>

              {cameras.length === 0 ? (
                <div className="rounded-lg border border-dashed border-border bg-muted/10 p-4 text-center">
                  <p className="text-xs text-muted-foreground">
                    No cameras attached yet. Click &ldquo;Add Camera&rdquo; to assign camera IP addresses to this bus.
                  </p>
                </div>
              ) : (
                <div className="space-y-2.5">
                  {cameras.map((cam, idx) => (
                    <div
                      key={cam.key}
                      className="rounded-lg border border-border bg-card p-3 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                          Camera #{idx + 1}
                        </span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-xs"
                          onClick={() => handleRemoveCamera(idx)}
                          className="text-destructive hover:text-destructive hover:bg-destructive/10"
                          aria-label={`Remove camera ${idx + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-[11px] font-medium">
                            Camera IP Address <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            value={cam.camera_ip}
                            onChange={(e) =>
                              handleCameraFieldChange(idx, "camera_ip", e.target.value)
                            }
                            placeholder="e.g. 192.168.10.21"
                            className="h-8 text-xs font-mono"
                          />
                          <FieldErrorText message={errors[`cameras.${idx}.camera_ip`]} />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] font-medium">
                            Label Name
                          </Label>
                          <Input
                            value={cam.label}
                            onChange={(e) =>
                              handleCameraFieldChange(idx, "label", e.target.value)
                            }
                            placeholder="e.g. Front Windshield, Cabin"
                            className="h-8 text-xs"
                          />
                          <FieldErrorText message={errors[`cameras.${idx}.label`]} />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] font-medium">
                            Serial Number
                          </Label>
                          <Input
                            value={cam.serial_number}
                            onChange={(e) =>
                              handleCameraFieldChange(idx, "serial_number", e.target.value)
                            }
                            placeholder="e.g. SN-HKV-2026001"
                            className="h-8 text-xs font-mono"
                          />
                          <FieldErrorText message={errors[`cameras.${idx}.serial_number`]} />
                        </div>

                        <div className="space-y-1">
                          <Label className="text-[11px] font-medium">
                            Maker
                          </Label>
                          <Input
                            value={cam.maker}
                            onChange={(e) =>
                              handleCameraFieldChange(idx, "maker", e.target.value)
                            }
                            placeholder="e.g. Hikvision, Dahua, Axis"
                            className="h-8 text-xs"
                          />
                          <FieldErrorText message={errors[`cameras.${idx}.maker`]} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="px-6 py-4 border-t border-border bg-muted/10">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isSubmitting}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={isSubmitting}
              className="text-xs font-semibold gap-1.5"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {isEdit ? "Saving..." : "Registering..."}
                </>
              ) : (
                <span>{isEdit ? "Save Changes" : "Register Bus"}</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
