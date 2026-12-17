import { useState } from "react";
import { cn } from "cn";
import { supabase } from "@/integrations/supabase/client";
import {
  provisionSTUOrganization,
  checkOrganizationNameDuplicate,
  checkOrganizationPhoneDuplicate,
} from "@/features/organizations";
import { notify } from "@/core/notifications/notificationService";
import { validateAccountPassword } from "@/shared/schemas/user.schema";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { EmptyState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Warehouse,
  KeyRound,
  Plus,
  Trash2,
  Sparkles,
  AlertCircle,
  Eye,
  EyeOff,
} from "lucide-react";

export interface STUOnboardingWizardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export interface IRegionItem {
  name: string;
}

export interface IDepotItem {
  name: string;
  regionName: string;
}

function FieldErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return <FieldError>{message}</FieldError>;
}

export function STUOnboardingWizardDialog({
  open,
  onOpenChange,
  onSuccess,
}: STUOnboardingWizardDialogProps) {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isValidatingStep, setIsValidatingStep] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);

  // Step 1: Customer Details
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [logo, setLogo] = useState("");

  // Step 2: Administrative Regions
  const [regions, setRegions] = useState<IRegionItem[]>([]);
  const [newRegionName, setNewRegionName] = useState("");

  // Step 3: Depots
  const [depots, setDepots] = useState<IDepotItem[]>([]);
  const [newDepotName, setNewDepotName] = useState("");
  const [newDepotRegion, setNewDepotRegion] = useState("");

  // Step 4: Administrator Account
  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  // Helper to clear errors for a field
  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const resetForm = () => {
    setCurrentStep(1);
    setErrors({});
    setShowPassword(false);
    setName("");
    setPhone("");
    setLogo("");
    setRegions([]);
    setNewRegionName("");
    setDepots([]);
    setNewDepotName("");
    setNewDepotRegion("");
    setAdminEmail("");
    setAdminPassword("");
  };

  const [showDiscardAlert, setShowDiscardAlert] = useState(false);

  const isFormDirty =
    currentStep > 1 ||
    Boolean(
      name.trim() ||
      phone.trim() ||
      regions.length > 0 ||
      depots.length > 0 ||
      adminEmail.trim()
    );

  const handleClose = () => {
    if (isSubmitting) return;
    if (isFormDirty) {
      setShowDiscardAlert(true);
      return;
    }
    resetForm();
    onOpenChange(false);
  };

  const handleConfirmDiscard = () => {
    setShowDiscardAlert(false);
    resetForm();
    onOpenChange(false);
  };

  const handleOpenChange = (nextOpen: boolean, details?: any) => {
    if (!nextOpen) {
      // Prevent closing when user clicks outside the dialog
      if (
        details?.reason === "outside-press" ||
        details?.reason === "outsidePress"
      ) {
        return;
      }
      handleClose();
    }
  };

  // ----------------------------------------------------
  // Step 3 Handlers (Regions)
  // ----------------------------------------------------
  const handleAddRegion = () => {
    if (regions.length >= 1) {
      setErrors((prev) => ({
        ...prev,
        newRegionName: "Maximum 1 region is allowed during organization onboarding.",
      }));
      return;
    }

    const trimmedName = newRegionName.trim();
    const regionErrors: Record<string, string> = {};

    if (!trimmedName) {
      regionErrors.newRegionName = "Region name is required.";
    } else if (trimmedName.length < 2) {
      regionErrors.newRegionName = "Region name must be at least 2 characters.";
    } else if (
      regions.some((r) => r.name.toLowerCase() === trimmedName.toLowerCase())
    ) {
      regionErrors.newRegionName = `Region "${trimmedName}" is already added.`;
    }

    if (Object.keys(regionErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...regionErrors }));
      return;
    }

    clearError("newRegionName");
    clearError("regionsList");

    const newRegion: IRegionItem = {
      name: trimmedName,
    };

    setRegions((prev) => [...prev, newRegion]);
    setNewRegionName("");

    if (!newDepotRegion) {
      setNewDepotRegion(trimmedName);
    }
  };

  const handleRemoveRegion = (regionNameToRemove: string) => {
    const remaining = regions.filter((r) => r.name !== regionNameToRemove);
    setRegions(remaining);
    // Cascade removal of child depots
    setDepots((prev) => prev.filter((d) => d.regionName !== regionNameToRemove));

    if (newDepotRegion === regionNameToRemove) {
      setNewDepotRegion(remaining[0]?.name || "");
    }
    if (remaining.length === 0) {
      setErrors((prev) => ({
        ...prev,
        regionsList: "At least one administrative region is required.",
      }));
    }
  };

  // ----------------------------------------------------
  // Step 4 Handlers (Depots)
  // ----------------------------------------------------
  const handleAddDepot = () => {
    if (depots.length >= 1) {
      setErrors((prev) => ({
        ...prev,
        newDepotName: "Maximum 1 depot is allowed during organization onboarding.",
      }));
      return;
    }

    const trimmedDepot = newDepotName.trim();
    const depotErrors: Record<string, string> = {};

    if (!trimmedDepot) {
      depotErrors.newDepotName = "Depot name is required.";
    } else if (trimmedDepot.length < 2) {
      depotErrors.newDepotName = "Depot name must be at least 2 characters.";
    } else if (
      depots.some((d) => d.name.toLowerCase() === trimmedDepot.toLowerCase())
    ) {
      depotErrors.newDepotName = `Depot "${trimmedDepot}" is already in the list.`;
    }

    if (!newDepotRegion) {
      depotErrors.newDepotRegion = "Please select an assigned parent region.";
    }

    if (Object.keys(depotErrors).length > 0) {
      setErrors((prev) => ({ ...prev, ...depotErrors }));
      return;
    }

    clearError("newDepotName");
    clearError("newDepotRegion");
    clearError("depotsList");

    const newDepot: IDepotItem = {
      name: trimmedDepot,
      regionName: newDepotRegion,
    };

    setDepots((prev) => [...prev, newDepot]);
    setNewDepotName("");
  };

  const handleRemoveDepot = (depotNameToRemove: string) => {
    const remaining = depots.filter((d) => d.name !== depotNameToRemove);
    setDepots(remaining);
    if (remaining.length === 0) {
      setErrors((prev) => ({
        ...prev,
        depotsList: "At least one operational depot is required.",
      }));
    }
  };

  // ----------------------------------------------------
  // Step Transitions & Validations
  // ----------------------------------------------------
  const handleNext = async () => {
    // Step 1 Validation
    if (currentStep === 1) {
      const step1Errors: Record<string, string> = {};
      const trimmedName = name.trim();
      const trimmedPhone = phone.trim();
      const trimmedLogo = logo.trim();

      if (!trimmedName) {
        step1Errors.name = "Organization name is required.";
      } else if (trimmedName.length < 2 || trimmedName.length > 100) {
        step1Errors.name = "Organization name must be between 2 and 100 characters.";
      } else if (!/^[a-zA-Z0-9\s&.,'_-]+$/.test(trimmedName)) {
        step1Errors.name = "Organization name contains invalid characters.";
      }

      if (!trimmedPhone) {
        step1Errors.phone = "Mobile number is required.";
      } else if (trimmedPhone.length !== 10 || !/^\d{10}$/.test(trimmedPhone)) {
        step1Errors.phone = "Mobile number must be exactly 10 digits.";
      }

      if (trimmedLogo && !/^https?:\/\/.+/i.test(trimmedLogo)) {
        step1Errors.logo = "Logo URL must start with http:// or https://";
      }

      if (Object.keys(step1Errors).length > 0) {
        setErrors(step1Errors);
        return;
      }

      // Check duplicates in database immediately before leaving Step 1
      try {
        setIsValidatingStep(true);
        const nameDuplicate = await checkOrganizationNameDuplicate(trimmedName);
        if (nameDuplicate) {
          setErrors({ name: `An organization with the name "${trimmedName}" already exists.` });
          return;
        }

        const phoneDuplicate = await checkOrganizationPhoneDuplicate(trimmedPhone);
        if (phoneDuplicate) {
          setErrors({ phone: `An organization with the mobile number "${trimmedPhone}" already exists.` });
          return;
        }
      } catch (err: any) {
        console.warn("Duplicate pre-check warning:", err);
      } finally {
        setIsValidatingStep(false);
      }

      setErrors({});
    }

    // Step 2 Validation: Regions
    if (currentStep === 2) {
      if (regions.length === 0) {
        setErrors({
          regionsList: "Please add at least one administrative region before continuing.",
        });
        return;
      }
      setErrors({});
    }

    // Step 3 Validation: Depots
    if (currentStep === 3) {
      if (depots.length === 0) {
        setErrors({
          depotsList: "Please add at least one depot before continuing.",
        });
        return;
      }
      setErrors({});
    }

    setErrors({});
    setCurrentStep((prev) => Math.min(prev + 1, 4));
  };

  const handleBack = () => {
    setErrors({});
    setCurrentStep((prev) => Math.max(prev - 1, 1));
  };

  // ----------------------------------------------------
  // Step 4: Final Submission
  // ----------------------------------------------------
  const handleSubmitProvisioning = async () => {
    const step4Errors: Record<string, string> = {};
    const trimmedAdminEmail = adminEmail.trim();

    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!trimmedAdminEmail) {
      step4Errors.adminEmail = "Administrator login email is required.";
    } else if (!emailRegex.test(trimmedAdminEmail)) {
      step4Errors.adminEmail = "Please enter a valid administrator email address.";
    }

    const passwordError = validateAccountPassword(adminPassword);
    if (passwordError) {
      step4Errors.adminPassword = passwordError;
    }

    if (Object.keys(step4Errors).length > 0) {
      setErrors(step4Errors);
      return;
    }

    setErrors({});

    try {
      setIsSubmitting(true);
      await provisionSTUOrganization({
        organization: {
          name: name.trim(),
          email: "",
          phone: phone.trim(),
          logo: logo.trim() || null,
          PIS: true,
          PAS: false,
          ITMS: false,
          v1_routes: false,
          v2_routes: true,
        },
        regions: regions.map((r) => r.name),
        depots: depots.map((d) => ({ name: d.name, regionName: d.regionName })),
        adminUser: {
          email: trimmedAdminEmail,
          password: adminPassword,
        },
      });

      notify.success(
        "Organization Created Successfully",
        `Created "${name.trim()}" with ${regions.length} regions, ${depots.length} depots, and admin credentials.`
      );
      resetForm();
      onOpenChange(false);
      onSuccess?.();
    } catch (err: any) {
      const msg = err?.message || "Failed to create organization.";
      const lower = msg.toLowerCase();
      if (
        lower.includes("admin email") ||
        lower.includes("cannot be the same") ||
        lower.includes("already registered in authentication") ||
        lower.includes("already registered to another organization") ||
        lower.includes("user with email")
      ) {
        setErrors({ adminEmail: msg });
      } else {
        setErrors({ submit: msg });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const steps = [
    { num: 1, title: "Organization Details", icon: Building2 },
    { num: 2, title: "Regions", icon: Compass },
    { num: 3, title: "Bus Depots", icon: Warehouse },
    { num: 4, title: "Admin & Create", icon: KeyRound },
  ];

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange} disablePointerDismissal={true}>
        <DialogContent className="sm:max-w-3xl">
          {/* Dialog Header */}
          <DialogHeader className="border-b border-border pb-3">
            <div className="flex items-center gap-3">
              <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-brand-text">
                <Sparkles className="size-5" />
              </div>
              <div>
                <DialogTitle>Create Organization</DialogTitle>
                <DialogDescription>
                  Set up transit organization, administrative regions, bus depots, and master credentials.
                </DialogDescription>
              </div>
            </div>

            {/* Stepper Wizard Bar */}
            <div className="grid grid-cols-4 gap-2 pt-4">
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
                          : "border-border text-muted-foreground opacity-70"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs">
                      {isPassed ? (
                        <Check className="size-3.5 stroke-[3]" />
                      ) : (
                        <Icon className="size-3.5" />
                      )}
                      <span className="hidden font-medium sm:inline">{step.title}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </DialogHeader>

          {/* Step 1: Customer & Organization Information */}
          {currentStep === 1 && (
            <div className="space-y-4 py-1">
              <Field data-invalid={Boolean(errors.name) || undefined}>
                <FieldLabel htmlFor="stu-name">Organization / Agency Name *</FieldLabel>
                <Input
                  id="stu-name"
                  type="text"
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    clearError("name");
                  }}
                  onBlur={async () => {
                    const trimmed = name.trim();
                    if (trimmed && trimmed.length >= 2) {
                      try {
                        const isDup = await checkOrganizationNameDuplicate(trimmed);
                        if (isDup) {
                          setErrors((prev) => ({
                            ...prev,
                            name: `An organization with the name "${trimmed}" already exists.`,
                          }));
                        }
                      } catch (err) {
                        console.warn("Name duplicate check error:", err);
                      }
                    }
                  }}
                  placeholder="e.g. Karnataka State Road Transport Corporation (KSRTC)"
                  aria-invalid={Boolean(errors.name)}
                  autoFocus
                />
                <FieldErrorText message={errors.name} />
              </Field>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field data-invalid={Boolean(errors.phone) || undefined}>
                  <FieldLabel htmlFor="stu-phone">Mobile Number *</FieldLabel>
                  <Input
                    id="stu-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={phone}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                      setPhone(digitsOnly);
                      clearError("phone");
                    }}
                    onBlur={async () => {
                      const trimmed = phone.trim();
                      if (!trimmed) {
                        setErrors((prev) => ({ ...prev, phone: "Mobile number is required." }));
                        return;
                      }
                      if (trimmed.length !== 10 || !/^\d{10}$/.test(trimmed)) {
                        setErrors((prev) => ({
                          ...prev,
                          phone: "Mobile number must be exactly 10 digits.",
                        }));
                        return;
                      }
                      try {
                        const isDup = await checkOrganizationPhoneDuplicate(trimmed);
                        if (isDup) {
                          setErrors((prev) => ({
                            ...prev,
                            phone: `An organization with the mobile number "${trimmed}" already exists.`,
                          }));
                        }
                      } catch (err) {
                        console.warn("Phone duplicate check error:", err);
                      }
                    }}
                    placeholder="e.g. 9876543210"
                    aria-invalid={Boolean(errors.phone)}
                  />
                  <FieldErrorText message={errors.phone} />
                </Field>

                <Field data-invalid={Boolean(errors.logo) || undefined}>
                  <FieldLabel htmlFor="stu-logo">Agency Logo URL (Optional)</FieldLabel>
                  <Input
                    id="stu-logo"
                    type="url"
                    value={logo}
                    onChange={(e) => {
                      setLogo(e.target.value);
                      clearError("logo");
                    }}
                    placeholder="https://cdn.agency.gov.in/logo.png"
                    aria-invalid={Boolean(errors.logo)}
                  />
                  <FieldErrorText message={errors.logo} />
                </Field>
              </div>
            </div>
          )}

          {/* Step 2: Administrative Regions */}
          {currentStep === 2 && (
            <div className="space-y-3 py-1">
              <div>
                <span className="block text-sm font-semibold text-foreground">
                  Administrative Regions
                </span>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Define the administrative operating region governing this undertaking (maximum 1 region during onboarding).
                </p>
              </div>

              <Card className="bg-muted/20 py-0 shadow-none">
                <CardContent className="flex flex-col items-stretch gap-2.5 p-3 sm:flex-row sm:items-end">
                  <Field className="min-w-0 flex-1" data-invalid={Boolean(errors.newRegionName) || undefined}>
                    <FieldLabel htmlFor="region-name-input">Region Name *</FieldLabel>
                    <Input
                      id="region-name-input"
                      type="text"
                      value={newRegionName}
                      onChange={(e) => {
                        setNewRegionName(e.target.value);
                        clearError("newRegionName");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddRegion();
                        }
                      }}
                      disabled={regions.length >= 1}
                      placeholder={
                        regions.length >= 1
                          ? "Maximum 1 region reached"
                          : "e.g. Bangalore Central Region, Mysore Region..."
                      }
                      aria-invalid={Boolean(errors.newRegionName)}
                      autoFocus
                    />
                    <FieldErrorText message={errors.newRegionName} />
                  </Field>

                  <Button
                    type="button"
                    onClick={handleAddRegion}
                    disabled={regions.length >= 1}
                    className="shrink-0"
                  >
                    <Plus data-icon="inline-start" />
                    Add Region
                  </Button>
                </CardContent>
              </Card>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between px-0.5 text-xs">
                  <span className="font-semibold text-foreground">
                    Configured Region ({regions.length}/1)
                  </span>
                </div>

                {regions.length === 0 ? (
                  <EmptyState
                    icon={<Compass className="size-4 text-muted-foreground" />}
                    title="No administrative regions added"
                    description="Add at least one region to map child bus depots."
                    className="py-6"
                  />
                ) : (
                  <div className="flex max-h-[240px] flex-col gap-2 overflow-y-auto pr-1">
                    {regions.map((reg) => {
                      const assignedDepotCount = depots.filter(
                        (d) => d.regionName === reg.name
                      ).length;
                      return (
                        <div
                          key={reg.name}
                          className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-brand-text">
                              <Compass className="size-4" />
                            </div>
                            <div className="min-w-0">
                              <span className="block truncate text-xs font-semibold text-foreground">
                                {reg.name}
                              </span>
                              <span className="mt-0.5 block text-xs text-muted-foreground tabular-nums">
                                {assignedDepotCount} depot(s) mapped
                              </span>
                            </div>
                          </div>

                          <Button
                            type="button"
                            variant="neutral"
                            size="icon-sm"
                            onClick={() => handleRemoveRegion(reg.name)}
                            className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label={`Remove region ${reg.name}`}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <FieldErrorText message={errors.regionsList} />
              </div>
            </div>
          )}

          {/* Step 3: Depots & Operational Units */}
          {currentStep === 3 && (
            <div className="space-y-3 py-1">
              <div>
                <span className="block text-sm font-semibold text-foreground">
                  Operational Bus Depots
                </span>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Register the bus depot and map it to its parent administrative region (maximum 1 depot during onboarding).
                </p>
              </div>

              <Card className="bg-muted/20 py-0 shadow-none">
                <CardContent className="flex flex-col items-stretch gap-2.5 p-3 sm:flex-row sm:items-end">
                  <Field
                    className="min-w-0 flex-1 sm:w-2/5"
                    data-invalid={Boolean(errors.newDepotRegion) || undefined}
                  >
                    <FieldLabel htmlFor="depot-region-select">Parent Region *</FieldLabel>
                    <Select
                      value={newDepotRegion}
                      onValueChange={(val) => {
                        setNewDepotRegion(val || "");
                        clearError("newDepotRegion");
                      }}
                    >
                      <SelectTrigger
                        id="depot-region-select"
                        aria-invalid={Boolean(errors.newDepotRegion)}
                        className="w-full"
                      >
                        <SelectValue placeholder="Select parent region" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {regions.map((r) => (
                            <SelectItem key={r.name} value={r.name}>
                              {r.name}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <FieldErrorText message={errors.newDepotRegion} />
                  </Field>

                  <Field
                    className="min-w-0 flex-1 sm:w-2/5"
                    data-invalid={Boolean(errors.newDepotName) || undefined}
                  >
                    <FieldLabel htmlFor="depot-name-input">Depot Name *</FieldLabel>
                    <Input
                      id="depot-name-input"
                      type="text"
                      value={newDepotName}
                      onChange={(e) => {
                        setNewDepotName(e.target.value);
                        clearError("newDepotName");
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddDepot();
                        }
                      }}
                      disabled={depots.length >= 1}
                      placeholder={
                        depots.length >= 1
                          ? "Maximum 1 depot reached"
                          : "e.g. Depot 28 - Hebbal"
                      }
                      aria-invalid={Boolean(errors.newDepotName)}
                      autoFocus
                    />
                    <FieldErrorText message={errors.newDepotName} />
                  </Field>

                  <Button
                    type="button"
                    onClick={handleAddDepot}
                    disabled={depots.length >= 1}
                    className="shrink-0"
                  >
                    <Plus data-icon="inline-start" />
                    Add Depot
                  </Button>
                </CardContent>
              </Card>

              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between px-0.5 text-xs">
                  <span className="font-semibold text-foreground">
                    Configured Depot ({depots.length}/1)
                  </span>
                </div>

                {depots.length === 0 ? (
                  <EmptyState
                    icon={<Warehouse className="size-4 text-muted-foreground" />}
                    title="No bus depots configured yet"
                    description="Register at least one depot to proceed with provisioning."
                    className="py-6"
                  />
                ) : (
                  <div className="flex max-h-[240px] flex-col gap-2 overflow-y-auto pr-1">
                    {depots.map((dep) => (
                      <div
                        key={dep.name}
                        className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-brand-text">
                            <Warehouse className="size-4" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <span className="block truncate text-xs font-semibold text-foreground">
                              {dep.name}
                            </span>
                            <Badge variant="secondary">Region: {dep.regionName}</Badge>
                          </div>
                        </div>

                        <Button
                          type="button"
                          variant="neutral"
                          size="icon-sm"
                          onClick={() => handleRemoveDepot(dep.name)}
                          className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label={`Remove depot ${dep.name}`}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <FieldErrorText message={errors.depotsList} />
              </div>
            </div>
          )}

          {/* Step 4: Administrator Account & Review */}
          {currentStep === 4 && (
            <div className="space-y-4 py-1">
              <div>
                <span className="block text-sm font-semibold text-foreground">
                  Master Administrator Credentials &amp; Review
                </span>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Configure initial Organization Admin login credentials and review tenant setup details.
                </p>
              </div>

              <Card className="bg-muted/20 py-0 shadow-none">
                <CardContent className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                  <Field data-invalid={Boolean(errors.adminEmail) || undefined}>
                    <FieldLabel htmlFor="admin-email-input">Administrator Email *</FieldLabel>
                    <Input
                      id="admin-email-input"
                      type="email"
                      value={adminEmail}
                      onChange={(e) => {
                        setAdminEmail(e.target.value);
                        clearError("adminEmail");
                      }}
                      onBlur={async () => {
                        const trimmed = adminEmail.trim();
                        const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
                        if (trimmed && emailRegex.test(trimmed)) {
                          try {
                            const { data: existingUser } = await supabase
                              .from("users")
                              .select("id, organization_id, deleted")
                              .eq("email", trimmed)
                              .maybeSingle();

                            if (existingUser && existingUser.organization_id && !existingUser.deleted) {
                              setErrors((prev) => ({
                                ...prev,
                                adminEmail: `A user with email "${trimmed}" is already registered to another organization.`,
                              }));
                            }
                          } catch (err) {
                            console.warn("Admin email pre-check warning:", err);
                          }
                        }
                      }}
                      placeholder="admin@agency.gov.in"
                      autoComplete="off"
                      aria-invalid={Boolean(errors.adminEmail)}
                      autoFocus
                    />
                    <FieldErrorText message={errors.adminEmail} />
                  </Field>

                  <Field data-invalid={Boolean(errors.adminPassword) || undefined}>
                    <FieldLabel htmlFor="admin-pwd-input">Password *</FieldLabel>
                    <div className="relative">
                      <Input
                        id="admin-pwd-input"
                        type={showPassword ? "text" : "password"}
                        value={adminPassword}
                        onChange={(e) => {
                          setAdminPassword(e.target.value);
                          clearError("adminPassword");
                        }}
                        placeholder="Enter your password"
                        autoComplete="new-password"
                        className="pr-9"
                        aria-invalid={Boolean(errors.adminPassword)}
                      />
                      <Button
                        type="button"
                        variant="neutral"
                        size="icon-sm"
                        className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                        onClick={() => setShowPassword((prev) => !prev)}
                        aria-label={showPassword ? "Hide password" : "Show password"}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </Button>
                    </div>
                    <FieldErrorText message={errors.adminPassword} />
                  </Field>
                </CardContent>
              </Card>

              <Card className="py-0 shadow-none">
                <CardContent className="space-y-2 p-4">
                  <span className="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Provisioning Summary Preview
                  </span>

                  <div className="grid grid-cols-1 gap-3 pt-1 text-xs sm:grid-cols-3">
                    <div className="space-y-1 sm:border-r sm:border-border/60 sm:pr-3">
                      <span className="block text-muted-foreground">Agency</span>
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Building2 className="size-3.5 shrink-0 text-brand-text" />
                        <span className="truncate">{name || "—"}</span>
                      </div>
                    </div>

                    <div className="space-y-1 sm:border-r sm:border-border/60 sm:pr-3">
                      <span className="block text-muted-foreground">Hierarchy Structure</span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary">
                          <Compass data-icon="inline-start" />
                          {regions.length} Regions
                        </Badge>
                        <Badge variant="secondary">
                          <Warehouse data-icon="inline-start" />
                          {depots.length} Depots
                        </Badge>
                      </div>
                      <span className="block truncate text-muted-foreground tabular-nums">
                        Mobile: {phone || "—"}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <span className="block text-muted-foreground">Module Access</span>
                      <div className="flex flex-wrap gap-1.5">
                        <Badge variant="info">PIS - V2 (Default)</Badge>
                      </div>
                      <span className="block text-muted-foreground">
                        Configure modules in Access Registry
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {errors.submit && (
                <Alert variant="destructive">
                  <AlertCircle />
                  <AlertTitle>Provisioning Failed</AlertTitle>
                  <AlertDescription>{errors.submit}</AlertDescription>
                </Alert>
              )}
            </div>
          )}

          {/* Wizard Footer Controls */}
          <DialogFooter className="sm:items-center sm:justify-between">
            <div>
              {currentStep > 1 && (
                <Button
                  type="button"
                  variant="neutral"
                  onClick={handleBack}
                  disabled={isSubmitting}
                >
                  <ChevronLeft data-icon="inline-start" />
                  Back
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {currentStep < 4 ? (
                <Button
                  type="button"
                  onClick={handleNext}
                  disabled={isValidatingStep}
                >
                  {isValidatingStep ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      <span>Checking...</span>
                    </>
                  ) : (
                    <>
                      <span>Continue</span>
                      <ChevronRight data-icon="inline-end" />
                    </>
                  )}
                </Button>
              ) : (
                <Button
                  type="button"
                  onClick={handleSubmitProvisioning}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <Sparkles data-icon="inline-start" />
                      Submit
                    </>
                  )}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmAlertDialog
        open={showDiscardAlert}
        onOpenChange={setShowDiscardAlert}
        tone="warning"
        title="Discard Organization Setup?"
        description="You have unsaved changes in the setup wizard. Closing now will discard all entered organization details, regions, and depots."
        cancelLabel="Continue Setup"
        confirmLabel="Discard & Close"
        onConfirm={handleConfirmDiscard}
      />
    </>
  );
}

export default STUOnboardingWizardDialog;
