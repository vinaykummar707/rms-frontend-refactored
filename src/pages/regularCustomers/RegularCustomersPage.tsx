import { useState, useMemo } from "react";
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
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { PageContainer, PageHeader, StatCard } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { EmptyState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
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

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Dialog States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<ILoggedUser | null>(null);
  const [deletingCustomer, setDeletingCustomer] = useState<ILoggedUser | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // Status Suspension Dialog State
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

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingCustomer(null);
    setFormEmail("");
    setFormEmailError("");
    setFormPassword("");
    setFormPasswordError("");
    setShowPassword(false);
    setFormActive(true);
    setIsFormOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (customer: ILoggedUser) => {
    setEditingCustomer(customer);
    setFormEmail(customer.email || "");
    setFormEmailError("");
    setFormPassword(customer.password || "");
    setFormPasswordError("");
    setShowPassword(false);
    setFormActive(Boolean(customer.active));
    setIsFormOpen(true);
  };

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
        setIsFormOpen(false);
        setEditingCustomer(null);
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
      setIsFormOpen(false);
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



  return (
    <PageContainer>
      <PageHeader
        title="Regular Customers"
        icon={<UserCheck />}
        count={metrics.total}
        description="Manage standalone customer accounts, login status, and format permissions."
        actions={
          <>
            {canManage && (
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus data-icon="inline-start" />
                Add Regular Customer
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

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
        <StatCard
          label="Total Customers"
          value={metrics.total}
          icon={<Users />}
          featured
        />
        <StatCard
          label="Active Accounts"
          value={metrics.active}
          icon={<CheckCircle2 />}
          tone="success"
        />
        <StatCard
          label="V1 Format Enabled"
          value={metrics.v1Enabled}
          icon={<Tag />}
          tone="warning"
        />
        <StatCard
          label="V2 Format Enabled"
          value={metrics.v2Enabled}
          icon={<Layers />}
          tone="primary"
        />
      </div>

      {/* Action Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <SearchInput
          containerClassName="max-w-md"
          value={searchTerm}
          onChange={setSearchTerm}
          placeholder="Search by customer email..."
        />
      </div>

      {/* Main Content Area */}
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
                <Skeleton className="h-4 w-1/2" />
              </CardContent>
              <CardFooter className="justify-end gap-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-7 w-16" />
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : filteredCustomers.length === 0 ? (
        <EmptyState
          icon={<Users className="size-5 text-muted-foreground" />}
          title="No regular customers found"
          description={
            searchTerm
              ? `No customers match "${searchTerm}".`
              : "No regular enterprise customers have been registered yet."
          }
          action={
            searchTerm ? (
              <Button variant="outline" size="sm" onClick={() => setSearchTerm("")}>
                Clear Search
              </Button>
            ) : canManage ? (
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus data-icon="inline-start" />
                Add Regular Customer
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredCustomers.map((customer) => {
            const email = customer.email || "Unknown";
            const initials = email.slice(0, 2).toUpperCase();

            return (
              <Card
                key={customer.id}
                variant="interactive"
                className="flex flex-col justify-between"
              >
                <div className="flex flex-col gap-3">
                  <CardHeader className="pb-0">
                    <div className="flex w-full min-w-0 items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar className="size-9 shrink-0 rounded-xl after:rounded-xl">
                          <AvatarFallback className="rounded-xl border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                            {initials}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0 flex-1">
                          <CardTitle className="truncate text-xs font-semibold" title={email}>
                            {email}
                          </CardTitle>
                        </div>
                      </div>

                      <div
                        className="mt-0.5 flex shrink-0 items-center gap-1.5"
                        title={
                          canManage
                            ? `Click to ${customer.active ? "suspend" : "activate"}`
                            : undefined
                        }
                      >
                        <span
                          className={cn(
                            "text-xs font-medium select-none",
                            customer.active ? "text-success" : "text-muted-foreground"
                          )}
                        >
                          {customer.active ? "Active" : "Suspended"}
                        </span>
                        {canManage && (
                          <Switch
                            size="sm"
                            checked={Boolean(customer.active)}
                            onCheckedChange={() => handleRequestToggleActive(customer)}
                            aria-label={`Toggle active for ${customer.email}`}
                            className="data-checked:bg-success"
                          />
                        )}
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <div className="flex items-center justify-between border-t border-border/60 pt-2 text-xs">
                      <span className="font-medium text-muted-foreground">Password</span>
                      <PasswordViewerCell password={customer.password} />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {customer.v1_routes && (
                        <Badge variant="warning">
                          <Tag data-icon="inline-start" />
                          V1 Engine
                        </Badge>
                      )}
                      {customer.v2_routes && (
                        <Badge variant="default">
                          <Layers data-icon="inline-start" />
                          V2 Engine
                        </Badge>
                      )}
                      {(customer as { PIS?: boolean }).PIS && (
                        <Badge variant="info">PIS</Badge>
                      )}
                      {(customer as { PAS?: boolean }).PAS && (
                        <Badge variant="secondary">PAS</Badge>
                      )}
                      {(customer as { ITMS?: boolean }).ITMS && (
                        <Badge variant="outline">ITMS</Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>Registered {formatDate(customer.created_at)}</span>
                    </div>
                  </CardContent>
                </div>

                {canManage && (
                  <CardFooter className="justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenEdit(customer)}
                    >
                      <Pencil data-icon="inline-start" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setDeletingCustomer(customer)}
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

      {/* Create / Edit Customer Dialog */}
      <Dialog
        open={isFormOpen}
        onOpenChange={(open, details?: { reason?: string }) => {
          if (!open) {
            if (details?.reason === "outside-press" || details?.reason === "outsidePress") {
              return;
            }
            setIsFormOpen(false);
          }
        }}
        disablePointerDismissal={true}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader className="border-b border-border pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                {editingCustomer ? <Pencil className="size-4" /> : <Plus className="size-4" />}
              </div>
              <div>
                <DialogTitle>
                  {editingCustomer ? "Edit Regular Customer" : "Add Regular Customer"}
                </DialogTitle>
                <DialogDescription>
                  {editingCustomer
                    ? "Update account credentials and active status. Modules are managed in Access Registry."
                    : "Provision a new standalone commercial customer account. Modules are configured in Access Registry."}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} className="space-y-4">
              <div className="space-y-4">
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
                      variant="ghost"
                      size="icon-sm"
                      className="absolute top-1/2 right-1 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                    </Button>
                  </div>
                  <FieldErrorText message={formPasswordError} />
                </Field>

                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div className="space-y-0.5">
                    <FieldLabel htmlFor="customer-active-switch">Account Status</FieldLabel>
                    <p className="text-xs text-muted-foreground">
                      Allow this customer to log in and create routes.
                    </p>
                  </div>
                  <Switch
                    id="customer-active-switch"
                    checked={formActive}
                    onCheckedChange={setFormActive}
                    className="data-checked:bg-success"
                  />
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsFormOpen(false)}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Spinner data-icon="inline-start" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <span>{editingCustomer ? "Save Changes" : "Create Customer"}</span>
                  )}
                </Button>
              </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
    </PageContainer>
  );
}

export default RegularCustomersPage;

