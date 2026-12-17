import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DetailFormFooter,
  DetailSection,
  DetailWorkspacePanel,
} from "@/components/master-detail";
import { StopAudioStudio } from "./StopAudioStudio";
import { checkStopNameDuplicate } from "@/features/stops/services/stopService";
import {
  formatCoordinate,
  isValidCoordinates,
  parseCoordinate,
  parseCoordinatePair,
  type Coordinates,
  type StopDirection,
} from "@/features/stops/utils/coordinates";
import type {
  IStopWithAudio,
  IStopCreate,
  IStopUpdate,
  IStopAudio,
} from "@/shared/types/stop";
import {
  MapPin,
  Map as MapIcon,
  Compass,
  Volume2,
  Pencil,
  Plus,
} from "lucide-react";

const StopLocationPickerDialog = React.lazy(async () => {
  try {
    const { StopLocationPickerDialog } = await import(
      "./StopLocationPickerDialog"
    );
    return { default: StopLocationPickerDialog };
  } catch {
    return { default: StopMapUnavailableDialog };
  }
});

function StopMapUnavailableDialog({ onClose }: { onClose: () => void }) {
  return <StopMapLoadingDialog onClose={onClose} unavailable />;
}

function StopMapLoadingDialog({
  onClose,
  unavailable,
}: {
  onClose: () => void;
  unavailable?: boolean;
}) {
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      disablePointerDismissal
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop location map</DialogTitle>
          <DialogDescription role={unavailable ? "alert" : "status"}>
            {unavailable
              ? "The map could not open. Enter coordinates in the stop form."
              : "Opening the map…"}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface StopFormPanelProps {
  stop?: IStopWithAudio | null;
  depotId?: string | null;
  organizationId?: string | null;
  createdBy?: string | null;
  canManageAudio?: boolean;
  onCancel: () => void;
  onDirtyChange: (dirty: boolean) => void;
  onSave: (
    payload: IStopCreate | IStopUpdate,
    audioFile?: File | null,
    deleteExistingAudio?: boolean,
    existingAudio?: { id?: string; url?: string }
  ) => Promise<unknown>;
  onSaved: (savedId?: string) => void;
}

export function StopFormPanel({
  stop,
  depotId = null,
  organizationId = null,
  createdBy = null,
  canManageAudio = true,
  onCancel,
  onDirtyChange,
  onSave,
  onSaved,
}: StopFormPanelProps) {
  const isEdit = Boolean(stop);

  const [formName, setFormName] = useState(() => stop?.name || "");
  const [formNameError, setFormNameError] = useState("");
  const [upLat, setUpLat] = useState(() =>
    stop?.up_latitude != null ? String(stop.up_latitude) : ""
  );
  const [upLatError, setUpLatError] = useState("");
  const [upLon, setUpLon] = useState(() =>
    stop?.up_longitude != null ? String(stop.up_longitude) : ""
  );
  const [upLonError, setUpLonError] = useState("");
  const [downLat, setDownLat] = useState(() =>
    stop?.down_latitude != null ? String(stop.down_latitude) : ""
  );
  const [downLatError, setDownLatError] = useState("");
  const [downLon, setDownLon] = useState(() =>
    stop?.down_longitude != null ? String(stop.down_longitude) : ""
  );
  const [downLonError, setDownLonError] = useState("");
  const [formActive, setFormActive] = useState(() =>
    stop ? stop.active !== false : true
  );

  const [selectedAudioFile, setSelectedAudioFile] = useState<File | null>(null);
  const [audioFileError, setAudioFileError] = useState("");
  const [markedDeleteExistingAudio, setMarkedDeleteExistingAudio] =
    useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mapPickerDirection, setMapPickerDirection] =
    useState<StopDirection | null>(null);

  const existingAudio: IStopAudio | null = useMemo(() => {
    if (!stop?.stop_audios) return null;
    if (Array.isArray(stop.stop_audios)) {
      return stop.stop_audios[0] || null;
    }
    return stop.stop_audios;
  }, [stop]);

  const stopKey = `${stop?.id ?? "new"}:${isEdit}`;
  const [prevStopKey, setPrevStopKey] = useState(stopKey);
  if (stopKey !== prevStopKey) {
    setPrevStopKey(stopKey);
    setFormName(stop?.name || "");
    setUpLat(stop?.up_latitude != null ? String(stop.up_latitude) : "");
    setUpLon(stop?.up_longitude != null ? String(stop.up_longitude) : "");
    setDownLat(stop?.down_latitude != null ? String(stop.down_latitude) : "");
    setDownLon(stop?.down_longitude != null ? String(stop.down_longitude) : "");
    setFormActive(stop ? stop.active !== false : true);
    setFormNameError("");
    setUpLatError("");
    setUpLonError("");
    setDownLatError("");
    setDownLonError("");
    setSelectedAudioFile(null);
    setAudioFileError("");
    setMarkedDeleteExistingAudio(false);
    setMapPickerDirection(null);
  }

  const isDirty = useMemo(() => {
    if (selectedAudioFile || markedDeleteExistingAudio) return true;
    if (stop) {
      return (
        formName !== (stop.name || "") ||
        upLat !== (stop.up_latitude != null ? String(stop.up_latitude) : "") ||
        upLon !== (stop.up_longitude != null ? String(stop.up_longitude) : "") ||
        downLat !==
          (stop.down_latitude != null ? String(stop.down_latitude) : "") ||
        downLon !==
          (stop.down_longitude != null ? String(stop.down_longitude) : "") ||
        formActive !== (stop.active !== false)
      );
    }
    return Boolean(
      formName.trim() ||
        upLat.trim() ||
        upLon.trim() ||
        downLat.trim() ||
        downLon.trim()
    );
  }, [
    stop,
    formName,
    upLat,
    upLon,
    downLat,
    downLon,
    formActive,
    selectedAudioFile,
    markedDeleteExistingAudio,
  ]);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const parsedUpLocation = useMemo(
    () => parseCoordinatePair(upLat, upLon),
    [upLat, upLon]
  );
  const parsedDownLocation = useMemo(
    () => parseCoordinatePair(downLat, downLon),
    [downLat, downLon]
  );

  const applyStopLocation = (direction: StopDirection, coords: Coordinates) => {
    if (!isValidCoordinates(coords)) return;
    if (direction === "up") {
      setUpLat(formatCoordinate(coords.latitude));
      setUpLon(formatCoordinate(coords.longitude));
      setUpLatError("");
      setUpLonError("");
    } else {
      setDownLat(formatCoordinate(coords.latitude));
      setDownLon(formatCoordinate(coords.longitude));
      setDownLatError("");
      setDownLonError("");
    }
  };

  const handleCoordinateChange = (
    val: string,
    setter: (val: string) => void,
    errorSetter: (err: string) => void,
    limit: number
  ) => {
    if (/[a-zA-Z]/.test(val)) {
      errorSetter(
        "Alphabets are not allowed. Please enter a valid decimal number."
      );
      val = val.replace(/[a-zA-Z]/g, "");
    } else {
      errorSetter("");
    }

    const sanitized = val
      .replace(/[^0-9.-]/g, "")
      .replace(/(?!^)-/g, "")
      .replace(/(\..*)\./g, "$1");

    setter(sanitized);

    if (sanitized.trim().length > 0 && sanitized !== "-" && sanitized !== ".") {
      const num = parseCoordinate(sanitized);
      if (isNaN(num)) {
        errorSetter("Must be a valid decimal number.");
      } else if (Math.abs(num) > limit) {
        errorSetter(
          `Coordinate value must be within -${limit} to ${limit} degrees.`
        );
      } else {
        errorSetter("");
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mapPickerDirection !== null) return;

    let hasError = false;
    const trimmedName = formName.trim();
    if (!trimmedName) {
      setFormNameError("Stop name is required.");
      hasError = true;
    } else {
      setFormNameError("");
    }

    const validateCoord = (
      val: string,
      setterError: (err: string) => void,
      label: string,
      limit: number,
      required: boolean = true
    ) => {
      const v = val.trim();
      if (!v) {
        if (required) {
          setterError(`${label} is required.`);
          hasError = true;
        } else {
          setterError("");
        }
        return;
      }
      if (/[a-zA-Z]/.test(v)) {
        setterError(`${label}: Alphabets are not allowed.`);
        hasError = true;
        return;
      }
      const num = parseCoordinate(v);
      if (!Number.isFinite(num)) {
        setterError(`${label} must be a valid decimal number.`);
        hasError = true;
        return;
      }
      if (Math.abs(num) > limit) {
        setterError(`${label} must be within -${limit} to ${limit} degrees.`);
        hasError = true;
        return;
      }
      setterError("");
    };

    validateCoord(upLat, setUpLatError, "Up Latitude", 90, true);
    validateCoord(upLon, setUpLonError, "Up Longitude", 180, true);
    validateCoord(downLat, setDownLatError, "Down Latitude", 90, false);
    validateCoord(downLon, setDownLonError, "Down Longitude", 180, false);

    if (hasError) return;

    try {
      setIsSubmitting(true);
      const isDuplicate = await checkStopNameDuplicate(
        trimmedName,
        depotId ? { depotId } : { createdBy },
        stop?.id
      );

      if (isDuplicate) {
        setFormNameError(
          depotId
            ? `A stop named "${trimmedName}" already exists in this depot.`
            : `A stop named "${trimmedName}" already exists in your stops.`
        );
        return;
      }

      const payload = {
        name: trimmedName,
        up_latitude: upLat.trim(),
        up_longitude: upLon.trim(),
        down_latitude: downLat.trim() || null,
        down_longitude: downLon.trim() || null,
        active: Boolean(formActive),
        depot_id: depotId || null,
        organization_id: organizationId || null,
        ...(!depotId && createdBy ? { created_by: createdBy } : {}),
      };

      const saved = await onSave(
        stop ? { ...payload, id: stop.id } : payload,
        selectedAudioFile,
        markedDeleteExistingAudio,
        existingAudio
          ? { id: existingAudio.id, url: existingAudio.url }
          : undefined
      );

      onDirtyChange(false);
      const savedId =
        stop?.id ||
        (saved && typeof saved === "object" && "id" in saved
          ? String((saved as { id: string }).id)
          : undefined);
      onSaved(savedId);
    } catch {
      // Handled in hook
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <DetailWorkspacePanel
        mode={isEdit ? "edit" : "create"}
        icon={isEdit ? <Pencil /> : <Plus />}
        title={isEdit ? `Edit ${stop?.name || "Stop"}` : "Add New Transit Stop"}
        subtitle="Configure stop name, Up/Down GPS waypoints, and optional PAS voice announcement."
        footer={
          <DetailFormFooter
            formId="stop-workspace-form"
            onCancel={onCancel}
            submitLabel={isEdit ? "Save Changes" : "Create Stop"}
            submittingLabel={isEdit ? "Saving..." : "Creating..."}
            isSubmitting={isSubmitting}
            isDirty={isDirty}
          />
        }
      >
        <form
          id="stop-workspace-form"
          onSubmit={handleSubmit}
          className="flex flex-col gap-5"
        >
          <DetailSection
            title="Stop Identity & Status"
            description="Stop name (unique within depot) and operational state."
            icon={<MapPin />}
          >
            <FieldGroup>
              <Field data-invalid={Boolean(formNameError) || undefined}>
                <FieldLabel htmlFor="stop-name-field">Stop Name *</FieldLabel>
                <Input
                  id="stop-name-field"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formNameError) setFormNameError("");
                  }}
                  placeholder="e.g. Majestic Bus Station"
                  aria-invalid={Boolean(formNameError)}
                  autoFocus
                />
                {formNameError && <FieldError>{formNameError}</FieldError>}
              </Field>

              <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-3.5">
                <div className="flex flex-col gap-0.5">
                  <span className="text-sm font-semibold text-foreground">
                    Stop Active
                  </span>
                  <span className="text-xs text-muted-foreground">
                    Active stops are selectable when building transit routes.
                  </span>
                </div>
                <Switch
                  checked={formActive}
                  onCheckedChange={setFormActive}
                  aria-label="Stop Active Status"
                />
              </div>
            </FieldGroup>
          </DetailSection>

          <DetailSection
            title="GPS Waypoint Coordinates"
            description="Specify Up (Outbound) coordinates and optional Down (Return) opposite-side coordinates."
            icon={<Compass />}
            tone="info"
          >
            <div className="flex flex-col gap-4">
              {/* Up Direction */}
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
                    Up Direction (Outbound) *
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setMapPickerDirection("up")}
                  >
                    <MapIcon data-icon="inline-start" />
                    Pick on Map
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field data-invalid={Boolean(upLatError) || undefined}>
                    <FieldLabel htmlFor="up-lat">Up Latitude *</FieldLabel>
                    <Input
                      id="up-lat"
                      value={upLat}
                      onChange={(e) =>
                        handleCoordinateChange(
                          e.target.value,
                          setUpLat,
                          setUpLatError,
                          90
                        )
                      }
                      placeholder="e.g. 12.9767"
                      className="font-mono"
                      aria-invalid={Boolean(upLatError)}
                    />
                    {upLatError && <FieldError>{upLatError}</FieldError>}
                  </Field>

                  <Field data-invalid={Boolean(upLonError) || undefined}>
                    <FieldLabel htmlFor="up-lon">Up Longitude *</FieldLabel>
                    <Input
                      id="up-lon"
                      value={upLon}
                      onChange={(e) =>
                        handleCoordinateChange(
                          e.target.value,
                          setUpLon,
                          setUpLonError,
                          180
                        )
                      }
                      placeholder="e.g. 77.5713"
                      className="font-mono"
                      aria-invalid={Boolean(upLonError)}
                    />
                    {upLonError && <FieldError>{upLonError}</FieldError>}
                  </Field>
                </div>
              </div>

              {/* Down Direction */}
              <div className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Down Direction (Return — Optional)
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    onClick={() => setMapPickerDirection("down")}
                  >
                    <MapIcon data-icon="inline-start" />
                    Pick on Map
                  </Button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <Field data-invalid={Boolean(downLatError) || undefined}>
                    <FieldLabel htmlFor="down-lat">Down Latitude</FieldLabel>
                    <Input
                      id="down-lat"
                      value={downLat}
                      onChange={(e) =>
                        handleCoordinateChange(
                          e.target.value,
                          setDownLat,
                          setDownLatError,
                          90
                        )
                      }
                      placeholder="e.g. 12.9768"
                      className="font-mono"
                      aria-invalid={Boolean(downLatError)}
                    />
                    {downLatError && <FieldError>{downLatError}</FieldError>}
                  </Field>

                  <Field data-invalid={Boolean(downLonError) || undefined}>
                    <FieldLabel htmlFor="down-lon">Down Longitude</FieldLabel>
                    <Input
                      id="down-lon"
                      value={downLon}
                      onChange={(e) =>
                        handleCoordinateChange(
                          e.target.value,
                          setDownLon,
                          setDownLonError,
                          180
                        )
                      }
                      placeholder="e.g. 77.5715"
                      className="font-mono"
                      aria-invalid={Boolean(downLonError)}
                    />
                    {downLonError && <FieldError>{downLonError}</FieldError>}
                  </Field>
                </div>
              </div>
            </div>
          </DetailSection>

          {canManageAudio && (
            <DetailSection
              title="Public Address Audio Announcement"
              description="Generate on-demand speech via Edge-TTS or upload a custom .mp3 / .wav stop announcement."
              icon={<Volume2 />}
              tone="success"
            >
              <StopAudioStudio
                stopName={formName}
                existingAudio={existingAudio}
                selectedAudioFile={selectedAudioFile}
                onSelectAudioFile={setSelectedAudioFile}
                markedDeleteExistingAudio={markedDeleteExistingAudio}
                onSetMarkedDeleteExistingAudio={setMarkedDeleteExistingAudio}
                audioFileError={audioFileError}
                onSetAudioFileError={setAudioFileError}
              />
            </DetailSection>
          )}
        </form>
      </DetailWorkspacePanel>

      {mapPickerDirection && (
        <Suspense
          fallback={
            <StopMapLoadingDialog onClose={() => setMapPickerDirection(null)} />
          }
        >
          <StopLocationPickerDialog
            direction={mapPickerDirection}
            initialLocation={
              mapPickerDirection === "up"
                ? parsedUpLocation
                : parsedDownLocation
            }
            oppositeLocation={
              mapPickerDirection === "up"
                ? parsedDownLocation
                : parsedUpLocation
            }
            onConfirm={(dir, coords) => {
              applyStopLocation(dir, coords);
              setMapPickerDirection(null);
            }}
            onClose={() => setMapPickerDirection(null)}
          />
        </Suspense>
      )}
    </>
  );
}
