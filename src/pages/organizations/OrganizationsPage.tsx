import React, { useState, useMemo, useCallback, useEffect } from "react";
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
import { STUOnboardingPanel } from "@/components/organizations/STUOnboardingPanel";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import {
  MasterDetailLayout,
  MasterListPanel,
  MasterListItem,
  DetailWorkspacePanel,
  DetailFormFooter,
  DetailSection,
  DetailFieldGrid,
  DetailFieldRow,
  DetailMetricGrid,
  DetailModuleTile,
  CompactMetricStrip,
  useMasterDetailState,
} from "@/components/master-detail";
import {
  Building2,
  Phone,
  Mail,
  Calendar,
  RefreshCw,
  Sparkles,
  Pencil,
  Trash2,
  Volume2,
  Cpu,
  CheckCircle2,
  Airplay,
  ShieldCheck,
  Hash,
} from "lucide-react";
import type { IOrganization } from "@/shared/types/organization";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";

export function OrganizationsPage() {
  const { can } = useAccess();
  const canManage = can(PERMISSIONS.ORGANIZATIONS_MANAGE);

  const { organizations, isLoading, isError, refetch, useUpdate } =
    useOrganizations();

  const { mutateAsync: updateOrganization, isPending: isUpdating } = useUpdate();

  // Search state
  const [searchTerm, setSearchTerm] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Destructive & Status confirmation states
  const [deletingOrg, setDeletingOrg] = useState<IOrganization | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [statusConfirmOrg, setStatusConfirmOrg] =
    useState<IOrganization | null>(null);
  const [isTogglingStatus, setIsTogglingStatus] = useState(false);

  // Edit Form states
  const [editName, setEditName] = useState("");
  const [editNameError, setEditNameError] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editEmailError, setEditEmailError] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editPhoneError, setEditPhoneError] = useState("");
  const [isValidatingDuplicates, setIsValidatingDuplicates] = useState(false);
  const [editActive, setEditActive] = useState(true);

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

  const getId = useCallback((org: IOrganization) => org.id, []);
  const workspace = useMasterDetailState({
    items: filteredOrgs,
    getId,
  });

  const editingOrg = workspace.mode === "edit" ? workspace.selectedItem : null;
  const selectedOrg = workspace.selectedItem;
  const activeCount = useMemo(
    () => organizations.filter((o) => o.active).length,
    [organizations]
  );

  const editSyncKey = `${workspace.mode}:${selectedOrg?.id ?? ""}`;
  const [prevEditSyncKey, setPrevEditSyncKey] = useState(editSyncKey);
  if (editSyncKey !== prevEditSyncKey) {
    setPrevEditSyncKey(editSyncKey);
    if (workspace.mode === "edit" && selectedOrg) {
      setEditName(selectedOrg.name || "");
      setEditEmail(selectedOrg.email || "");
      setEditPhone(selectedOrg.phone || "");
      setEditActive(Boolean(selectedOrg.active));
      setEditNameError("");
      setEditEmailError("");
      setEditPhoneError("");
    }
  }

  // Track edit form dirty state
  useEffect(() => {
    if (workspace.mode !== "edit" || !selectedOrg) return;
    const dirty =
      editName !== (selectedOrg.name || "") ||
      editEmail !== (selectedOrg.email || "") ||
      editPhone !== (selectedOrg.phone || "") ||
      editActive !== Boolean(selectedOrg.active);
    workspace.setIsDirty(dirty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.mode, selectedOrg, editName, editEmail, editPhone, editActive]);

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

  // Open Edit Mode
  const handleOpenEdit = (org: IOrganization) => {
    workspace.startEdit(org.id);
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
          PIS: Boolean(editingOrg.PIS),
          PAS: Boolean(editingOrg.PAS),
          ITMS: Boolean(editingOrg.ITMS),
          v1_routes: Boolean(editingOrg.v1_routes),
          v2_routes: Boolean(editingOrg.v2_routes ?? true),
        },
      });

      notify.success("Organization updated successfully", `Saved changes for "${trimmedName}"`);
      workspace.completeSave(editingOrg.id);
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

  const renderOrgAvatar = (org: IOrganization, size: "sm" | "md" = "sm") => {
    const isNavitronix = org.name.toLowerCase() === "navitronix";
    const isRegular = org.customer_type === "regular";
    const initials = org.name.slice(0, 2).toUpperCase();

    return (
      <Avatar
        className={cn(
          size === "md"
            ? "size-10 rounded-xl after:rounded-xl"
            : "size-8 rounded-lg after:rounded-lg",
          "shrink-0"
        )}
      >
        {org.logo && (
          <AvatarImage
            src={org.logo}
            alt={org.name}
            className="rounded-lg bg-background object-contain p-0.5"
          />
        )}
        <AvatarFallback
          className={cn(
            size === "md" ? "rounded-xl text-sm" : "rounded-lg text-xs",
            "border font-semibold",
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
    );
  };

  const masterPanel = (
    <MasterListPanel
      title="Organizations"
      icon={<Building2 />}
      count={filteredOrgs.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search by name, email, or phone..."
      summary={
        <CompactMetricStrip
          items={[
            { label: "Total", value: organizations.length, tone: "brand" },
            { label: "Active", value: activeCount, tone: "success" },
            {
              label: "Suspended",
              value: organizations.length - activeCount,
              tone: "warning",
            },
          ]}
        />
      }
      headerActions={
        <>
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label="Refresh organizations"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && (
            <Button size="sm" onClick={workspace.startCreate}>
              <Sparkles data-icon="inline-start" />
              Create
            </Button>
          )}
        </>
      }
      isLoading={isLoading}
      isError={isError}
      errorDescription="Failed to load organizations. Please check your connection."
      onRetry={handleRefresh}
      isEmpty={filteredOrgs.length === 0}
      emptyIcon={<Building2 className="size-5 text-muted-foreground" />}
      emptyTitle="No organizations found"
      emptyDescription={
        searchTerm
          ? `No organizations match "${searchTerm}".`
          : "No organizations have been registered yet."
      }
      emptyAction={
        searchTerm ? (
          <Button variant="neutral" size="sm" onClick={() => setSearchTerm("")}>
            Clear Search
          </Button>
        ) : canManage ? (
          <Button size="sm" onClick={workspace.startCreate}>
            <Sparkles data-icon="inline-start" />
            Create Organization
          </Button>
        ) : undefined
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {filteredOrgs.map((org) => (
        <MasterListItem
          key={org.id}
          selected={workspace.mode !== "create" && workspace.selectedId === org.id}
          onSelect={() => workspace.selectItem(org.id)}
          inactive={!org.active}
          leading={renderOrgAvatar(org, "sm")}
          title={org.name}
          subtitle={org.email || org.phone || "No contact info"}
          trailing={
            <Badge variant={org.active ? "success" : "secondary"} className="text-[10px]">
              {org.active ? "Active" : "Suspended"}
            </Badge>
          }
          meta={
            <>
              {org.PIS && (
                <Badge variant="brand" className="text-[10px]">
                  PIS
                </Badge>
              )}
              {org.PAS && (
                <Badge variant="info" className="text-[10px]">
                  PAS
                </Badge>
              )}
              {org.ITMS && (
                <Badge variant="outline" className="text-[10px]">
                  ITMS
                </Badge>
              )}
            </>
          }
        />
      ))}
    </MasterListPanel>
  );

  const detailPanel =
    workspace.mode === "create" ? (
      <STUOnboardingPanel
        onCancel={workspace.cancelForm}
        onSuccess={() => {
          workspace.completeSave();
          refetch();
        }}
        onDirtyChange={workspace.setIsDirty}
      />
    ) : workspace.mode === "edit" && selectedOrg ? (
      <DetailWorkspacePanel
        mode="edit"
        icon={renderOrgAvatar(selectedOrg, "md")}
        title={`Edit ${selectedOrg.name}`}
        subtitle="Update corporate profile, contact details, and operational status."
        footer={
          <DetailFormFooter
            formId="edit-organization-form"
            onCancel={workspace.cancelForm}
            submitLabel="Save Changes"
            submittingLabel={isValidatingDuplicates ? "Validating..." : "Saving..."}
            isSubmitting={isUpdating || isValidatingDuplicates}
            isDirty={workspace.isDirty}
          />
        }
      >
        <form id="edit-organization-form" onSubmit={handleSaveEdit} className="flex flex-col gap-5">
          <DetailSection
            title="Organization Profile"
            description="Corporate name and verified contact details."
            icon={<Building2 />}
          >
            <FieldGroup>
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

              <div className="grid grid-cols-2 gap-4">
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
              </div>
            </FieldGroup>
          </DetailSection>

          <DetailSection
            title="Operational Status"
            description="Control access for users belonging to this organization."
            icon={<ShieldCheck />}
            tone="success"
          >
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="flex flex-col gap-0.5">
                <span className="text-sm font-semibold text-foreground">
                  Organization Active
                </span>
                <span className="text-xs text-muted-foreground">
                  Suspending restricts depot access, telemetry, and vehicle configurations.
                </span>
              </div>
              <Switch
                checked={editActive}
                onCheckedChange={setEditActive}
                aria-label="Toggle organization active status"
              />
            </div>
          </DetailSection>
        </form>
      </DetailWorkspacePanel>
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!selectedOrg}
        emptyIcon={<Building2 className="size-5 text-muted-foreground" />}
        emptyTitle="Select an organization"
        emptyDescription="Choose an organization from the list on the left to inspect its profile, contact details, and licensed modules."
        emptyAction={
          canManage ? (
            <Button size="sm" onClick={workspace.startCreate}>
              <Sparkles data-icon="inline-start" />
              Create Organization
            </Button>
          ) : undefined
        }
        icon={selectedOrg ? renderOrgAvatar(selectedOrg, "md") : undefined}
        title={selectedOrg?.name}
        subtitle={selectedOrg ? `Created ${formatDate(selectedOrg.created_at)}` : undefined}
        badges={
          selectedOrg && (
            <Badge variant={selectedOrg.active ? "success" : "secondary"}>
              {selectedOrg.active ? "Active" : "Suspended"}
            </Badge>
          )
        }
        actions={
          selectedOrg &&
          canManage && (
            <>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1">
                <span
                  className={cn(
                    "text-xs font-medium select-none",
                    selectedOrg.active ? "text-success" : "text-muted-foreground"
                  )}
                >
                  {selectedOrg.active ? "Active" : "Suspended"}
                </span>
                <Switch
                  size="sm"
                  tone="success"
                  checked={Boolean(selectedOrg.active)}
                  onCheckedChange={() => setStatusConfirmOrg(selectedOrg)}
                  aria-label={`Toggle status for ${selectedOrg.name}`}
                />
              </div>
              <Button
                variant="neutral"
                size="sm"
                onClick={() => handleOpenEdit(selectedOrg)}
              >
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeletingOrg(selectedOrg)}
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </>
          )
        }
      >
        {selectedOrg && (
          <>
            <DetailMetricGrid
              items={[
                {
                  label: "Operational Status",
                  value: selectedOrg.active ? "Active" : "Suspended",
                  caption: selectedOrg.active
                    ? "Operational access enabled"
                    : "Access temporarily restricted",
                  icon: <ShieldCheck />,
                  tone: selectedOrg.active ? "success" : "warning",
                },
                {
                  label: "Customer Tier",
                  value: (selectedOrg.customer_type || "STU").toUpperCase(),
                  caption: "Tenant classification",
                  icon: <Building2 />,
                  tone: "brand",
                },
                {
                  label: "Licensed Modules",
                  value: `${[selectedOrg.PIS, selectedOrg.PAS, selectedOrg.ITMS].filter(Boolean).length} / 3`,
                  caption: "Active platform suites",
                  icon: <Cpu />,
                  tone: "info",
                },
                {
                  label: "Member Since",
                  value: formatDate(selectedOrg.created_at),
                  caption: "Registration date",
                  icon: <Calendar />,
                  tone: "neutral",
                },
              ]}
            />

            <DetailSection
              title="Contact & Identity"
              description="Registered corporate identity and communication details."
              icon={<Building2 />}
              tone="brand"
            >
              <DetailFieldGrid columns={2}>
                <DetailFieldRow
                  label="Organization Name"
                  value={selectedOrg.name}
                  icon={<Building2 />}
                  tone="brand"
                />
                <DetailFieldRow
                  label="Customer Tier"
                  icon={<ShieldCheck />}
                  value={
                    <Badge variant="brand" className="uppercase">
                      {selectedOrg.customer_type || "STU"}
                    </Badge>
                  }
                />
                <DetailFieldRow
                  label="Corporate Email"
                  value={selectedOrg.email || "Not provided"}
                  icon={<Mail />}
                  tone="info"
                />
                <DetailFieldRow
                  label="Mobile Number"
                  value={selectedOrg.phone || "Not provided"}
                  icon={<Phone />}
                  tone="info"
                  mono
                />
                <DetailFieldRow
                  label="Created On"
                  value={formatDate(selectedOrg.created_at)}
                  icon={<Calendar />}
                />
                <DetailFieldRow
                  label="Record ID"
                  value={selectedOrg.id}
                  icon={<Hash />}
                  mono
                />
              </DetailFieldGrid>
            </DetailSection>

            <DetailSection
              title="Licensed Platform Modules"
              description="Enabled transit modules and route builder engines."
              icon={<ShieldCheck />}
              tone="info"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DetailModuleTile
                  title="PIS"
                  subtitle="Passenger Information"
                  description="LED signboard bitmap generation and route builder engines."
                  icon={<Airplay />}
                  enabled={Boolean(selectedOrg.PIS)}
                  tone="brand"
                  badge={
                    selectedOrg.PIS ? (
                      <Badge variant="brand" className="shrink-0 text-[10px]">
                        {selectedOrg.v2_routes && selectedOrg.v1_routes
                          ? "V1 & V2"
                          : selectedOrg.v2_routes
                            ? "V2 Engine"
                            : selectedOrg.v1_routes
                              ? "V1 Engine"
                              : "Enabled"}
                      </Badge>
                    ) : undefined
                  }
                />
                <DetailModuleTile
                  title="PAS"
                  subtitle="Public Address System"
                  description="Stop GPS triggers, Edge-TTS synthesis, and audio announcements."
                  icon={<Volume2 />}
                  enabled={Boolean(selectedOrg.PAS)}
                  tone="info"
                />
                <DetailModuleTile
                  title="ITMS"
                  subtitle="Intelligent Transit"
                  description="Real-time CAN bus telemetry, live GPS fleet tracking, and video."
                  icon={<Cpu />}
                  enabled={Boolean(selectedOrg.ITMS)}
                  tone="success"
                />
              </div>
            </DetailSection>
          </>
        )}
      </DetailWorkspacePanel>
    );

  return (
    <>
      <MasterDetailLayout
        master={masterPanel}
        detail={detailPanel}
        unsavedDialogOpen={workspace.showUnsavedDialog}
        onConfirmDiscard={workspace.confirmDiscard}
        onDismissUnsaved={workspace.dismissUnsavedDialog}
      />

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
    </>
  );
}

export default OrganizationsPage;
