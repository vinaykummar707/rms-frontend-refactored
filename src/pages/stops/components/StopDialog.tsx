import React, { Suspense, useState, useEffect, useMemo } from "react";
import { cn } from "cn";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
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
import type { IStopWithAudio, IStopCreate, IStopUpdate, IStopAudio } from "@/shared/types/stop";
import {
  AlertCircle,
  MapPin,
  Map as MapIcon,
  Compass,
  Volume2,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  X,
} from "lucide-react";

const StopLocationPickerInline = React.lazy(async () => {
  try {
    const { StopLocationPickerInline } = await import("./StopLocationPickerInline");
    return { default: StopLocationPickerInline };
  } catch {
    return { default: StopMapUnavailableInline };
  }
});

function StopMapUnavailableInline({ onClose }: { onClose: () => void }) {
  return <StopMapLoadingInline onClose={onClose} unavailable />;
}

function StopMapLoadingInline({ onClose, unavailable }: { onClose: () => void; unavailable?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-card p-3.5 shadow-2xs">
      {unavailable ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle />
          <AlertDescription>
            The map could not open. Enter coordinates in the stop form.
          </AlertDescription>
        </Alert>
      ) : (
        <div
          role="status"
          className="flex h-48 flex-col items-center justify-center gap-2 rounded-lg border border-border bg-surface-sunken text-sm text-muted-foreground"
        >
          <Spinner />
          <span>Opening the map…</span>
        </div>
      )}
      <div className="flex justify-end">
        <Button type="button" variant="secondary" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    </div>
  );
}

function FieldErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return <FieldError>{message}</FieldError>;
}

interface StopDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  stop?: IStopWithAudio | null;
  depotId?: string | null;
  organizationId?: string | null;
  createdBy?: string | null;
  canManageAudio?: boolean;
  onSave: (
    payload: IStopCreate | IStopUpdate,
    audioFile?: File | null,
    deleteExistingAudio?: boolean,
    existingAudio?: { id?: string; url?: string }
  ) => Promise<unknown>;
}

export function StopDialog({
  open,
  onOpenChange,
  stop,
  depotId = null,
  organizationId = null,
  createdBy = null,
  canManageAudio = true,
  onSave,
}: StopDialogProps) {
  const isEdit = Boolean(stop);
  const [currentStep, setCurrentStep] = useState<number>(1);

  // Form Fields - Step 1
  const [formName, setFormName] = useState("");
  const [formNameError, setFormNameError] = useState("");

  const [upLat, setUpLat] = useState("");
  const [upLatError, setUpLatError] = useState("");

  const [upLon, setUpLon] = useState("");
  const [upLonError, setUpLonError] = useState("");

  const [downLat, setDownLat] = useState("");
  const [downLatError, setDownLatError] = useState("");

  const [downLon, setDownLon] = useState("");
  const [downLonError, setDownLonError] = useState("");

  const [formActive, setFormActive] = useState(true);

  // Audio Upload / Management - Step 2
  const [selectedAudioFile, setSelectedAudioFile] = useState<File | null>(null);
  const [audioFileError, setAudioFileError] = useState("");
  const [markedDeleteExistingAudio, setMarkedDeleteExistingAudio] = useState(false);

  const [isCheckingStep, setIsCheckingStep] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [mapPickerDirection, setMapPickerDirection] =
    useState<StopDirection | null>(null);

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
    const previous = direction === "up" ? parsedUpLocation : parsedDownLocation;
    if (previous?.latitude === coords.latitude && previous.longitude === coords.longitude) return;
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

  const steps = canManageAudio
    ? [
        { num: 1, title: "Stop Information", icon: MapPin },
        { num: 2, title: "Public Address Audio", icon: Volume2 },
      ]
    : [{ num: 1, title: "Stop Information", icon: MapPin }];

  // Existing Audio extraction
  const existingAudio: IStopAudio | null = React.useMemo(() => {
    if (!stop?.stop_audios) return null;
    if (Array.isArray(stop.stop_audios)) {
      return stop.stop_audios[0] || null;
    }
    return stop.stop_audios;
  }, [stop]);

  // Reset form values on open or stop change
  useEffect(() => {
    if (open) {
      // Rehydrate the existing dialog when another stop is supplied or the dialog reopens.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCurrentStep(1);
      if (stop) {
        setFormName(stop.name || "");
        setUpLat(stop.up_latitude != null ? String(stop.up_latitude) : "");
        setUpLon(stop.up_longitude != null ? String(stop.up_longitude) : "");
        setDownLat(stop.down_latitude != null ? String(stop.down_latitude) : "");
        setDownLon(stop.down_longitude != null ? String(stop.down_longitude) : "");
        setFormActive(stop.active !== false);
      } else {
        setFormName("");
        setUpLat("");
        setUpLon("");
        setDownLat("");
        setDownLon("");
        setFormActive(true);
      }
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
  }, [open, stop]);

  // Sanitize and handle coordinate inputs (Alphabets strictly forbidden; supports real-world decimal formats like 90.2112)
  const handleCoordinateChange = (
    val: string,
    setter: (val: string) => void,
    errorSetter: (err: string) => void,
    limit: number
  ) => {
    if (/[a-zA-Z]/.test(val)) {
      errorSetter("Alphabets are not allowed. Please enter a valid decimal number.");
      val = val.replace(/[a-zA-Z]/g, "");
    } else {
      errorSetter("");
    }

    // Clean any invalid characters, keeping only digits, negative sign, and single decimal point
    const sanitized = val
      .replace(/[^0-9.-]/g, "")
      .replace(/(?!^)-/g, "")
      .replace(/(\..*)\./g, "$1");

    setter(sanitized);

    // Validate real-world format
    if (sanitized.trim().length > 0 && sanitized !== "-" && sanitized !== ".") {
      const num = parseCoordinate(sanitized);
      if (isNaN(num)) {
        errorSetter("Must be a valid decimal number.");
      } else if (Math.abs(num) > limit) {
        errorSetter(`Coordinate value must be within -${limit} to ${limit} degrees.`);
      } else {
        errorSetter("");
      }
    }
  };

  const handleClose = () => {
    onOpenChange(false);
  };

  // Step 1 -> Step 2 Validation
  const handleNext = async () => {
    let hasError = false;
    const trimmedName = formName.trim();

    // 1. Stop Name validation
    if (!trimmedName) {
      setFormNameError("Stop name is required.");
      hasError = true;
    } else {
      setFormNameError("");
    }

    // 2. Coordinate validations (Required, Real-world decimal formats, strictly no alphabets)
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

    // 3. Duplicate check for stop name in this depot or personal catalog
    try {
      setIsCheckingStep(true);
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
    } catch (err) {
      console.warn("Stop duplicate check error:", err);
    } finally {
      setIsCheckingStep(false);
    }

    if (!canManageAudio) {
      await handleSubmit();
      return;
    }

    setMapPickerDirection(null);
    setCurrentStep(2);
  };

  const handleBack = () => {
    setCurrentStep(1);
  };

  // Form Submission on Step 2 (or Step 1 when canManageAudio is false)
  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();

    if (canManageAudio && currentStep === 1) {
      await handleNext();
      return;
    }

    const trimmedName = formName.trim();
    if (
      !trimmedName ||
      !parsedUpLocation ||
      Boolean(downLatError) ||
      Boolean(downLonError)
    ) {
      setCurrentStep(1);
      await handleNext();
      return;
    }

    try {
      setIsSubmitting(true);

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

      await onSave(
        stop ? { ...payload, id: stop.id } : payload,
        selectedAudioFile,
        markedDeleteExistingAudio,
        existingAudio ? { id: existingAudio.id, url: existingAudio.url } : undefined
      );

      onOpenChange(false);
    } catch (err) {
      console.error("Stop submit error:", err);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && (isSubmitting || isCheckingStep)) return;
        handleClose();
      }}
      disablePointerDismissal={true}
    >
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader className="border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-brand-text">
              {isEdit ? <Pencil className="size-4" /> : <Plus className="size-4" />}
            </div>
            <div>
              <DialogTitle>{isEdit ? "Edit Transit Stop" : "Add Transit Stop"}</DialogTitle>
              <DialogDescription>
                {isEdit
                  ? "Modify stop coordinates, operational status, and announcement audio."
                  : "Provision a new transit stop with coordinate waypoints and public address audio."}
              </DialogDescription>
            </div>
          </div>

          <div
            className={cn(
              "grid gap-2 pt-3",
              canManageAudio ? "grid-cols-2" : "grid-cols-1"
            )}
          >
            {steps.map((step) => {
              const Icon = step.icon;
              const isPassed = step.num < currentStep;
              const isCurrent = step.num === currentStep;
              return (
                <div
                  key={step.num}
                  className={cn(
                    "flex flex-col items-center gap-1 border-b-2 pb-1.5 text-center transition-colors",
                    isCurrent
                      ? "border-primary font-semibold text-brand-text"
                      : isPassed
                        ? "border-success text-success"
                        : "border-border text-muted-foreground"
                  )}
                >
                  <div className="flex items-center gap-1.5 text-xs">
                    {isPassed ? (
                      <Check className="size-3.5 stroke-[3]" />
                    ) : (
                      <Icon className="size-3.5" />
                    )}
                    <span>
                      Step {step.num}: {step.title}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {currentStep === 1 && (
            <div className="space-y-4">
              <Field data-invalid={Boolean(formNameError) || undefined}>
                <FieldLabel htmlFor="stop-name">Stop Name *</FieldLabel>
                <Input
                  id="stop-name"
                  value={formName}
                  onChange={(e) => {
                    setFormName(e.target.value);
                    if (formNameError) setFormNameError("");
                  }}
                  placeholder="e.g. Majestic Bus Station"
                  aria-invalid={Boolean(formNameError)}
                  autoFocus
                />
                <FieldErrorText message={formNameError} />
              </Field>

              <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Compass className="size-4 shrink-0 text-brand-text" />
                  <span>Directional GPS Coordinates</span>
                  <span className="ml-auto text-xs font-normal text-muted-foreground">
                    Numbers only (e.g. 90.2112, 12.971598)
                  </span>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      Upward Direction
                    </span>
                    <Button
                      type="button"
                      variant={mapPickerDirection === "up" ? "primary" : "secondary"}
                      size="sm"
                      aria-expanded={mapPickerDirection === "up"}
                      aria-label={
                        mapPickerDirection === "up"
                          ? "Hide map for Up Route"
                          : "Set location on map for Up Route"
                      }
                      onClick={() =>
                        setMapPickerDirection((prev) =>
                          prev === "up" ? null : "up"
                        )
                      }
                    >
                      {mapPickerDirection === "up" ? (
                        <>
                          <X data-icon="inline-start" />
                          <span>Hide map</span>
                        </>
                      ) : (
                        <>
                          <MapIcon data-icon="inline-start" />
                          <span>Set location on map</span>
                        </>
                      )}
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field data-invalid={Boolean(upLatError) || undefined}>
                      <FieldLabel htmlFor="up-lat">Up Latitude *</FieldLabel>
                      <Input
                        id="up-lat"
                        value={upLat}
                        onChange={(e) =>
                          handleCoordinateChange(e.target.value, setUpLat, setUpLatError, 90)
                        }
                        onBlur={() => {
                          if (!upLat.trim()) setUpLatError("Up Latitude is required.");
                        }}
                        placeholder="e.g. 12.971598 or 90.2112"
                        className="font-mono"
                        aria-invalid={Boolean(upLatError)}
                      />
                      <FieldErrorText message={upLatError} />
                    </Field>
                    <Field data-invalid={Boolean(upLonError) || undefined}>
                      <FieldLabel htmlFor="up-lon">Up Longitude *</FieldLabel>
                      <Input
                        id="up-lon"
                        value={upLon}
                        onChange={(e) =>
                          handleCoordinateChange(e.target.value, setUpLon, setUpLonError, 180)
                        }
                        onBlur={() => {
                          if (!upLon.trim()) setUpLonError("Up Longitude is required.");
                        }}
                        placeholder="e.g. 77.594566"
                        className="font-mono"
                        aria-invalid={Boolean(upLonError)}
                      />
                      <FieldErrorText message={upLonError} />
                    </Field>
                  </div>
                  {open && mapPickerDirection === "up" && (
                    <Suspense
                      fallback={
                        <StopMapLoadingInline
                          onClose={() => setMapPickerDirection(null)}
                        />
                      }
                    >
                      <StopLocationPickerInline
                        key="up"
                        onClose={() => setMapPickerDirection(null)}
                        direction="up"
                        initialLocation={parsedUpLocation}
                        oppositeLocation={parsedDownLocation}
                        onConfirm={applyStopLocation}
                      />
                    </Suspense>
                  )}
                </div>

                <div className="flex flex-col gap-2 border-t border-border/60 pt-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      Downward Direction (Return)
                    </span>
                    <Button
                      type="button"
                      variant={mapPickerDirection === "down" ? "primary" : "secondary"}
                      size="sm"
                      aria-expanded={mapPickerDirection === "down"}
                      aria-label={
                        mapPickerDirection === "down"
                          ? "Hide map for Down Route"
                          : "Set location on map for Down Route"
                      }
                      onClick={() =>
                        setMapPickerDirection((prev) =>
                          prev === "down" ? null : "down"
                        )
                      }
                    >
                      {mapPickerDirection === "down" ? (
                        <>
                          <X data-icon="inline-start" />
                          <span>Hide map</span>
                        </>
                      ) : (
                        <>
                          <MapIcon data-icon="inline-start" />
                          <span>Set location on map</span>
                        </>
                      )}
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <Field data-invalid={Boolean(downLatError) || undefined}>
                      <FieldLabel htmlFor="down-lat">Down Latitude</FieldLabel>
                      <Input
                        id="down-lat"
                        value={downLat}
                        onChange={(e) =>
                          handleCoordinateChange(e.target.value, setDownLat, setDownLatError, 90)
                        }
                        placeholder="e.g. 12.971650 (optional)"
                        className="font-mono"
                        aria-invalid={Boolean(downLatError)}
                      />
                      <FieldErrorText message={downLatError} />
                    </Field>
                    <Field data-invalid={Boolean(downLonError) || undefined}>
                      <FieldLabel htmlFor="down-lon">Down Longitude</FieldLabel>
                      <Input
                        id="down-lon"
                        value={downLon}
                        onChange={(e) =>
                          handleCoordinateChange(e.target.value, setDownLon, setDownLonError, 180)
                        }
                        placeholder="e.g. 77.594610 (optional)"
                        className="font-mono"
                        aria-invalid={Boolean(downLonError)}
                      />
                      <FieldErrorText message={downLonError} />
                    </Field>
                  </div>
                  {open && mapPickerDirection === "down" && (
                    <Suspense
                      fallback={
                        <StopMapLoadingInline
                          onClose={() => setMapPickerDirection(null)}
                        />
                      }
                    >
                      <StopLocationPickerInline
                        key="down"
                        onClose={() => setMapPickerDirection(null)}
                        direction="down"
                        initialLocation={parsedDownLocation}
                        oppositeLocation={parsedUpLocation}
                        onConfirm={applyStopLocation}
                      />
                    </Suspense>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border p-3">
                <div className="space-y-0.5">
                  <FieldLabel htmlFor="stop-active-switch">Active Status</FieldLabel>
                  <p className="text-xs text-muted-foreground">
                    Enable or disable this stop for route scheduling and destination displays.
                  </p>
                </div>
                <Switch
                  id="stop-active-switch"
                  tone="success"
                  checked={formActive}
                  onCheckedChange={setFormActive}
                />
              </div>
            </div>
          )}

          {currentStep === 2 && (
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
          )}

          {currentStep === 1 ? (
            <DialogFooter>
              <Button
                type="button"
                variant="neutral"
                onClick={handleClose}
                disabled={isSubmitting || isCheckingStep}
              >
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleNext}
                disabled={isSubmitting || isCheckingStep}
              >
                {isCheckingStep ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    <span>Checking...</span>
                  </>
                ) : (
                  <>
                    <span>
                      {canManageAudio ? "Continue" : isEdit ? "Save Changes" : "Create Stop"}
                    </span>
                    <ChevronRight data-icon="inline-end" />
                  </>
                )}
              </Button>
            </DialogFooter>
          ) : (
            <DialogFooter className="sm:items-center sm:justify-between">
              <Button
                type="button"
                variant="neutral"
                onClick={handleBack}
                disabled={isSubmitting}
              >
                <ChevronLeft data-icon="inline-start" />
                <span>Back</span>
              </Button>
              <Button type="submit" disabled={isSubmitting}>
                {isSubmitting ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>{isEdit ? "Save Changes" : "Create Stop"}</span>
                )}
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
