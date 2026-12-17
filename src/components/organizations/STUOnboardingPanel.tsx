import { useEffect, useState } from "react";
import { cn } from "cn";
import { supabase } from "@/integrations/supabase/client";
import {
  provisionSTUOrganization,
  checkOrganizationNameDuplicate,
  checkOrganizationPhoneDuplicate,
} from "@/features/organizations";
import { notify } from "@/core/notifications/notificationService";
import { validateAccountPassword } from "@/shared/schemas/user.schema";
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
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { EmptyState } from "@/components/common/StateFeedback";
import { DetailSection, DetailWorkspacePanel } from "@/components/master-detail";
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
  X,
} from "lucide-react";

interface IRegionItem {
  name: string;
}

interface IDepotItem {
  name: string;
  regionName: string;
}

interface STUOnboardingPanelProps {
  onCancel: () => void;
  onSuccess: () => void;
  onDirtyChange: (dirty: boolean) => void;
}

export function STUOnboardingPanel({
  onCancel,
  onSuccess,
  onDirtyChange,
}: STUOnboardingPanelProps) {
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isValidatingStep, setIsValidatingStep] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPassword, setShowPassword] = useState(false);

  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [logo, setLogo] = useState("");

  const [regions, setRegions] = useState<IRegionItem[]>([]);
  const [newRegionName, setNewRegionName] = useState("");

  const [depots, setDepots] = useState<IDepotItem[]>([]);
  const [newDepotName, setNewDepotName] = useState("");
  const [newDepotRegion, setNewDepotRegion] = useState("");

  const [adminEmail, setAdminEmail] = useState("");
  const [adminPassword, setAdminPassword] = useState("");

  const isDirty =
    currentStep > 1 ||
    Boolean(
      name.trim() ||
        phone.trim() ||
        logo.trim() ||
        regions.length > 0 ||
        depots.length > 0 ||
        adminEmail.trim() ||
        adminPassword.trim()
    );

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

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

    setRegions((prev) => [...prev, { name: trimmedName }]);
    setNewRegionName("");
    if (!newDepotRegion) {
      setNewDepotRegion(trimmedName);
    }
  };

  const handleRemoveRegion = (regionNameToRemove: string) => {
    const remaining = regions.filter((r) => r.name !== regionNameToRemove);
    setRegions(remaining);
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

    setDepots((prev) => [
      ...prev,
      { name: trimmedDepot, regionName: newDepotRegion },
    ]);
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

  const handleNext = async () => {
    if (currentStep === 1) {
      const step1Errors: Record<string, string> = {};
      const trimmedName = name.trim();
      const trimmedPhone = phone.trim();
      const trimmedLogo = logo.trim();

      if (!trimmedName) {
        step1Errors.name = "Organization name is required.";
      } else if (trimmedName.length < 2 || trimmedName.length > 100) {
        step1Errors.name =
          "Organization name must be between 2 and 100 characters.";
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

      try {
        setIsValidatingStep(true);
        const nameDuplicate = await checkOrganizationNameDuplicate(trimmedName);
        if (nameDuplicate) {
          setErrors({
            name: `An organization with the name "${trimmedName}" already exists.`,
          });
          return;
        }
        const phoneDuplicate =
          await checkOrganizationPhoneDuplicate(trimmedPhone);
        if (phoneDuplicate) {
          setErrors({
            phone: `An organization with the mobile number "${trimmedPhone}" already exists.`,
          });
          return;
        }
      } catch (err) {
        console.warn("Duplicate pre-check warning:", err);
      } finally {
        setIsValidatingStep(false);
      }

      setErrors({});
    }

    if (currentStep === 2) {
      if (regions.length === 0) {
        setErrors({
          regionsList:
            "Please add at least one administrative region before continuing.",
        });
        return;
      }
      setErrors({});
    }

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

  const handleSubmitProvisioning = async () => {
    const step4Errors: Record<string, string> = {};
    const trimmedAdminEmail = adminEmail.trim();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

    if (!trimmedAdminEmail) {
      step4Errors.adminEmail = "Administrator login email is required.";
    } else if (!emailRegex.test(trimmedAdminEmail)) {
      step4Errors.adminEmail =
        "Please enter a valid administrator email address.";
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
      onDirtyChange(false);
      onSuccess();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to create organization.";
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
    <DetailWorkspacePanel
      mode="create"
      icon={<Sparkles />}
      title="Create Organization"
      subtitle="Set up transit organization, administrative region, bus depot, and initial administrator credentials."
      footer={
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="neutral"
              size="sm"
              onClick={onCancel}
              disabled={isSubmitting || isValidatingStep}
            >
              <X data-icon="inline-start" />
              Cancel
            </Button>
            {isDirty && (
              <Badge variant="warning" className="font-medium">
                Unsaved changes
              </Badge>
            )}
          </div>

          <div className="flex items-center gap-2">
            {currentStep > 1 && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={handleBack}
                disabled={isSubmitting || isValidatingStep}
              >
                <ChevronLeft data-icon="inline-start" />
                Back
              </Button>
            )}

            {currentStep < 4 ? (
              <Button
                type="button"
                size="sm"
                onClick={handleNext}
                disabled={isValidatingStep}
              >
                {isValidatingStep ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Validating...
                  </>
                ) : (
                  <>
                    Continue
                    <ChevronRight data-icon="inline-end" />
                  </>
                )}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={handleSubmitProvisioning}
                disabled={isSubmitting}
              >
                {isSubmitting ? (
                  <>
                    <Spinner data-icon="inline-start" />
                    Provisioning...
                  </>
                ) : (
                  <>
                    <Sparkles data-icon="inline-start" />
                    Create Organization
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
      }
    >
      {/* Stepper Indicator */}
      <div className="grid grid-cols-4 gap-2 rounded-xl border border-border bg-card p-3">
        {steps.map((step) => {
          const Icon = step.icon;
          const isPassed = step.num < currentStep;
          const isCurrent = step.num === currentStep;
          return (
            <div
              key={step.num}
              className={cn(
                "flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors",
                isCurrent
                  ? "border-brand-border bg-brand-subtle text-brand-subtle-foreground font-semibold"
                  : isPassed
                    ? "border-success/30 bg-success-subtle text-success-subtle-foreground"
                    : "border-border bg-surface-sunken text-muted-foreground"
              )}
            >
              {isPassed ? (
                <Check className="size-3.5 shrink-0 stroke-[3]" />
              ) : (
                <Icon className="size-3.5 shrink-0" />
              )}
              <span className="truncate">
                {step.num}. {step.title}
              </span>
            </div>
          );
        })}
      </div>

      {errors.submit && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Provisioning Error</AlertTitle>
          <AlertDescription>{errors.submit}</AlertDescription>
        </Alert>
      )}

      {/* Step 1: Organization Information */}
      {currentStep === 1 && (
        <DetailSection
          title="Organization Details"
          description="Core agency identity and contact information."
          icon={<Building2 />}
        >
          <FieldGroup>
            <Field data-invalid={Boolean(errors.name) || undefined}>
              <FieldLabel htmlFor="stu-name">
                Organization / Agency Name *
              </FieldLabel>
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
              {errors.name && <FieldError>{errors.name}</FieldError>}
            </Field>

            <div className="grid grid-cols-2 gap-4">
              <Field data-invalid={Boolean(errors.phone) || undefined}>
                <FieldLabel htmlFor="stu-phone">Mobile Number *</FieldLabel>
                <Input
                  id="stu-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  value={phone}
                  onChange={(e) => {
                    const digitsOnly = e.target.value
                      .replace(/\D/g, "")
                      .slice(0, 10);
                    setPhone(digitsOnly);
                    clearError("phone");
                  }}
                  onBlur={async () => {
                    const trimmed = phone.trim();
                    if (!trimmed) {
                      setErrors((prev) => ({
                        ...prev,
                        phone: "Mobile number is required.",
                      }));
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
                      const isDup =
                        await checkOrganizationPhoneDuplicate(trimmed);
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
                {errors.phone && <FieldError>{errors.phone}</FieldError>}
              </Field>

              <Field data-invalid={Boolean(errors.logo) || undefined}>
                <FieldLabel htmlFor="stu-logo">
                  Agency Logo URL (Optional)
                </FieldLabel>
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
                {errors.logo && <FieldError>{errors.logo}</FieldError>}
              </Field>
            </div>
          </FieldGroup>
        </DetailSection>
      )}

      {/* Step 2: Administrative Regions */}
      {currentStep === 2 && (
        <DetailSection
          title="Administrative Regions"
          description="Define the initial administrative operating region (maximum 1 during onboarding)."
          icon={<Compass />}
          actions={
            <Badge variant="secondary" className="tabular-nums">
              {regions.length} / 1
            </Badge>
          }
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-end gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
              <Field
                className="min-w-0 flex-1"
                data-invalid={Boolean(errors.newRegionName) || undefined}
              >
                <FieldLabel htmlFor="region-name-input">
                  Region Name *
                </FieldLabel>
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
                      : "e.g. Bangalore Central Region"
                  }
                  aria-invalid={Boolean(errors.newRegionName)}
                  autoFocus
                />
                {errors.newRegionName && (
                  <FieldError>{errors.newRegionName}</FieldError>
                )}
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
            </div>

            {regions.length === 0 ? (
              <EmptyState
                icon={<Compass className="size-4 text-muted-foreground" />}
                title="No administrative regions added"
                description="Add at least one region to map child bus depots."
                className="py-6"
              />
            ) : (
              <div className="flex flex-col gap-2">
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
                        <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-subtle-foreground">
                          <Compass className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-foreground">
                            {reg.name}
                          </span>
                          <span className="block text-xs text-muted-foreground tabular-nums">
                            {assignedDepotCount} depot(s) mapped
                          </span>
                        </div>
                      </div>
                      <Button
                        type="button"
                        variant="neutral"
                        size="icon-sm"
                        onClick={() => handleRemoveRegion(reg.name)}
                        aria-label={`Remove region ${reg.name}`}
                      >
                        <Trash2 />
                      </Button>
                    </div>
                  );
                })}
              </div>
            )}

            {errors.regionsList && <FieldError>{errors.regionsList}</FieldError>}
          </div>
        </DetailSection>
      )}

      {/* Step 3: Depots */}
      {currentStep === 3 && (
        <DetailSection
          title="Operational Bus Depots"
          description="Register the initial bus depot and map it to its parent region (maximum 1 during onboarding)."
          icon={<Warehouse />}
          actions={
            <Badge variant="secondary" className="tabular-nums">
              {depots.length} / 1
            </Badge>
          }
        >
          <div className="flex flex-col gap-4">
            <div className="flex items-end gap-2.5 rounded-lg border border-border bg-muted/40 p-3">
              <Field
                className="w-2/5 min-w-0"
                data-invalid={Boolean(errors.newDepotRegion) || undefined}
              >
                <FieldLabel htmlFor="depot-region-select">
                  Parent Region *
                </FieldLabel>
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
                {errors.newDepotRegion && (
                  <FieldError>{errors.newDepotRegion}</FieldError>
                )}
              </Field>

              <Field
                className="min-w-0 flex-1"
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
                {errors.newDepotName && (
                  <FieldError>{errors.newDepotName}</FieldError>
                )}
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
            </div>

            {depots.length === 0 ? (
              <EmptyState
                icon={<Warehouse className="size-4 text-muted-foreground" />}
                title="No bus depots configured yet"
                description="Register at least one depot to proceed with provisioning."
                className="py-6"
              />
            ) : (
              <div className="flex flex-col gap-2">
                {depots.map((dep) => (
                  <div
                    key={dep.name}
                    className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-subtle-foreground">
                        <Warehouse className="size-4" />
                      </div>
                      <div className="flex min-w-0 flex-col gap-1">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {dep.name}
                        </span>
                        <Badge variant="secondary" className="w-fit">
                          Region: {dep.regionName}
                        </Badge>
                      </div>
                    </div>
                    <Button
                      type="button"
                      variant="neutral"
                      size="icon-sm"
                      onClick={() => handleRemoveDepot(dep.name)}
                      aria-label={`Remove depot ${dep.name}`}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            {errors.depotsList && <FieldError>{errors.depotsList}</FieldError>}
          </div>
        </DetailSection>
      )}

      {/* Step 4: Admin Credentials & Review */}
      {currentStep === 4 && (
        <>
          <DetailSection
            title="Master Administrator Credentials"
            description="Configure initial Organization Admin login credentials."
            icon={<KeyRound />}
          >
            <div className="grid grid-cols-2 gap-4">
              <Field data-invalid={Boolean(errors.adminEmail) || undefined}>
                <FieldLabel htmlFor="admin-email-input">
                  Administrator Email *
                </FieldLabel>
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
                    const emailRegex =
                      /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
                    if (trimmed && emailRegex.test(trimmed)) {
                      try {
                        const { data: existingUser } = await supabase
                          .from("users")
                          .select("id, organization_id, deleted")
                          .eq("email", trimmed)
                          .maybeSingle();

                        if (
                          existingUser &&
                          existingUser.organization_id &&
                          !existingUser.deleted
                        ) {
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
                {errors.adminEmail && (
                  <FieldError>{errors.adminEmail}</FieldError>
                )}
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
                    placeholder="Enter strong password"
                    autoComplete="new-password"
                    className="pr-9"
                    aria-invalid={Boolean(errors.adminPassword)}
                  />
                  <Button
                    type="button"
                    variant="neutral"
                    size="icon-xs"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Hide password" : "Show password"
                    }
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </Button>
                </div>
                {errors.adminPassword && (
                  <FieldError>{errors.adminPassword}</FieldError>
                )}
              </Field>
            </div>
          </DetailSection>

          <DetailSection
            title="Provisioning Summary"
            description="Review organization hierarchy before provisioning."
            icon={<Building2 />}
          >
            <div className="grid grid-cols-3 gap-4 text-xs">
              <div className="flex flex-col gap-1 rounded-lg border border-border bg-surface-sunken p-3">
                <span className="text-muted-foreground">Agency</span>
                <span className="font-semibold text-foreground">
                  {name || "—"}
                </span>
                <span className="font-mono text-muted-foreground tabular-nums">
                  {phone || "—"}
                </span>
              </div>

              <div className="flex flex-col gap-1 rounded-lg border border-border bg-surface-sunken p-3">
                <span className="text-muted-foreground">Regions</span>
                <span className="font-semibold text-foreground">
                  {regions.map((r) => r.name).join(", ") || "—"}
                </span>
              </div>

              <div className="flex flex-col gap-1 rounded-lg border border-border bg-surface-sunken p-3">
                <span className="text-muted-foreground">Depots</span>
                <span className="font-semibold text-foreground">
                  {depots.map((d) => `${d.name} (${d.regionName})`).join(", ") ||
                    "—"}
                </span>
              </div>
            </div>
          </DetailSection>
        </>
      )}
    </DetailWorkspacePanel>
  );
}
