import React, { useState, useMemo } from "react";
import { cn } from "cn";
import {
  useOrganizations,
  deleteOrganizationCascade,
  checkOrganizationNameDuplicate,
  checkOrganizationEmailDuplicate,
  checkOrganizationPhoneDuplicate,
} from "@/features/organizations";
import { formatDate } from "@/shared/utils/dateUtils";
import { notify } from "@/core/notifications/notificationService";
import { STUOnboardingWizardDialog } from "@/components/organizations/STUOnboardingWizardDialog";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState, ErrorState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import {
  Building2,
  Phone,
  Mail,
  Calendar,
  RefreshCw,
  Sparkles,
  Pencil,
  Trash2,
  Save,
  Volume2,
  Cpu,
  Layers,
  Sliders,
  CheckCircle2,
  Airplay,
} from "lucide-react";
import type { IOrganization } from "@/shared/types/organization";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import {
  fetchOrganizationFeatures,
  upsertOrganizationFeature,
} from "@/core/access/accessService";
import { refreshCurrentAccessProfile } from "@/core/auth/authService";

export function OrganizationsPage() {
  const { can } = useAccess();
  const canManage = can(PERMISSIONS.ORGANIZATIONS_MANAGE);

  const {
    organizations,
    isLoading,
    isError,
    refetch,
    useUpdate,
  } = useOrganizations();

  const { mutateAsync: updateOrganization, isPending: isUpdating } = useUpdate();

  // Search state
  const [searchTerm, setSearchTerm] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Dialog states
  const [isOnboardOpen, setIsOnboardOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<IOrganization | null>(null);
  const [deletingOrg, setDeletingOrg] = useState<IOrganization | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Status Toggle confirmation state
  const [statusConfirmOrg, setStatusConfirmOrg] = useState<IOrganization | null>(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  // Edit Form states
  const [editName, setEditName] = useState("");
  const [editNameError, setEditNameError] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editEmailError, setEditEmailError] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPhoneError, setEditPhoneError] = useState("");
  const [editModuleError, setEditModuleError] = useState("");
  const [editRouteError, setEditRouteError] = useState("");
  const [isValidatingDuplicates, setIsValidatingDuplicates] = useState(false);
  const [editActive, setEditActive] = useState(true);
  const [editPIS, setEditPIS] = useState(true);
  const [editPAS, setEditPAS] = useState(true);
  const [editITMS, setEditITMS] = useState(false);
  const [editV1, setEditV1] = useState(false);
  const [editV2, setEditV2] = useState(true);
  const [editWifiTransfer, setEditWifiTransfer] = useState(true);
  const [editTtsStudio, setEditTtsStudio] = useState(false);
  const [editStopSimulator, setEditStopSimulator] = useState(false);
  const [editPremadeAudios, setEditPremadeAudios] = useState(false);
  const [editFontConfig, setEditFontConfig] = useState(false);

  const filteredOrgs = useMemo(() => {
    const search = searchTerm.toLowerCase().trim();
    if (!search) return organizations;
    return organizations.filter(
      (org) =>
        org.name.toLowerCase().includes(search) ||
        (org.email && org.email.toLowerCase().includes(search)) ||
        (org.phone && org.phone.toLowerCase().includes(search))
    );
  }, [organizations, searchTerm]);

  // Handle Refresh
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await refetch();
      notify.info("Organization list refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  // Real-time onBlur duplicate checks for Edit Organization
  const handleBlurName = async () => {
    if (!editingOrg) return;
    const trimmed = editName.trim();
    if (!trimmed || trimmed.length < 2) return;
    if (trimmed.toLowerCase() === (editingOrg.name || "").toLowerCase()) return;
    try {
      const isDup = await checkOrganizationNameDuplicate(trimmed, editingOrg.id);
      if (isDup) {
        setEditNameError(`An organization with the name "${trimmed}" already exists.`);
      }
    } catch (err) {
      console.warn("Name duplicate check error:", err);
    }
  };

  const handleBlurEmail = async () => {
    if (!editingOrg) return;
    const trimmed = editEmail.trim();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!trimmed || !emailRegex.test(trimmed)) return;
    if (trimmed.toLowerCase() === (editingOrg.email || "").toLowerCase()) return;
    try {
      const isDup = await checkOrganizationEmailDuplicate(trimmed, editingOrg.id);
      if (isDup) {
        setEditEmailError(`An organization with the email "${trimmed}" already exists.`);
      }
    } catch (err) {
      console.warn("Email duplicate check error:", err);
    }
  };

  const handleBlurPhone = async () => {
    if (!editingOrg) return;
    const trimmed = editPhone.trim();
    if (!trimmed) {
      setEditPhoneError("Mobile number is required.");
      return;
    }
    if (trimmed.length !== 10 || !/^\d{10}$/.test(trimmed)) {
      setEditPhoneError("Mobile number must be exactly 10 digits.");
      return;
    }
    if (trimmed === (editingOrg.phone || "")) return;
    try {
      const isDup = await checkOrganizationPhoneDuplicate(trimmed, editingOrg.id);
      if (isDup) {
        setEditPhoneError(`An organization with the mobile number "${trimmed}" already exists.`);
      }
    } catch (err) {
      console.warn("Phone duplicate check error:", err);
    }
  };

  // Open Edit Dialog
  const handleOpenEdit = async (org: IOrganization) => {
    setEditingOrg(org);
    setEditNameError("");
    setEditEmailError("");
    setEditPhoneError("");
    setEditModuleError("");
    setEditRouteError("");
    setEditName(org.name || "");
    setEditEmail(org.email || "");
    setEditPhone(org.phone || "");
    setEditActive(Boolean(org.active));
    setEditPIS(Boolean(org.PIS));
    setEditPAS(Boolean(org.PAS));
    setEditITMS(Boolean(org.ITMS));
    setEditV1(Boolean(org.v1_routes));
    setEditV2(Boolean(org.v2_routes ?? true));
    setEditWifiTransfer(Boolean(org.PIS));
    setEditTtsStudio(Boolean(org.PAS));
    setEditStopSimulator(Boolean(org.PAS));
    setEditPremadeAudios(Boolean(org.PAS));
    setEditFontConfig(false);

    try {
      const res = await fetchOrganizationFeatures(org.id);
      if (res.migrated && res.features.length > 0) {
        const fMap = new Map(res.features.map((f) => [f.feature_key, f.enabled]));
        setEditWifiTransfer(fMap.get("wifi_transfer") ?? Boolean(org.PIS));
        setEditTtsStudio(fMap.get("tts_studio") ?? Boolean(org.PAS));
        setEditStopSimulator(fMap.get("stop_simulator") ?? Boolean(org.PAS));
        setEditPremadeAudios(fMap.get("premade_audios") ?? Boolean(org.PAS));
        setEditFontConfig(fMap.get("font_configuration") ?? false);
      }
    } catch {
      // Fallback already populated from org modules
    }
  };

  // Submit Update
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOrg) return;

    let hasError = false;
    const trimmedName = editName.trim();
    if (!trimmedName) {
      setEditNameError("Organization name is required.");
      hasError = true;
    } else if (trimmedName.length < 2) {
      setEditNameError("Organization name must be at least 2 characters.");
      hasError = true;
    }

    const trimmedEmail = editEmail.trim();
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if (!trimmedEmail) {
      setEditEmailError("Corporate email address is required.");
      hasError = true;
    } else if (!emailRegex.test(trimmedEmail)) {
      setEditEmailError("Please enter a valid corporate email address.");
      hasError = true;
    }

    const trimmedPhone = editPhone.trim();
    if (!trimmedPhone) {
      setEditPhoneError("Mobile number is required.");
      hasError = true;
    } else if (trimmedPhone.length !== 10 || !/^\d{10}$/.test(trimmedPhone)) {
      setEditPhoneError("Mobile number must be exactly 10 digits.");
      hasError = true;
    }

    // Validate modules
    if (!editPIS && !editPAS && !editITMS) {
      setEditModuleError("At least one transit module (PIS, PAS, or ITMS) must be enabled.");
      hasError = true;
    }

    // Validate PIS routes
    if (editPIS && !editV1 && !editV2) {
      setEditRouteError("At least one route format engine (V1 or V2) must be selected when PIS is enabled.");
      hasError = true;
    }

    if (hasError) return;

    // Check database duplicates before saving
    try {
      setIsValidatingDuplicates(true);
      const [isNameDup, isEmailDup, isPhoneDup] = await Promise.all([
        trimmedName.toLowerCase() !== (editingOrg.name || "").toLowerCase()
          ? checkOrganizationNameDuplicate(trimmedName, editingOrg.id)
          : false,
        trimmedEmail.toLowerCase() !== (editingOrg.email || "").toLowerCase()
          ? checkOrganizationEmailDuplicate(trimmedEmail, editingOrg.id)
          : false,
        trimmedPhone !== (editingOrg.phone || "")
          ? checkOrganizationPhoneDuplicate(trimmedPhone, editingOrg.id)
          : false,
      ]);

      if (isNameDup) {
        setEditNameError(`An organization with the name "${trimmedName}" already exists.`);
        hasError = true;
      }
      if (isEmailDup) {
        setEditEmailError(`An organization with the email "${trimmedEmail}" already exists.`);
        hasError = true;
      }
      if (isPhoneDup) {
        setEditPhoneError(`An organization with the contact number "${trimmedPhone}" already exists.`);
        hasError = true;
      }
    } catch (err: any) {
      console.warn("Duplicate pre-check warning:", err);
    } finally {
      setIsValidatingDuplicates(false);
    }

    if (hasError) return;

    try {
      await updateOrganization({
        id: editingOrg.id,
        payload: {
          id: editingOrg.id,
          name: trimmedName,
          email: trimmedEmail,
          phone: trimmedPhone,
          customer_type: editingOrg.customer_type ?? "stu",
          active: editActive,
          PIS: editPIS,
          PAS: editPAS,
          ITMS: editITMS,
          v1_routes: editPIS ? editV1 : false,
          v2_routes: editPIS ? editV2 : false,
        },
      });

      await Promise.allSettled([
        upsertOrganizationFeature({
          organizationId: editingOrg.id,
          featureKey: "wifi_transfer",
          enabled: editPIS ? editWifiTransfer : false,
        }),
        upsertOrganizationFeature({
          organizationId: editingOrg.id,
          featureKey: "tts_studio",
          enabled: editPAS ? editTtsStudio : false,
        }),
        upsertOrganizationFeature({
          organizationId: editingOrg.id,
          featureKey: "stop_simulator",
          enabled: editPAS ? editStopSimulator : false,
        }),
        upsertOrganizationFeature({
          organizationId: editingOrg.id,
          featureKey: "premade_audios",
          enabled: editPAS ? editPremadeAudios : false,
        }),
        upsertOrganizationFeature({
          organizationId: editingOrg.id,
          featureKey: "font_configuration",
          enabled: editFontConfig,
        }),
      ]);

      await refreshCurrentAccessProfile();
      notify.success("Organization updated successfully", `Saved changes for "${trimmedName}"`);
      setEditingOrg(null);
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Failed to update organization");
    }
  };

  // Confirm Status Toggle (Activate / Suspend)
  const handleToggleStatusConfirm = async () => {
    if (!statusConfirmOrg) return;
    try {
      setIsTogglingStatus(true);
      const targetState = !statusConfirmOrg.active;
      await updateOrganization({
        id: statusConfirmOrg.id,
        payload: {
          id: statusConfirmOrg.id,
          name: statusConfirmOrg.name,
          email: statusConfirmOrg.email ?? null,
          phone: statusConfirmOrg.phone ?? null,
          customer_type: statusConfirmOrg.customer_type ?? "stu",
          active: targetState,
          PIS: statusConfirmOrg.PIS ?? true,
          PAS: statusConfirmOrg.PAS ?? true,
          ITMS: statusConfirmOrg.ITMS ?? false,
          v1_routes: statusConfirmOrg.v1_routes ?? false,
          v2_routes: statusConfirmOrg.v2_routes ?? true,
        },
      });

      notify.success(
        `Organization ${targetState ? "Activated" : "Suspended"}`,
        `"${statusConfirmOrg.name}" is now ${targetState ? "active and operational" : "suspended"}.`
      );
      setStatusConfirmOrg(null);
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Failed to change organization status");
    } finally {
      setIsTogglingStatus(false);
    }
  };

  // Confirm Delete
  const handleDeleteConfirm = async () => {
    if (!deletingOrg) return;

    try {
      setIsDeleting(true);
      await deleteOrganizationCascade(deletingOrg.id);
      notify.success("Organization deleted successfully", `Removed "${deletingOrg.name}" and clean up child records.`);
      setDeletingOrg(null);
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Failed to delete organization");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Organizations"
        count={organizations.length}
        description="Manage transit agencies, state transport corporations, and customer fleets."
        actions={
          <>
            {canManage && (
              <Button size="sm" onClick={() => setIsOnboardOpen(true)}>
                <Sparkles data-icon="inline-start" />
                Create Organization
              </Button>
            )}
            <Button
              variant="soft"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing}
            >
              <RefreshCw
                data-icon="inline-start"
                className={cn(isRefreshing && "animate-spin")}
              />
              Refresh
            </Button>
          </>
        }
      />

      {/* Search Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          containerClassName="max-w-md"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search by name, email, or phone..."
        />
      </div>

      {/* Loading Skeletons */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Card key={i}>
              <CardHeader className="flex-row items-center gap-3">
                <Skeleton className="size-9 rounded-xl" />
                <div className="flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </CardHeader>
              <CardContent className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </CardContent>
              <CardFooter className="justify-end gap-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-7 w-16" />
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : isError ? (
        <ErrorState
          message="Failed to load organizations. Please check your connection."
          onRetry={handleRefresh}
          retryLabel="Try Again"
        />
      ) : filteredOrgs.length === 0 ? (
        <EmptyState
          icon={<Building2 className="size-5 text-muted-foreground" />}
          title="No organizations found"
          description={
            searchTerm
              ? `No organizations match "${searchTerm}".`
              : "No organizations have been registered yet. Click 'Create Organization' to create one."
          }
          action={
            searchTerm ? (
              <Button variant="outline" size="sm" onClick={() => setSearchTerm("")}>
                Clear Search
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredOrgs.map((org) => {
            const isNavitronix = org.name.toLowerCase() === "navitronix";
            const initials = org.name.slice(0, 2).toUpperCase();
            const isRegular = org.customer_type === "regular";

            return (
              <Card
                key={org.id}
                variant="interactive"
                className="flex flex-col justify-between"
              >
                <div className="flex flex-col gap-3">
                  <CardHeader className="pb-0">
                    <div className="flex w-full min-w-0 items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar className="size-9 shrink-0 rounded-xl after:rounded-xl">
                          {org.logo && (
                            <AvatarImage
                              src={org.logo}
                              alt={org.name}
                              className="rounded-xl bg-background object-contain p-0.5"
                            />
                          )}
                          <AvatarFallback
                            className={cn(
                              "rounded-xl border text-xs font-semibold",
                              isNavitronix
                                ? "border-warning/30 bg-warning-subtle text-warning"
                                : isRegular
                                  ? "border-border bg-secondary text-secondary-foreground"
                                  : "border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground"
                            )}
                          >
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <CardTitle
                            className="line-clamp-2 text-sm leading-snug break-words [overflow-wrap:anywhere]"
                            title={org.name}
                          >
                            {org.name}
                          </CardTitle>
                        </div>
                      </div>

                      <div
                        className="mt-0.5 flex shrink-0 items-center gap-1.5"
                        title={
                          canManage
                            ? `Click to ${org.active ? "suspend" : "activate"} ${org.name}`
                            : `${org.name} status`
                        }
                      >
                        <span
                          className={cn(
                            "text-xs font-medium select-none",
                            org.active ? "text-success" : "text-muted-foreground"
                          )}
                        >
                          {org.active ? "Active" : "Suspended"}
                        </span>
                        <Switch
                          size="sm"
                          checked={Boolean(org.active)}
                          disabled={!canManage}
                          onCheckedChange={() => canManage && setStatusConfirmOrg(org)}
                          aria-label={`Toggle status for ${org.name}`}
                          className="data-checked:bg-success"
                        />
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <div className="space-y-1.5 text-xs text-muted-foreground">
                      {org.email && (
                        <div className="flex items-center gap-2 truncate" title={org.email}>
                          <Mail className="size-3.5 shrink-0" />
                          <span className="truncate">{org.email}</span>
                        </div>
                      )}
                      {org.phone && (
                        <div className="flex items-center gap-2 truncate" title={org.phone}>
                          <Phone className="size-3.5 shrink-0" />
                          <span className="truncate tabular-nums">{org.phone}</span>
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <Calendar className="size-3.5 shrink-0" />
                        <span>Created {formatDate(org.created_at)}</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 border-t border-border/60 pt-2.5">
                      {org.PIS && (
                        <Badge variant="brand">
                          <Airplay data-icon="inline-start" />
                          {org.v2_routes && org.v1_routes && "PIS - V1 & V2"}
                          {org.v2_routes && !org.v1_routes && "PIS - V2"}
                          {!org.v2_routes && org.v1_routes && "PIS - V1"}
                        </Badge>
                      )}
                      {org.PAS && (
                        <Badge variant="info">
                          <Volume2 data-icon="inline-start" />
                          PAS
                        </Badge>
                      )}
                      {org.ITMS && (
                        <Badge variant="outline">
                          <Cpu data-icon="inline-start" />
                          ITMS
                        </Badge>
                      )}
                      {!org.PIS && !org.PAS && !org.ITMS && !org.v1_routes && !org.v2_routes && (
                        <span className="text-xs text-muted-foreground italic">
                          None configured
                        </span>
                      )}
                    </div>
                  </CardContent>
                </div>

                {canManage && (
                  <CardFooter className="justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenEdit(org)}
                    >
                      <Pencil data-icon="inline-start" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDeletingOrg(org)}
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      <Trash2 data-icon="inline-start" />
                      Delete
                    </Button>
                  </CardFooter>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* STU Onboarding Wizard Modal */}
      <STUOnboardingWizardDialog
        open={isOnboardOpen}
        onOpenChange={setIsOnboardOpen}
        onSuccess={() => refetch()}
      />

      {/* Edit Organization Dialog */}
      <Dialog
        open={!!editingOrg}
        onOpenChange={(open, details) => {
          if (
            !open &&
            (details?.reason === "outside-press" ||
              (details as { reason?: string })?.reason === "outsidePress")
          ) {
            return;
          }
          if (!open) setEditingOrg(null);
        }}
        disablePointerDismissal={true}
      >
        <DialogContent className="sm:max-w-4xl">
          <DialogHeader>
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Pencil className="size-4" />
              </div>
              <div>
                <DialogTitle>Edit Organization</DialogTitle>
                <DialogDescription>
                  Update corporate parameters, modules, and operating state.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {editingOrg && (
            <form onSubmit={handleSaveEdit} className="space-y-5">
              <FieldGroup className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <Field data-invalid={!!editNameError || undefined}>
                  <FieldLabel htmlFor="edit-org-name">Organization Name *</FieldLabel>
                  <Input
                    id="edit-org-name"
                    value={editName}
                    onChange={(e) => {
                      setEditName(e.target.value);
                      if (editNameError) setEditNameError("");
                    }}
                    onBlur={handleBlurName}
                    placeholder="e.g. KSRTC"
                    aria-invalid={!!editNameError}
                    autoFocus
                  />
                  {editNameError && <FieldError>{editNameError}</FieldError>}
                </Field>

                <Field data-invalid={!!editEmailError || undefined}>
                  <FieldLabel htmlFor="edit-org-email">Corporate Email *</FieldLabel>
                  <Input
                    id="edit-org-email"
                    type="email"
                    value={editEmail}
                    onChange={(e) => {
                      setEditEmail(e.target.value);
                      if (editEmailError) setEditEmailError("");
                    }}
                    onBlur={handleBlurEmail}
                    placeholder="contact@agency.gov.in"
                    aria-invalid={!!editEmailError}
                  />
                  {editEmailError && <FieldError>{editEmailError}</FieldError>}
                </Field>

                <Field data-invalid={!!editPhoneError || undefined}>
                  <FieldLabel htmlFor="edit-org-phone">Mobile Number *</FieldLabel>
                  <Input
                    id="edit-org-phone"
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={editPhone}
                    onChange={(e) => {
                      const digitsOnly = e.target.value.replace(/\D/g, "").slice(0, 10);
                      setEditPhone(digitsOnly);
                      if (editPhoneError) setEditPhoneError("");
                    }}
                    onBlur={handleBlurPhone}
                    placeholder="e.g. 9876543210"
                    aria-invalid={!!editPhoneError}
                  />
                  {editPhoneError && <FieldError>{editPhoneError}</FieldError>}
                </Field>
              </FieldGroup>

              {/* Checkbox Cards Grid of Columns */}
              <div className="space-y-4">
                <span className="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                  Transit Modules &amp; Operational Settings
                </span>

                {/* Primary Modules Grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label
                    className={cn(
                      "flex cursor-pointer flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                      editPIS
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                        : "border-border bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Airplay className="size-4 shrink-0 text-info" />
                        <span>PIS Displays</span>
                      </div>
                      <Checkbox
                        checked={editPIS}
                        onCheckedChange={(checked) => {
                          const next = Boolean(checked);
                          setEditPIS(next);
                          if (next && !editV1 && !editV2) {
                            setEditV2(true);
                          }
                          setEditRouteError("");
                          if (next || editPAS || editITMS) {
                            setEditModuleError("");
                          }
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Destination LED signs &amp; in-bus screen displays
                    </p>
                  </label>

                  <label
                    className={cn(
                      "flex cursor-pointer flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                      editPAS
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                        : "border-border bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Volume2 className="size-4 shrink-0 text-primary" />
                        <span>PAS Audio</span>
                      </div>
                      <Checkbox
                        checked={editPAS}
                        onCheckedChange={(checked) => {
                          const next = Boolean(checked);
                          setEditPAS(next);
                          if (next || editPIS || editITMS) {
                            setEditModuleError("");
                          }
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Synthesized announcements &amp; stop chimes
                    </p>
                  </label>

                  <label
                    className={cn(
                      "flex cursor-pointer flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                      editITMS
                        ? "border-primary bg-primary/5 ring-1 ring-primary/20"
                        : "border-border bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Cpu className="size-4 shrink-0 text-info" />
                        <span>ITMS Telematics</span>
                      </div>
                      <Checkbox
                        checked={editITMS}
                        onCheckedChange={(checked) => {
                          const next = Boolean(checked);
                          setEditITMS(next);
                          if (next || editPIS || editPAS) {
                            setEditModuleError("");
                          }
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Live GPS telemetry &amp; fleet schedule tracking
                    </p>
                  </label>
                </div>

                {editModuleError && <FieldError>{editModuleError}</FieldError>}

                {/* PIS Features: V1 & V2 Route Access */}
                {editPIS && (
                  <div className="space-y-2.5 border-t border-border pt-3">
                    <span className="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                      PIS Route Formats &amp; Display Engines *
                    </span>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label
                        className={cn(
                          "flex cursor-pointer flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                          editV2
                            ? "border-success/60 bg-success/5 ring-1 ring-success/20"
                            : editRouteError
                              ? "border-destructive/60 bg-destructive/5"
                              : "border-border bg-card hover:bg-muted/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <Sliders className="size-4 shrink-0 text-success" />
                            <span>V2 Route Engine (Modern)</span>
                          </div>
                          <Checkbox
                            checked={editV2}
                            onCheckedChange={(checked) => {
                              const nextV2 = Boolean(checked);
                              setEditV2(nextV2);
                              if (nextV2 || editV1) {
                                setEditRouteError("");
                              } else {
                                setEditRouteError(
                                  "At least one route format engine (V1 or V2) must be selected when PIS is enabled."
                                );
                              }
                            }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Multi-slide layouts &amp; Unicode Kannada fonts
                        </p>
                      </label>

                      <label
                        className={cn(
                          "flex cursor-pointer flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                          editV1
                            ? "border-warning/60 bg-warning/5 ring-1 ring-warning/20"
                            : editRouteError
                              ? "border-destructive/60 bg-destructive/5"
                              : "border-border bg-card hover:bg-muted/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <Layers className="size-4 shrink-0 text-warning" />
                            <span>V1 Route Legacy</span>
                          </div>
                          <Checkbox
                            checked={editV1}
                            onCheckedChange={(checked) => {
                              const nextV1 = Boolean(checked);
                              setEditV1(nextV1);
                              if (nextV1 || editV2) {
                                setEditRouteError("");
                              } else {
                                setEditRouteError(
                                  "At least one route format engine (V1 or V2) must be selected when PIS is enabled."
                                );
                              }
                            }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          Legacy single-line LED microcontrollers
                        </p>
                      </label>
                    </div>

                    {editRouteError && <FieldError>{editRouteError}</FieldError>}
                  </div>
                )}

                {/* Feature Toggles (Add-ons) */}
                <div className="space-y-2.5 border-t border-border pt-3">
                  <span className="block text-xs font-semibold tracking-wider text-muted-foreground uppercase">
                    Feature Toggles
                  </span>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                      <div className="pr-2">
                        <div className="text-xs font-semibold text-foreground">
                          Wi-Fi Board Transfer
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Requires PIS Displays
                        </div>
                      </div>
                      <Switch
                        size="sm"
                        checked={editPIS && editWifiTransfer}
                        disabled={!editPIS}
                        onCheckedChange={setEditWifiTransfer}
                        aria-label="Wi-Fi Board Transfer"
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                      <div className="pr-2">
                        <div className="text-xs font-semibold text-foreground">
                          Edge-TTS Studio
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Requires PAS Audio
                        </div>
                      </div>
                      <Switch
                        size="sm"
                        checked={editPAS && editTtsStudio}
                        disabled={!editPAS}
                        onCheckedChange={setEditTtsStudio}
                        aria-label="Edge-TTS Studio"
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                      <div className="pr-2">
                        <div className="text-xs font-semibold text-foreground">
                          Stop Simulator
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Requires PAS Audio
                        </div>
                      </div>
                      <Switch
                        size="sm"
                        checked={editPAS && editStopSimulator}
                        disabled={!editPAS}
                        onCheckedChange={setEditStopSimulator}
                        aria-label="Stop Simulator"
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                      <div className="pr-2">
                        <div className="text-xs font-semibold text-foreground">
                          Premade Audios
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Requires PAS Audio
                        </div>
                      </div>
                      <Switch
                        size="sm"
                        checked={editPAS && editPremadeAudios}
                        disabled={!editPAS}
                        onCheckedChange={setEditPremadeAudios}
                        aria-label="Premade Audios"
                      />
                    </div>

                    <div className="flex items-center justify-between rounded-lg border border-border bg-card px-3 py-2.5">
                      <div className="pr-2">
                        <div className="text-xs font-semibold text-foreground">
                          Font Configuration
                        </div>
                        <div className="text-xs text-muted-foreground">
                          Custom bitmap glyphs
                        </div>
                      </div>
                      <Switch
                        size="sm"
                        checked={editFontConfig}
                        onCheckedChange={setEditFontConfig}
                        aria-label="Font Configuration"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingOrg(null)}
                  disabled={isUpdating || isValidatingDuplicates}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isUpdating || isValidatingDuplicates}>
                  {isUpdating || isValidatingDuplicates ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      {isValidatingDuplicates ? "Validating..." : "Saving..."}
                    </>
                  ) : (
                    <>
                      <Save data-icon="inline-start" />
                      Save Changes
                    </>
                  )}
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmAlertDialog
        open={!!statusConfirmOrg}
        onOpenChange={(open) => {
          if (!open) setStatusConfirmOrg(null);
        }}
        tone={statusConfirmOrg?.active ? "warning" : "default"}
        icon={
          statusConfirmOrg?.active ? undefined : <CheckCircle2 className="size-5" />
        }
        title={statusConfirmOrg?.active ? "Suspend Organization" : "Activate Organization"}
        description={
          <>
            Are you sure you want to{" "}
            <strong className="text-foreground">
              {statusConfirmOrg?.active ? "suspend" : "activate"}
            </strong>{" "}
            {statusConfirmOrg?.name || "this organization"}?{" "}
            {statusConfirmOrg?.active
              ? "Suspending this organization will temporarily restrict depot access, fleet telemetry, and vehicle configurations."
              : "Activating this organization will re-enable all configured transit modules and operational access for assigned users."}
          </>
        }
        confirmLabel={statusConfirmOrg?.active ? "Deactivate" : "Activate"}
        loading={isTogglingStatus}
        onConfirm={handleToggleStatusConfirm}
      />

      <ConfirmAlertDialog
        open={!!deletingOrg}
        onOpenChange={(open) => {
          if (!open) setDeletingOrg(null);
        }}
        tone="destructive"
        title="Delete Organization"
        description={
          <>
            Are you sure you want to permanently delete{" "}
            <strong className="text-foreground">{deletingOrg?.name}</strong>? Child
            depots, regions, and staff associations under this organization will be
            detached or deleted.
          </>
        }
        confirmLabel="Delete Organization"
        loading={isDeleting}
        onConfirm={handleDeleteConfirm}
      />
    </PageContainer>
  );
}

export default OrganizationsPage;
