import React, { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DetailFormFooter,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
import {
  busSchema,
  normalizeRegistrationNumber,
  STREAM_PROTOCOLS,
} from "@/shared/schemas/bus.schema";
import { checkBusRegistrationDuplicate } from "@/features/buses/services/busService";
import type {
  IBusCameraInput,
  IBusCreate,
  IBusUpdate,
  IBusWithCameras,
  StreamProtocol,
} from "@/shared/types/bus";
import { Bus, Camera, Cpu, Plus, Trash2, Video, Wifi } from "lucide-react";

const STREAM_PROTOCOL_LABELS: Record<StreamProtocol, string> = {
  hls: "HLS (.m3u8)",
  mjpeg: "MJPEG Stream",
  webrtc: "WebRTC Player",
  iframe: "Embed / Iframe",
};

interface CameraDraft {
  key: string;
  id?: string;
  camera_ip: string;
  label: string;
  serial_number: string;
  maker: string;
  stream_url: string;
  stream_protocol: StreamProtocol;
}

interface BusFormPanelProps {
  bus?: IBusWithCameras | null;
  organizationId?: string | null;
  regionId?: string | null;
  depotId?: string | null;
  depotName?: string;
  createdBy?: string | null;
  canUseITMS?: boolean;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSave: (
    payload: IBusCreate | IBusUpdate,
    cameras: IBusCameraInput[],
    existingBusId?: string
  ) => Promise<unknown>;
  onSaved: (savedId?: string) => void;
}

function makeCameraDraft(partial?: Partial<CameraDraft>): CameraDraft {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    camera_ip: "",
    label: "",
    serial_number: "",
    maker: "",
    stream_url: "",
    stream_protocol: "hls",
    ...partial,
  };
}

export function BusFormPanel({
  bus,
  organizationId = null,
  regionId = null,
  depotId = null,
  depotName,
  createdBy = null,
  canUseITMS = false,
  onCancel,
  onDirtyChange,
  onSave,
  onSaved,
}: BusFormPanelProps) {
  const isEdit = Boolean(bus);

  const [registrationNumber, setRegistrationNumber] = useState(
    () => bus?.registration_number || ""
  );
  const [wifiIp, setWifiIp] = useState(() => bus?.wifi_ip || "");
  const [deviceId, setDeviceId] = useState(() => bus?.device_id || "");
  const [active, setActive] = useState(() => (bus ? bus.active !== false : true));
  const [cameras, setCameras] = useState<CameraDraft[]>(() =>
    (bus?.bus_cameras || []).map((cam) =>
      makeCameraDraft({
        id: cam.id,
        camera_ip: cam.camera_ip || "",
        label: cam.label || "",
        serial_number: cam.serial_number || "",
        maker: cam.maker || "",
        stream_url: cam.stream_url || "",
        stream_protocol: (cam.stream_protocol as StreamProtocol) || "hls",
      })
    )
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [prevBusKey, setPrevBusKey] = useState(`${bus?.id ?? "new"}:${isEdit}`);
  const busKey = `${bus?.id ?? "new"}:${isEdit}`;
  if (busKey !== prevBusKey) {
    setPrevBusKey(busKey);
    setErrors({});
    setDirty(false);
    setRegistrationNumber(bus?.registration_number || "");
    setWifiIp(bus?.wifi_ip || "");
    setDeviceId(bus?.device_id || "");
    setActive(bus ? bus.active !== false : true);
    setCameras(
      (bus?.bus_cameras || []).map((cam) =>
        makeCameraDraft({
          id: cam.id,
          camera_ip: cam.camera_ip || "",
          label: cam.label || "",
          serial_number: cam.serial_number || "",
          maker: cam.maker || "",
          stream_url: cam.stream_url || "",
          stream_protocol: (cam.stream_protocol as StreamProtocol) || "hls",
        })
      )
    );
  }

  useEffect(() => {
    onDirtyChange(dirty);
  }, [dirty, onDirtyChange]);

  const markDirty = () => {
    if (!dirty) {
      setDirty(true);
      onDirtyChange(true);
    }
  };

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
    markDirty();
  };

  const handleRemoveCamera = (idx: number) => {
    setCameras((prev) => prev.filter((_, i) => i !== idx));
    setErrors({});
    markDirty();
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
    markDirty();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const isPersonalMode = !depotId && Boolean(createdBy);
    if (!isPersonalMode && (!organizationId || !regionId || !depotId)) return;

    const normalizedReg = normalizeRegistrationNumber(registrationNumber);
    const trimmedWifi = wifiIp.trim();
    const trimmedDeviceId = deviceId.trim();

    const nonEmptyCameras = cameras.filter(
      (c) =>
        c.camera_ip.trim() !== "" ||
        c.label.trim() !== "" ||
        c.serial_number.trim() !== "" ||
        c.maker.trim() !== "" ||
        c.stream_url.trim() !== ""
    );

    const parsed = busSchema.safeParse({
      organization_id: isPersonalMode ? null : organizationId,
      region_id: isPersonalMode ? null : regionId,
      depot_id: isPersonalMode ? null : depotId,
      created_by: createdBy || null,
      registration_number: normalizedReg,
      wifi_ip: trimmedWifi || null,
      device_id: trimmedDeviceId || null,
      active,
      cameras: nonEmptyCameras.map((c, idx) => ({
        id: c.id,
        camera_ip: c.camera_ip.trim(),
        label: c.label.trim() || null,
        serial_number: c.serial_number.trim() || null,
        maker: c.maker.trim() || null,
        stream_url: c.stream_url.trim() || null,
        stream_protocol: c.stream_url.trim() ? c.stream_protocol : null,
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
        isPersonalMode
          ? { createdByIds: createdBy ? [createdBy] : [] }
          : { organizationId },
        bus?.id
      );
      if (isDuplicate) {
        setErrors({
          registration_number: isPersonalMode
            ? `Bus "${normalizedReg}" is already registered in your fleet.`
            : `Bus "${normalizedReg}" is already registered in this organization.`,
        });
        return;
      }

      const cameraInputs: IBusCameraInput[] = parsed.data.cameras.map(
        (c, idx) => ({
          id: c.id,
          camera_ip: c.camera_ip,
          label: c.label || null,
          serial_number: c.serial_number || null,
          maker: c.maker || null,
          stream_url: c.stream_url || null,
          stream_protocol: c.stream_url ? c.stream_protocol || "hls" : undefined,
          display_order: idx,
        })
      );

      let result: unknown;
      if (isEdit && bus) {
        const updatePayload: IBusUpdate = {
          registration_number: normalizedReg,
          wifi_ip: trimmedWifi || null,
          device_id: trimmedDeviceId || null,
          active,
        };
        result = await onSave(updatePayload, cameraInputs, bus.id);
      } else {
        const createPayload: IBusCreate = {
          organization_id: isPersonalMode ? null : organizationId || null,
          region_id: isPersonalMode ? null : regionId || null,
          depot_id: isPersonalMode ? null : depotId || null,
          registration_number: normalizedReg,
          wifi_ip: trimmedWifi || null,
          device_id: trimmedDeviceId || null,
          active,
          created_by: createdBy || null,
        };
        result = await onSave(createPayload, cameraInputs);
      }

      onDirtyChange(false);
      const savedId =
        bus?.id ||
        (result && typeof result === "object" && "id" in result
          ? String((result as { id: string }).id)
          : undefined);
      onSaved(savedId);
    } catch {
      // Error toast handled by hook
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <DetailWorkspacePanel
      mode={isEdit ? "edit" : "create"}
      icon={<Bus />}
      title={
        isEdit ? `Edit Bus ${bus?.registration_number || ""}` : "Register New Bus"
      }
      subtitle={
        depotName
          ? `Depot: ${depotName} — Registration number is required and unique per organization.`
          : "Enter bus registration details, optional Wi-Fi IP, and attached cameras."
      }
      footer={
        <DetailFormFooter
          formId="bus-workspace-form"
          onCancel={onCancel}
          submitLabel={isEdit ? "Save Changes" : "Register Bus"}
          submittingLabel={isEdit ? "Saving..." : "Registering..."}
          isSubmitting={isSubmitting}
          isDirty={dirty}
        />
      }
    >
      <form
        id="bus-workspace-form"
        onSubmit={handleSubmit}
        className="flex flex-col gap-5"
      >
        <DetailSection
          title="Vehicle Identity & Connectivity"
          description="Registration number, signboard Wi-Fi controller IP, and operational status."
          icon={<Bus />}
        >
          <FieldGroup>
            <div className="grid grid-cols-2 gap-4">
              <Field
                data-invalid={Boolean(errors.registration_number) || undefined}
              >
                <FieldLabel htmlFor="bus-reg-number">
                  Registration Number *
                </FieldLabel>
                <Input
                  id="bus-reg-number"
                  value={registrationNumber}
                  onChange={(e) => {
                    setRegistrationNumber(e.target.value.toUpperCase());
                    clearError("registration_number");
                    markDirty();
                  }}
                  placeholder="e.g. KA-01-FA-1234"
                  className="font-mono uppercase"
                  aria-invalid={Boolean(errors.registration_number)}
                  autoFocus
                />
                {errors.registration_number && (
                  <FieldError>{errors.registration_number}</FieldError>
                )}
              </Field>

              <Field data-invalid={Boolean(errors.wifi_ip) || undefined}>
                <FieldLabel
                  htmlFor="bus-wifi-ip"
                  className="flex items-center gap-1.5"
                >
                  <Wifi className="size-3.5 text-muted-foreground" />
                  <span>Wi-Fi IP Address</span>
                  <span className="font-normal text-muted-foreground">
                    (Optional)
                  </span>
                </FieldLabel>
                <Input
                  id="bus-wifi-ip"
                  value={wifiIp}
                  onChange={(e) => {
                    setWifiIp(e.target.value);
                    clearError("wifi_ip");
                    markDirty();
                  }}
                  placeholder="e.g. 192.168.4.1"
                  className="font-mono"
                  aria-invalid={Boolean(errors.wifi_ip)}
                />
                {errors.wifi_ip && <FieldError>{errors.wifi_ip}</FieldError>}
              </Field>
            </div>

            {canUseITMS && (
              <Field data-invalid={Boolean(errors.device_id) || undefined}>
                <FieldLabel
                  htmlFor="bus-device-id"
                  className="flex items-center gap-1.5"
                >
                  <Cpu className="size-3.5 text-muted-foreground" />
                  <span>OBU / CAN Unit ID</span>
                  <span className="font-normal text-muted-foreground">
                    (Optional)
                  </span>
                </FieldLabel>
                <Input
                  id="bus-device-id"
                  value={deviceId}
                  onChange={(e) => {
                    setDeviceId(e.target.value);
                    clearError("device_id");
                    markDirty();
                  }}
                  placeholder="e.g. OBU-KA01-1234"
                  className="font-mono"
                  aria-invalid={Boolean(errors.device_id)}
                />
                {errors.device_id && <FieldError>{errors.device_id}</FieldError>}
              </Field>
            )}

            <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold text-foreground">
                  Bus Active Status
                </span>
                <span className="text-xs text-muted-foreground">
                  Mark whether this bus is currently active in depot operations.
                </span>
              </div>
              <Switch
                checked={active}
                onCheckedChange={(val) => {
                  setActive(val);
                  markDirty();
                }}
                aria-label="Bus Active Status"
              />
            </div>
          </FieldGroup>
        </DetailSection>

        <DetailSection
          title="Attached Cameras"
          description="Assign onboard IP cameras, serial numbers, and optional ITMS live streams."
          icon={<Camera />}
          tone="info"
          actions={
            <div className="flex items-center gap-2">
              <Badge variant="secondary" className="tabular-nums">
                {cameras.length}
              </Badge>
              <Button
                type="button"
                variant="neutral"
                size="xs"
                onClick={handleAddCamera}
              >
                <Plus data-icon="inline-start" />
                Add Camera
              </Button>
            </div>
          }
        >
          {cameras.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-surface-sunken p-6 text-center">
              <p className="text-xs text-muted-foreground">
                No cameras attached yet. Click &ldquo;Add Camera&rdquo; to assign camera IP addresses to this bus.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {cameras.map((cam, idx) => (
                <div
                  key={cam.key}
                  className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      Camera #{idx + 1}
                    </span>
                    <Button
                      type="button"
                      variant="destructive"
                      size="icon-xs"
                      onClick={() => handleRemoveCamera(idx)}
                      aria-label={`Remove camera ${idx + 1}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <Field
                      data-invalid={
                        Boolean(errors[`cameras.${idx}.camera_ip`]) || undefined
                      }
                    >
                      <FieldLabel>Camera IP Address *</FieldLabel>
                      <Input
                        value={cam.camera_ip}
                        onChange={(e) =>
                          handleCameraFieldChange(idx, "camera_ip", e.target.value)
                        }
                        placeholder="e.g. 192.168.10.21"
                        className="font-mono"
                        aria-invalid={Boolean(errors[`cameras.${idx}.camera_ip`])}
                      />
                      {errors[`cameras.${idx}.camera_ip`] && (
                        <FieldError>{errors[`cameras.${idx}.camera_ip`]}</FieldError>
                      )}
                    </Field>

                    <Field
                      data-invalid={
                        Boolean(errors[`cameras.${idx}.label`]) || undefined
                      }
                    >
                      <FieldLabel>Label Name</FieldLabel>
                      <Input
                        value={cam.label}
                        onChange={(e) =>
                          handleCameraFieldChange(idx, "label", e.target.value)
                        }
                        placeholder="e.g. Front Windshield, Cabin"
                        aria-invalid={Boolean(errors[`cameras.${idx}.label`])}
                      />
                      {errors[`cameras.${idx}.label`] && (
                        <FieldError>{errors[`cameras.${idx}.label`]}</FieldError>
                      )}
                    </Field>

                    <Field
                      data-invalid={
                        Boolean(errors[`cameras.${idx}.serial_number`]) ||
                        undefined
                      }
                    >
                      <FieldLabel>Serial Number</FieldLabel>
                      <Input
                        value={cam.serial_number}
                        onChange={(e) =>
                          handleCameraFieldChange(
                            idx,
                            "serial_number",
                            e.target.value
                          )
                        }
                        placeholder="e.g. SN-HKV-2026001"
                        className="font-mono"
                        aria-invalid={Boolean(
                          errors[`cameras.${idx}.serial_number`]
                        )}
                      />
                      {errors[`cameras.${idx}.serial_number`] && (
                        <FieldError>
                          {errors[`cameras.${idx}.serial_number`]}
                        </FieldError>
                      )}
                    </Field>

                    <Field
                      data-invalid={
                        Boolean(errors[`cameras.${idx}.maker`]) || undefined
                      }
                    >
                      <FieldLabel>Maker</FieldLabel>
                      <Input
                        value={cam.maker}
                        onChange={(e) =>
                          handleCameraFieldChange(idx, "maker", e.target.value)
                        }
                        placeholder="e.g. Hikvision, Dahua, Axis"
                        aria-invalid={Boolean(errors[`cameras.${idx}.maker`])}
                      />
                      {errors[`cameras.${idx}.maker`] && (
                        <FieldError>{errors[`cameras.${idx}.maker`]}</FieldError>
                      )}
                    </Field>
                  </div>

                  {canUseITMS && (
                    <div className="grid grid-cols-3 gap-3 border-t border-border pt-3">
                      <Field
                        className="col-span-2"
                        data-invalid={
                          Boolean(errors[`cameras.${idx}.stream_url`]) ||
                          undefined
                        }
                      >
                        <FieldLabel className="flex items-center gap-1.5">
                          <Video className="size-3.5 text-muted-foreground" />
                          <span>Live Stream URL</span>
                          <span className="font-normal text-muted-foreground">
                            (Optional)
                          </span>
                        </FieldLabel>
                        <Input
                          value={cam.stream_url}
                          onChange={(e) =>
                            handleCameraFieldChange(
                              idx,
                              "stream_url",
                              e.target.value
                            )
                          }
                          placeholder="https://stream.example.com/cam1.m3u8"
                          className="font-mono text-xs"
                          aria-invalid={Boolean(
                            errors[`cameras.${idx}.stream_url`]
                          )}
                        />
                        {errors[`cameras.${idx}.stream_url`] && (
                          <FieldError>
                            {errors[`cameras.${idx}.stream_url`]}
                          </FieldError>
                        )}
                      </Field>

                      <Field
                        data-invalid={
                          Boolean(errors[`cameras.${idx}.stream_protocol`]) ||
                          undefined
                        }
                      >
                        <FieldLabel>Protocol</FieldLabel>
                        <Select
                          value={cam.stream_protocol}
                          onValueChange={(val) => {
                            if (!val) return;
                            handleCameraFieldChange(
                              idx,
                              "stream_protocol",
                              val as StreamProtocol
                            );
                          }}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue>
                              {(val) =>
                                val
                                  ? STREAM_PROTOCOL_LABELS[
                                      val as StreamProtocol
                                    ] || val
                                  : "HLS (.m3u8)"
                              }
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            <SelectGroup>
                              {STREAM_PROTOCOLS.map((proto) => (
                                <SelectItem key={proto} value={proto}>
                                  {STREAM_PROTOCOL_LABELS[proto]}
                                </SelectItem>
                              ))}
                            </SelectGroup>
                          </SelectContent>
                        </Select>
                      </Field>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </DetailSection>
      </form>
    </DetailWorkspacePanel>
  );
}
