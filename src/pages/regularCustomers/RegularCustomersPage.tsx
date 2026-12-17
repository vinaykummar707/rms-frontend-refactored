import { useState, useMemo, useCallback, useEffect } from "react";
import { cn } from "cn";
import { supabase, supabaseAuthHelper } from "@/integrations/supabase/client";
import { loggedUserCrud } from "@/features/users/api/userCrud";
import { roleCrud } from "@/features/users/api/roleCrud";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { formatDate, sortByLatestCreated } from "@/shared/utils/dateUtils";
import { validateAccountPassword } from "@/shared/schemas/user.schema";
import { notify } from "@/core/notifications/notificationService";
import type { ILoggedUser } from "@/shared/types/user";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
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
import { PasswordViewerCell } from "./components/PasswordViewerCell";
import {
  Users,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  Calendar,
  Tag,
  Layers,
  UserCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  Mail,
  ShieldCheck,
  KeyRound,
  Airplay,
  Volume2,
  Cpu,
} from "lucide-react";

const REGULAR_ROLE_ID = "fd72d0e0-831e-494c-96a5-3e153ab3e2db";
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function FieldErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return <FieldError>{message}</FieldError>;
}

export function RegularCustomersPage() {
  const { user: loggedInUser, can } = useAccess();
  const canManage = can(PERMISSIONS.REGULAR_CUSTOMERS_MANAGE);

  const [searchTerm, setSearchTerm] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Destructive & Status Dialog States
  const [deletingCustomer, setDeletingCustomer] = useState<ILoggedUser | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [statusPromptCustomer, setStatusPromptCustomer] = useState<{
    customer: ILoggedUser;
    nextActive: boolean;
  } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Form Fields State
  const [formEmail, setFormEmail] = useState("");
  const [formEmailError, setFormEmailError] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formPasswordError, setFormPasswordError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formActive, setFormActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Query Regular Customers
  const { useList } = loggedUserCrud;
  const { data, isLoading, refetch } = useList({
    custom(query) {
      return query
        .select(`*, role:role_id (*)`)
        .or(
          "customer_type.eq.regular,role_id.eq.fd72d0e0-831e-494c-96a5-3e153ab3e2db,organization_id.is.null"
        );
    },
    orderBy: { column: "created_at", ascending: false },
  });

  // Query Roles to find regular role if needed
  const { data: rolesData } = roleCrud.useList();
  const regularRole = useMemo(() => {
    const list = rolesData?.data || [];
    return (
      list.find((r) => r.id === REGULAR_ROLE_ID) ||
      list.find((r) => r.name.toLowerCase() === "user") ||
      null
    );
  }, [rolesData]);

  const rawUsers = useMemo(
    () => (data ? (data.data as ILoggedUser[]) : []),
    [data]
  );

  // Filter strictly to regular customers, excluding logged-in self user
  const regularCustomers = useMemo(() => {
    const list = rawUsers.filter(
      (u) =>
        (u.customer_type === "regular" ||
          u.role?.name?.toLowerCase() === "user" ||
          !u.organization_id) &&
        u.id !== loggedInUser?.id &&
        u.user_id !== loggedInUser?.user_id &&
        u.email?.toLowerCase() !== loggedInUser?.email?.toLowerCase()
    );
    return sortByLatestCreated(list);
  }, [rawUsers, loggedInUser]);

  // Apply search query
  const filteredCustomers = useMemo(() => {
    const query = searchTerm.toLowerCase().trim();
    if (!query) return regularCustomers;
    return regularCustomers.filter((u) =>
      (u.email || "").toLowerCase().includes(query)
    );
  }, [regularCustomers, searchTerm]);

  const getId = useCallback((u: ILoggedUser) => u.id, []);
  const workspace = useMasterDetailState({
    items: filteredCustomers,
    getId,
  });

  const selectedCustomer = workspace.selectedItem;
  const editingCustomer = workspace.mode === "edit" ? selectedCustomer : null;

  const formSyncKey = `${workspace.mode}:${selectedCustomer?.id ?? ""}`;
  const [prevFormSyncKey, setPrevFormSyncKey] = useState(formSyncKey);
  if (formSyncKey !== prevFormSyncKey) {
    setPrevFormSyncKey(formSyncKey);
    if (workspace.mode === "create") {
      setFormEmail("");
      setFormEmailError("");
      setFormPassword("");
      setFormPasswordError("");
      setShowPassword(false);
      setFormActive(true);
    } else if (workspace.mode === "edit" && selectedCustomer) {
      setFormEmail(selectedCustomer.email || "");
      setFormEmailError("");
      setFormPassword(selectedCustomer.password || "");
      setFormPasswordError("");
      setShowPassword(false);
      setFormActive(Boolean(selectedCustomer.active));
    }
  }

  // Track form dirty state
  useEffect(() => {
    if (workspace.mode === "create") {
      workspace.setIsDirty(
        Boolean(formEmail.trim() || formPassword.trim() || !formActive)
      );
    } else if (workspace.mode === "edit" && selectedCustomer) {
      workspace.setIsDirty(
        formPassword !== (selectedCustomer.password || "") ||
          formActive !== Boolean(selectedCustomer.active)
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspace.mode, selectedCustomer, formEmail, formPassword, formActive]);

  // Summary Metrics
  const metrics = useMemo(() => {
    const total = regularCustomers.length;
    const active = regularCustomers.filter((u) => u.active).length;
    const v1Enabled = regularCustomers.filter((u) => u.v1_routes).length;
    const v2Enabled = regularCustomers.filter((u) => u.v2_routes).length;
    return { total, active, v1Enabled, v2Enabled };
  }, [regularCustomers]);

  // Handle Refresh
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await refetch();
      notify.info("Customer list refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleOpenCreate = () => workspace.startCreate();
  const handleOpenEdit = (customer: ILoggedUser) => workspace.startEdit(customer.id);

  // Form Submit Handler
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    let hasError = false;
    const trimmedEmail = formEmail.trim();

    if (!trimmedEmail) {
      setFormEmailError("Customer email is required.");
      hasError = true;
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      setFormEmailError("Enter a valid email address.");
      hasError = true;
    } else {
      setFormEmailError("");
    }

    const passwordError = validateAccountPassword(formPassword, {
      isEdit: Boolean(editingCustomer),
      existingPassword: editingCustomer?.password,
    });
    if (passwordError) {
      setFormPasswordError(passwordError);
      hasError = true;
    } else {
      setFormPasswordError("");
    }

    if (hasError) return;

    const roleId = regularRole?.id || REGULAR_ROLE_ID;

    const basePayload: Record<string, any> = {
      role_id: roleId,
      customer_type: "regular" as const,
      organization_id: null,
      region_id: null,
      depot_id: null,
      active: Boolean(formActive),
      ...(editingCustomer
        ? {}
        : {
            v1_routes: false,
            v2_routes: true,
            PIS: true,
            PAS: false,
            ITMS: false,
          }),
    };

    try {
      setIsSubmitting(true);

      if (editingCustomer) {
        // UPDATE MODE
        const updatePayload: Record<string, any> = { ...basePayload };
        if (formPassword && formPassword.trim().length > 0) {
          updatePayload.password = formPassword.trim();
        }

        let { error: updateError } = await supabase
          .from("users")
          .update(updatePayload)
          .eq("id", editingCustomer.id);

        if (updateError && (updateError.code === "PGRST204" || updateError.code === "42703")) {
          const { PIS, PAS, ITMS, ...fbPayload } = updatePayload;
          const { error: fbErr } = await supabase
            .from("users")
            .update(fbPayload)
            .eq("id", editingCustomer.id);
          updateError = fbErr;
        }

        if (updateError) throw updateError;

        notify.success("Regular Customer updated successfully");
        workspace.completeSave(editingCustomer.id);
        refetch();
        return;
      }

      // CREATE MODE
      // 1. Check if user already exists in public.users
      const { data: existingUser } = await supabase
        .from("users")
        .select("id")
        .eq("email", trimmedEmail)
        .maybeSingle();

      if (existingUser) {
        setFormEmailError("A customer with this email address already exists.");
        setIsSubmitting(false);
        return;
      }

      // 2. Sign up user via supabaseAuthHelper
      const { data: signUpData, error: signUpError } =
        await supabaseAuthHelper.auth.signUp({
          email: trimmedEmail,
          password: formPassword,
          options: {
            data: {
              customer_type: "regular",
              v1_routes: false,
              v2_routes: true,
              PIS: true,
              PAS: false,
              ITMS: false,
            },
          },
        });

      let userId = signUpData?.user?.id;

      if (signUpError) {
        const errMsg = signUpError.message.toLowerCase();
        if (
          errMsg.includes("already registered") ||
          errMsg.includes("already exists")
        ) {
          const { data: signInData, error: signInErr } =
            await supabaseAuthHelper.auth.signInWithPassword({
              email: trimmedEmail,
              password: formPassword,
            });

          if (signInData?.user?.id) {
            userId = signInData.user.id;
          } else {
            notify.error(
              `User exists in auth. ${signInErr?.message ? `(${signInErr.message})` : "Please verify password."}`
            );
            return;
          }
        } else {
          notify.error(`Sign up failed: ${signUpError.message}`);
          return;
        }
      } else if (
        signUpData?.user &&
        (!signUpData.user.identities || signUpData.user.identities.length === 0)
      ) {
        const { data: signInData, error: signInErr } =
          await supabaseAuthHelper.auth.signInWithPassword({
            email: trimmedEmail,
            password: formPassword,
          });

        if (signInData?.user?.id) {
          userId = signInData.user.id;
        } else {
          notify.error(`Authentication error: ${signInErr?.message || "User exists"}`);
          setIsSubmitting(false);
          return;
        }
      }

      if (!userId) {
        notify.error("Unable to obtain authentication user ID");
        setIsSubmitting(false);
        return;
      }

      // 3. Insert into public.users
      const insertPayload: Record<string, any> = {
        email: trimmedEmail,
        user_id: userId,
        password: formPassword,
        ...basePayload,
      };

      let { error: insErr } = await supabase.from("users").insert(insertPayload);
      if (insErr && (insErr.code === "PGRST204" || insErr.code === "42703")) {
        const { PIS, PAS, ITMS, ...fbPayload } = insertPayload;
        const { error: fbErr } = await supabase.from("users").insert(fbPayload);
        insErr = fbErr;
      }

      if (insErr) throw insErr;

      notify.success("Regular Customer created successfully");
      workspace.completeSave();
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Operation failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Request Status Toggle (Opens confirmation dialog)
  const handleRequestToggleActive = (customer: ILoggedUser) => {
    setStatusPromptCustomer({
      customer,
      nextActive: !customer.active,
    });
  };

  // Confirm Status Toggle
  const handleConfirmStatusToggle = async () => {
    if (!statusPromptCustomer) return;
    const { customer: targetCustomer, nextActive } = statusPromptCustomer;
    try {
      setIsUpdatingStatus(true);
      const { error } = await supabase
        .from("users")
        .update({ active: nextActive })
        .eq("id", targetCustomer.id);

      if (error) throw error;
      notify.success(
        `Customer "${targetCustomer.email}" ${nextActive ? "activated" : "suspended"}`
      );
      setStatusPromptCustomer(null);
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Failed to update status");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Delete Customer
  const handleDeleteConfirm = async () => {
    if (!deletingCustomer) return;
    try {
      setIsDeleting(true);
      const { error } = await supabase
        .from("users")
        .delete()
        .eq("id", deletingCustomer.id);

      if (error) throw error;
      notify.success(`Customer "${deletingCustomer.email}" deleted successfully`);
      setDeletingCustomer(null);
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Failed to delete customer");
    } finally {
      setIsDeleting(false);
    }
  };



  const masterPanel = (
    <MasterListPanel
      title="Regular Customers"
      icon={<UserCheck />}
      count={filteredCustomers.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search by customer email..."
      summary={
        <CompactMetricStrip
          items={[
            { label: "Total", value: metrics.total, tone: "brand" },
            { label: "Active", value: metrics.active, tone: "success" },
            { label: "V1", value: metrics.v1Enabled, tone: "warning" },
            { label: "V2", value: metrics.v2Enabled, tone: "info" },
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
            aria-label="Refresh regular customers"
            title="Refresh"
          >
            <RefreshCw className={cn(isRefreshing && "animate-spin")} />
          </Button>
          {canManage && (
            <Button size="sm" onClick={handleOpenCreate}>
              <Plus data-icon="inline-start" />
              Add
            </Button>
          )}
        </>
      }
      isLoading={isLoading}
      isEmpty={filteredCustomers.length === 0}
      emptyIcon={<Users className="size-5 text-muted-foreground" />}
      emptyTitle="No regular customers found"
      emptyDescription={
        searchTerm
          ? `No customers match "${searchTerm}".`
          : "No regular enterprise customers have been registered yet."
      }
      emptyAction={
        searchTerm ? (
          <Button variant="neutral" size="sm" onClick={() => setSearchTerm("")}>
            Clear Search
          </Button>
        ) : canManage ? (
          <Button size="sm" onClick={handleOpenCreate}>
            <Plus data-icon="inline-start" />
            Add Regular Customer
          </Button>
        ) : undefined
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {filteredCustomers.map((customer) => {
        const email = customer.email || "Unknown";
        const initials = email.slice(0, 2).toUpperCase();
        return (
          <MasterListItem
            key={customer.id}
            selected={workspace.mode !== "create" && workspace.selectedId === customer.id}
            onSelect={() => workspace.selectItem(customer.id)}
            inactive={!customer.active}
            leading={
              <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                <AvatarFallback className="rounded-lg border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                  {initials}
                </AvatarFallback>
              </Avatar>
            }
            title={email}
            subtitle={`Registered ${formatDate(customer.created_at)}`}
            trailing={
              <Badge variant={customer.active ? "success" : "secondary"} className="text-[10px]">
                {customer.active ? "Active" : "Suspended"}
              </Badge>
            }
            meta={
              <>
                {customer.v1_routes && (
                  <Badge variant="warning" className="text-[10px]">
                    V1
                  </Badge>
                )}
                {customer.v2_routes && (
                  <Badge variant="brand" className="text-[10px]">
                    V2
                  </Badge>
                )}
                {(customer as { PIS?: boolean }).PIS && (
                  <Badge variant="info" className="text-[10px]">
                    PIS
                  </Badge>
                )}
                {(customer as { PAS?: boolean }).PAS && (
                  <Badge variant="secondary" className="text-[10px]">
                    PAS
                  </Badge>
                )}
                {(customer as { ITMS?: boolean }).ITMS && (
                  <Badge variant="outline" className="text-[10px]">
                    ITMS
                  </Badge>
                )}
              </>
            }
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel =
    workspace.mode === "create" || workspace.mode === "edit" ? (
      <DetailWorkspacePanel
        mode={workspace.mode}
        icon={workspace.mode === "edit" ? <Pencil /> : <Plus />}
        title={
          workspace.mode === "edit"
            ? `Edit ${editingCustomer?.email || "Regular Customer"}`
            : "Add Regular Customer"
        }
        subtitle={
          workspace.mode === "edit"
            ? "Update account credentials and active status. Modules are managed in Access Registry."
            : "Provision a new standalone commercial customer account. Modules are configured in Access Registry."
        }
        footer={
          <DetailFormFooter
            formId="regular-customer-form"
            onCancel={workspace.cancelForm}
            submitLabel={editingCustomer ? "Save Changes" : "Create Customer"}
            submittingLabel="Saving..."
            isSubmitting={isSubmitting}
            isDirty={workspace.isDirty}
          />
        }
      >
        <form id="regular-customer-form" onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          <DetailSection
            title="Account Credentials"
            description="Login email and password for this standalone customer."
            icon={<Mail />}
          >
            <FieldGroup>
              <Field data-invalid={Boolean(formEmailError) || undefined}>
                <FieldLabel htmlFor="customer-email">Customer Email *</FieldLabel>
                <Input
                  id="customer-email"
                  type="email"
                  value={formEmail}
                  onChange={(e) => {
                    setFormEmail(e.target.value);
                    if (formEmailError) setFormEmailError("");
                  }}
                  disabled={Boolean(editingCustomer)}
                  placeholder="customer@company.com"
                  aria-invalid={Boolean(formEmailError)}
                  autoFocus={!editingCustomer}
                />
                <FieldErrorText message={formEmailError} />
              </Field>

              <Field data-invalid={Boolean(formPasswordError) || undefined}>
                <FieldLabel htmlFor="customer-password">
                  {editingCustomer ? "Password (Editable)" : "Account Password *"}
                </FieldLabel>
                <div className="relative">
                  <Input
                    id="customer-password"
                    type={showPassword ? "text" : "password"}
                    value={formPassword}
                    onChange={(e) => {
                      setFormPassword(e.target.value);
                      if (formPasswordError) setFormPasswordError("");
                    }}
                    placeholder={
                      editingCustomer
                        ? "Enter new password or leave current"
                        : "Min 8 chars: upper, lower, number & symbol"
                    }
                    className="pr-9"
                    aria-invalid={Boolean(formPasswordError)}
                  />
                  <Button
                    type="button"
                    variant="neutral"
                    size="icon-xs"
                    className="absolute top-1/2 right-1.5 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff /> : <Eye />}
                  </Button>
                </div>
                <FieldErrorText message={formPasswordError} />
              </Field>
            </FieldGroup>
          </DetailSection>

          <DetailSection
            title="Account Status"
            description="Control login and route management access."
            icon={<ShieldCheck />}
            tone="success"
          >
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="flex flex-col gap-0.5">
                <FieldLabel htmlFor="customer-active-switch">Account Active</FieldLabel>
                <p className="text-xs text-muted-foreground">
                  Allow this customer to log in and create routes.
                </p>
              </div>
              <Switch
                id="customer-active-switch"
                tone="success"
                checked={formActive}
                onCheckedChange={setFormActive}
              />
            </div>
          </DetailSection>
        </form>
      </DetailWorkspacePanel>
    ) : (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!selectedCustomer}
        emptyIcon={<UserCheck className="size-5 text-muted-foreground" />}
        emptyTitle="Select a regular customer"
        emptyDescription="Choose a standalone customer from the list on the left to inspect credentials, active status, and enabled format engines."
        emptyAction={
          canManage ? (
            <Button size="sm" onClick={handleOpenCreate}>
              <Plus data-icon="inline-start" />
              Add Regular Customer
            </Button>
          ) : undefined
        }
        icon={<UserCheck />}
        title={selectedCustomer?.email || "Unknown"}
        subtitle={
          selectedCustomer
            ? `Registered ${formatDate(selectedCustomer.created_at)}`
            : undefined
        }
        badges={
          selectedCustomer && (
            <Badge variant={selectedCustomer.active ? "success" : "secondary"}>
              {selectedCustomer.active ? "Active" : "Suspended"}
            </Badge>
          )
        }
        actions={
          selectedCustomer &&
          canManage && (
            <>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1">
                <span
                  className={cn(
                    "text-xs font-medium select-none",
                    selectedCustomer.active ? "text-success" : "text-muted-foreground"
                  )}
                >
                  {selectedCustomer.active ? "Active" : "Suspended"}
                </span>
                <Switch
                  size="sm"
                  tone="success"
                  checked={Boolean(selectedCustomer.active)}
                  onCheckedChange={() => handleRequestToggleActive(selectedCustomer)}
                  aria-label={`Toggle active for ${selectedCustomer.email}`}
                />
              </div>
              <Button
                variant="neutral"
                size="sm"
                onClick={() => handleOpenEdit(selectedCustomer)}
              >
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => setDeletingCustomer(selectedCustomer)}
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </>
          )
        }
      >
        {selectedCustomer && (
          <>
            <DetailMetricGrid
              items={[
                {
                  label: "Account Status",
                  value: selectedCustomer.active ? "Active" : "Suspended",
                  caption: selectedCustomer.active
                    ? "Route management active"
                    : "Account access paused",
                  icon: <CheckCircle2 />,
                  tone: selectedCustomer.active ? "success" : "warning",
                },
                {
                  label: "Route Engines",
                  value:
                    selectedCustomer.v1_routes && selectedCustomer.v2_routes
                      ? "V1 & V2"
                      : selectedCustomer.v2_routes
                        ? "V2 Engine"
                        : selectedCustomer.v1_routes
                          ? "V1 Engine"
                          : "None",
                  caption: "Enabled format builders",
                  icon: <Layers />,
                  tone: "brand",
                },
                {
                  label: "Modules Active",
                  value: `${[
                    (selectedCustomer as { PIS?: boolean }).PIS,
                    (selectedCustomer as { PAS?: boolean }).PAS,
                    (selectedCustomer as { ITMS?: boolean }).ITMS,
                  ].filter(Boolean).length} / 3`,
                  caption: "Platform capabilities",
                  icon: <ShieldCheck />,
                  tone: "info",
                },
                {
                  label: "Registered On",
                  value: formatDate(selectedCustomer.created_at),
                  caption: "Standalone customer",
                  icon: <Calendar />,
                  tone: "neutral",
                },
              ]}
            />

            <DetailSection
              title="Account Details"
              description="Standalone customer identity and credentials."
              icon={<UserCheck />}
              tone="brand"
            >
              <DetailFieldGrid columns={2}>
                <DetailFieldRow
                  label="Customer Email"
                  value={selectedCustomer.email}
                  icon={<Mail />}
                  tone="brand"
                />
                <DetailFieldRow
                  label="Password"
                  icon={<KeyRound />}
                  tone="warning"
                  value={<PasswordViewerCell password={selectedCustomer.password} />}
                />
                <DetailFieldRow
                  label="Registered On"
                  value={formatDate(selectedCustomer.created_at)}
                  icon={<Calendar />}
                />
                <DetailFieldRow
                  label="Account Type"
                  icon={<UserCheck />}
                  tone="info"
                  value={<Badge variant="info">Regular Customer</Badge>}
                />
              </DetailFieldGrid>
            </DetailSection>

            <DetailSection
              title="Route Engine & Module Entitlements"
              description="Configured route formats and platform modules (managed via Access Registry)."
              icon={<ShieldCheck />}
              tone="info"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DetailModuleTile
                  title="PIS"
                  subtitle="Passenger Information"
                  description="LED signboard display routes and bitmap packages."
                  icon={<Airplay />}
                  enabled={Boolean(
                    (selectedCustomer as { PIS?: boolean }).PIS ||
                      selectedCustomer.v1_routes ||
                      selectedCustomer.v2_routes
                  )}
                  tone="brand"
                  badge={
                    selectedCustomer.v1_routes || selectedCustomer.v2_routes ? (
                      <div className="flex shrink-0 items-center gap-1">
                        {selectedCustomer.v1_routes && (
                          <Badge variant="warning" className="text-[10px]">
                            <Tag data-icon="inline-start" />
                            V1
                          </Badge>
                        )}
                        {selectedCustomer.v2_routes && (
                          <Badge variant="brand" className="text-[10px]">
                            <Layers data-icon="inline-start" />
                            V2
                          </Badge>
                        )}
                      </div>
                    ) : undefined
                  }
                />
                <DetailModuleTile
                  title="PAS"
                  subtitle="Public Address System"
                  description="Personal bus stops, GPS waypoints, and voice synthesis."
                  icon={<Volume2 />}
                  enabled={Boolean((selectedCustomer as { PAS?: boolean }).PAS)}
                  tone="info"
                />
                <DetailModuleTile
                  title="ITMS"
                  subtitle="Intelligent Transit"
                  description="Personal fleet telemetry and onboard camera feeds."
                  icon={<Cpu />}
                  enabled={Boolean((selectedCustomer as { ITMS?: boolean }).ITMS)}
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

      {/* Delete Confirmation Dialog */}
      <ConfirmAlertDialog
        open={Boolean(deletingCustomer)}
        onOpenChange={(open) => {
          if (!open) setDeletingCustomer(null);
        }}
        tone="destructive"
        title="Delete Regular Customer"
        description={
          <>
            This action cannot be undone. Are you sure you want to permanently delete
            regular customer{" "}
            <strong className="text-foreground">"{deletingCustomer?.email}"</strong>?
          </>
        }
        confirmLabel="Delete Customer"
        loading={isDeleting}
        onConfirm={handleDeleteConfirm}
      />

      {/* Account Suspension / Activation Confirmation Dialog */}
      <ConfirmAlertDialog
        open={Boolean(statusPromptCustomer)}
        onOpenChange={(open) => {
          if (!open) setStatusPromptCustomer(null);
        }}
        tone={statusPromptCustomer?.nextActive ? "default" : "warning"}
        icon={
          statusPromptCustomer?.nextActive ? <CheckCircle2 className="size-5" /> : undefined
        }
        title={
          statusPromptCustomer?.nextActive
            ? "Activate Customer Account"
            : "Suspend Customer Account"
        }
        description={
          statusPromptCustomer?.nextActive ? (
            <>
              Are you sure you want to activate the account for{" "}
              <strong className="text-foreground">
                {statusPromptCustomer?.customer.email}
              </strong>
              ? This customer will immediately be allowed to log in and manage their
              routes.
            </>
          ) : (
            <>
              Are you sure you want to suspend the account for{" "}
              <strong className="text-foreground">
                {statusPromptCustomer?.customer.email}
              </strong>
              ? This customer will immediately be blocked from logging into the platform
              until reactivated.
            </>
          )
        }
        confirmLabel={
          statusPromptCustomer?.nextActive ? "Yes, Activate" : "Yes, Suspend Account"
        }
        loading={isUpdatingStatus}
        onConfirm={handleConfirmStatusToggle}
      />
    </>
  );
}

export default RegularCustomersPage;

