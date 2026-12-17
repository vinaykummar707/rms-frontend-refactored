import { useState, useMemo, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { cn } from "cn";
import { supabase, supabaseAuthHelper } from "@/integrations/supabase/client";
import { useOrganizationStore } from "@/features/stores/useOrganizationStore";
import { useRegionStore } from "@/features/stores/useRegionStore";
import { loggedUserCrud } from "@/features/users/api/userCrud";
import { roleCrud } from "@/features/users/api/roleCrud";
import { regionCrud } from "@/features/regions/api/regionCrud";
import { depotCrud } from "@/features/depots/api/depotCrud";
import { checkHierarchyUniqueness } from "@/features/users/services/userService";
import { getUserDeleteImpactMessage } from "@/shared/utils/deleteImpact";
import { canCreateUserOfRole } from "@/core/authorization/permissions";
import { isSuperAdmin } from "@/core/authorization/customerTier";
import { useAccess } from "@/core/access/useAccess";
import { PERMISSIONS } from "@/core/access/registry";
import { fetchOrganizationFeatures } from "@/core/access/accessService";
import { getRoleLabel } from "@/config/constants/roles";
import { formatDate, sortByLatestCreated } from "@/shared/utils/dateUtils";
import { validateAccountPassword } from "@/shared/schemas/user.schema";
import { notify } from "@/core/notifications/notificationService";
import type { ILoggedUser, IRole } from "@/shared/types/user";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import { PasswordViewerCell } from "@/pages/regularCustomers/components/PasswordViewerCell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { EmptyState } from "@/components/common/StateFeedback";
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
  useMasterDetailState,
} from "@/components/master-detail";
import {
  Users,
  Plus,
  RefreshCw,
  Pencil,
  Trash2,
  Calendar,
  Building2,
  Compass,
  Warehouse,
  AlertTriangle,
  Tag,
  Layers,
  Filter,
  ShieldCheck,
  Eye,
  EyeOff,
  CheckCircle2,
  Mail,
  KeyRound,
  Airplay,
  Volume2,
  Cpu,
} from "lucide-react";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;

function FieldErrorText({ message }: { message?: string }) {
  if (!message) return null;
  return <FieldError>{message}</FieldError>;
}

const toNullableUuid = (val?: string | null): string | null => {
  if (!val) return null;
  const trimmed = String(val).trim();
  return trimmed.length > 0 ? trimmed : null;
};

export function UsersPage() {
  const {
    user: loggedInUser,
    isSuperAdmin: isSuper,
    can,
    scopeOf,
  } = useAccess();
  const { selectedOrganization } = useOrganizationStore();
  const selectedRegion = useRegionStore((state) => state.selectedRegion);

  const activeOrg = selectedOrganization || loggedInUser?.organization || null;
  const activeOrgId = activeOrg?.id || loggedInUser?.organization_id;
  const activeOrgName = activeOrg?.name || "Organization";

  const { data: liveOrgFeaturesData } = useQuery({
    queryKey: ["access-registry-org-features", activeOrgId],
    queryFn: () => fetchOrganizationFeatures(activeOrgId!),
    enabled: Boolean(activeOrgId),
  });

  const liveOrgFeatureMap = useMemo(() => {
    const map = new Map<string, boolean>();
    if (liveOrgFeaturesData?.migrated) {
      liveOrgFeaturesData.features.forEach((f) => map.set(f.feature_key, f.enabled));
    }
    return map;
  }, [liveOrgFeaturesData]);

  // Parent organization's module & route engine entitlements act as ceiling for STU users
  const orgAllowsPIS = liveOrgFeatureMap.has("PIS")
    ? Boolean(liveOrgFeatureMap.get("PIS"))
    : isSuper && !activeOrg
    ? true
    : activeOrg
    ? Boolean(activeOrg.PIS)
    : true;
  const orgAllowsPAS = liveOrgFeatureMap.has("PAS")
    ? Boolean(liveOrgFeatureMap.get("PAS"))
    : isSuper && !activeOrg
    ? true
    : activeOrg
    ? Boolean(activeOrg.PAS)
    : true;
  const orgAllowsITMS = liveOrgFeatureMap.has("ITMS")
    ? Boolean(liveOrgFeatureMap.get("ITMS"))
    : isSuper && !activeOrg
    ? true
    : activeOrg
    ? Boolean(activeOrg.ITMS)
    : true;
  const orgAllowsV1 =
    orgAllowsPIS &&
    (liveOrgFeatureMap.has("v1_routes")
      ? Boolean(liveOrgFeatureMap.get("v1_routes"))
      : activeOrg
      ? Boolean(activeOrg.v1_routes)
      : true);
  const orgAllowsV2 =
    orgAllowsPIS &&
    (liveOrgFeatureMap.has("v2_routes")
      ? Boolean(liveOrgFeatureMap.get("v2_routes"))
      : activeOrg
      ? activeOrg.v2_routes ?? true
      : true);

  // User Management is strictly restricted to master, organization_admin, and region_admin
  const canManage = can(PERMISSIONS.USERS_MANAGE);
  const usersViewScope = scopeOf(PERMISSIONS.USERS_VIEW);

  // Search & Filter state
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Destructive & Status Dialog States
  const [deletingUser, setDeletingUser] = useState<ILoggedUser | null>(null);
  const [deleteImpactMsg, setDeleteImpactMsg] = useState("");
  const [isLoadingImpact, setIsLoadingImpact] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Status Suspension Dialog State
  const [statusPromptUser, setStatusPromptUser] = useState<{
    user: ILoggedUser;
    nextActive: boolean;
  } | null>(null);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);

  // Form Fields State
  const [formEmail, setFormEmail] = useState("");
  const [formEmailError, setFormEmailError] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formPasswordError, setFormPasswordError] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [formRoleId, setFormRoleId] = useState("");
  const [formRoleError, setFormRoleError] = useState("");
  const [formRegionId, setFormRegionId] = useState("");
  const [formRegionError, setFormRegionError] = useState("");
  const [formDepotId, setFormDepotId] = useState("");
  const [formDepotError, setFormDepotError] = useState("");
  const [formActive, setFormActive] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Scoped User Query (restricted by users.view scope: global / org / region)
  const userFilters = useMemo(() => {
    const f: Record<string, any> = {};
    if (isSuper) {
      if (selectedOrganization?.id) {
        f.organization_id = selectedOrganization.id;
      }
    } else if (usersViewScope === "depot") {
      const depotId = loggedInUser?.depot_id || loggedInUser?.depot?.id;
      if (depotId) f.depot_id = depotId;
    } else if (usersViewScope === "region") {
      const regionId = loggedInUser?.region_id || loggedInUser?.region?.id;
      if (regionId) f.region_id = regionId;
    } else {
      const orgId = activeOrgId;
      if (orgId) f.organization_id = orgId;
    }
    return f;
  }, [isSuper, usersViewScope, selectedOrganization?.id, loggedInUser, activeOrgId]);

  const shouldSkip = isSuper
    ? !selectedOrganization?.id
    : Object.keys(userFilters).length === 0;

  const { data, isLoading, refetch } = loggedUserCrud.useList({
    filters: userFilters,
    orderBy: { column: "created_at", ascending: false },
    skip: shouldSkip,
    custom(query) {
      return query.select(`
        *,
        region:region_id (*),
        organization:organization_id (*),
        depot:depot_id (*),
        role:role_id (*)
      `);
    },
  });

  // Query Roles
  const { data: rolesData } = roleCrud.useList();
  const allRoles = useMemo(
    () => (rolesData?.data as IRole[]) || [],
    [rolesData]
  );

  // Query Regions for current organization
  const { data: regionsData } = regionCrud.useList({
    filters: { organization_id: activeOrgId || "" },
    orderBy: { column: "name", ascending: true },
    skip: !activeOrgId,
  });
  const regions = useMemo(
    () => (regionsData?.data as IRegion[]) || [],
    [regionsData]
  );

  // Query Depots for form Region selection
  const { data: depotsData } = depotCrud.useList({
    filters: {
      organization_id: activeOrgId || "",
      ...(formRegionId ? { region_id: formRegionId } : {}),
    },
    orderBy: { column: "name", ascending: true },
    skip: !activeOrgId,
  });
  const depots = useMemo(
    () => (depotsData?.data as IDepot[]) || [],
    [depotsData]
  );

  // Filter allowed roles that current user is permitted to create
  const assignableRoles = useMemo(() => {
    return allRoles.filter((r) => {
      const lower = r.name.toLowerCase();
      if (lower === "master" || lower === "super_admin") return false;
      if (lower === "user") return false; // regular customer role
      return canCreateUserOfRole(loggedInUser, lower);
    });
  }, [allRoles, loggedInUser]);

  const rawUsers = useMemo(
    () => (data ? (data.data as ILoggedUser[]) : []),
    [data]
  );

  // Filter strictly to STU users in this organization, excluding logged-in self user
  const stuUsers = useMemo(() => {
    const list = rawUsers.filter(
      (u) =>
        u.customer_type !== "regular" &&
        u.role?.name?.toLowerCase() !== "user" &&
        u.id !== loggedInUser?.id &&
        u.user_id !== loggedInUser?.user_id &&
        u.email?.toLowerCase() !== loggedInUser?.email?.toLowerCase()
    );
    return sortByLatestCreated(list);
  }, [rawUsers, loggedInUser]);

  // Apply Search & Role Filters
  const filteredUsers = useMemo(() => {
    let result = stuUsers;

    if (roleFilter !== "all") {
      result = result.filter(
        (u) => u.role?.name?.toLowerCase() === roleFilter.toLowerCase()
      );
    }

    const query = searchTerm.toLowerCase().trim();
    if (query) {
      result = result.filter((u) => {
        const email = (u.email || "").toLowerCase();
        const role = (u.role?.name || "").toLowerCase();
        const region = (u.region?.name || "").toLowerCase();
        const depot = (u.depot?.name || "").toLowerCase();
        return (
          email.includes(query) ||
          role.includes(query) ||
          region.includes(query) ||
          depot.includes(query)
        );
      });
    }

    return result;
  }, [stuUsers, searchTerm, roleFilter]);

  const getId = useCallback((u: ILoggedUser) => u.id, []);
  const workspace = useMasterDetailState({
    items: filteredUsers,
    getId,
  });

  const selectedUser = workspace.selectedItem;
  const editingUser = workspace.mode === "edit" ? selectedUser : null;

  const formSyncKey = `${workspace.mode}:${selectedUser?.id ?? ""}`;
  const [prevFormSyncKey, setPrevFormSyncKey] = useState(formSyncKey);
  if (formSyncKey !== prevFormSyncKey) {
    setPrevFormSyncKey(formSyncKey);
    if (workspace.mode === "create") {
      setFormEmail("");
      setFormEmailError("");
      setFormPassword("");
      setFormPasswordError("");
      setShowPassword(false);
      setFormRoleId(assignableRoles[0]?.id || "");
      setFormRoleError("");
      setFormRegionId(selectedRegion?.id || regions[0]?.id || "");
      setFormRegionError("");
      setFormDepotId("");
      setFormDepotError("");
      setFormActive(true);
    } else if (workspace.mode === "edit" && selectedUser) {
      setFormEmail(selectedUser.email || "");
      setFormEmailError("");
      setFormPassword(selectedUser.password || "");
      setFormPasswordError("");
      setShowPassword(false);
      setFormRoleId(selectedUser.role_id || "");
      setFormRoleError("");
      setFormRegionId(selectedUser.region_id || "");
      setFormRegionError("");
      setFormDepotId(selectedUser.depot_id || "");
      setFormDepotError("");
      setFormActive(Boolean(selectedUser.active));
    }
  }

  useEffect(() => {
    if (workspace.mode === "create") {
      workspace.setIsDirty(
        Boolean(formEmail.trim() || formPassword.trim() || !formActive)
      );
    } else if (workspace.mode === "edit" && selectedUser) {
      workspace.setIsDirty(
        formPassword !== (selectedUser.password || "") ||
          formRoleId !== (selectedUser.role_id || "") ||
          formRegionId !== (selectedUser.region_id || "") ||
          formDepotId !== (selectedUser.depot_id || "") ||
          formActive !== Boolean(selectedUser.active)
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    workspace.mode,
    selectedUser,
    formEmail,
    formPassword,
    formRoleId,
    formRegionId,
    formDepotId,
    formActive,
  ]);

  // Handle Refresh
  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await refetch();
      notify.info("Users list refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  const handleOpenCreate = () => workspace.startCreate();
  const handleOpenEdit = (userItem: ILoggedUser) => workspace.startEdit(userItem.id);

  // Selected Role inspection
  const selectedRoleName = useMemo(() => {
    const match = allRoles.find((r) => r.id === formRoleId);
    return match?.name?.toLowerCase() || "";
  }, [allRoles, formRoleId]);

  const requiresRegion =
    selectedRoleName === "region_admin" ||
    selectedRoleName === "depot_admin";
  const requiresDepot = selectedRoleName === "depot_admin";

  // Form Submit Handler (STU users automatically inherit organization modules)
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    let hasError = false;
    const trimmedEmail = formEmail.trim();

    if (!trimmedEmail) {
      setFormEmailError("User email is required.");
      hasError = true;
    } else if (!EMAIL_REGEX.test(trimmedEmail)) {
      setFormEmailError("Enter a valid email address.");
      hasError = true;
    } else {
      setFormEmailError("");
    }

    const passwordError = validateAccountPassword(formPassword, {
      isEdit: Boolean(editingUser),
      existingPassword: editingUser?.password,
    });
    if (passwordError) {
      setFormPasswordError(passwordError);
      hasError = true;
    } else {
      setFormPasswordError("");
    }

    if (!formRoleId) {
      setFormRoleError("Please select a role.");
      hasError = true;
    } else {
      setFormRoleError("");
    }

    if (requiresRegion && !formRegionId) {
      setFormRegionError("Please select an assigned region.");
      hasError = true;
    } else {
      setFormRegionError("");
    }

    if (requiresDepot && !formDepotId) {
      setFormDepotError("Please select an assigned depot.");
      hasError = true;
    } else {
      setFormDepotError("");
    }

    if (!toNullableUuid(activeOrgId)) {
      notify.error("No active organization selected. Please select an organization.");
      hasError = true;
    }

    if (hasError) return;

    try {
      setIsSubmitting(true);

      // 1. Check email uniqueness on create
      if (!editingUser) {
        const { data: existingUser } = await supabase
          .from("users")
          .select("id")
          .eq("email", trimmedEmail)
          .maybeSingle();

        if (existingUser) {
          setFormEmailError("A user with this email address already exists.");
          setIsSubmitting(false);
          return;
        }
      }

      // 2. Check 1:1 hierarchy uniqueness check
      const isDuplicate = await checkHierarchyUniqueness(
        selectedRoleName,
        {
          organizationId: activeOrgId,
          regionId: requiresRegion ? formRegionId : null,
          depotId: requiresDepot ? formDepotId : null,
          roleId: formRoleId,
        },
        editingUser?.id
      );

      if (isDuplicate) {
        const isOrgAdmin =
          selectedRoleName === "organization_admin" || selectedRoleName === "org_admin";
        const errorMsg = isOrgAdmin
          ? "An Organization Admin already exists for this organization."
          : selectedRoleName === "region_admin"
          ? "A Region Admin is already assigned to this region."
          : selectedRoleName === "depot_admin"
          ? "A Depot Admin is already assigned to this depot."
          : "Only one user is allowed for the selected organization/region/depot.";

        if (isOrgAdmin) {
          setFormRoleError(errorMsg);
        } else if (selectedRoleName === "region_admin") {
          setFormRegionError(errorMsg);
        } else if (selectedRoleName === "depot_admin") {
          setFormDepotError(errorMsg);
        }
        setIsSubmitting(false);
        return;
      }

      const clampedPIS = orgAllowsPIS;
      const clampedPAS = orgAllowsPAS;
      const clampedITMS = orgAllowsITMS;
      const clampedV1 = clampedPIS ? orgAllowsV1 : false;
      const clampedV2 =
        clampedPIS || clampedPAS || clampedITMS ? orgAllowsV2 : false;

      const payload: Record<string, any> = {
        role_id: toNullableUuid(formRoleId)!,
        customer_type: "stu" as const,
        organization_id: toNullableUuid(activeOrgId),
        region_id: requiresRegion ? toNullableUuid(formRegionId) : null,
        depot_id: requiresDepot ? toNullableUuid(formDepotId) : null,
        active: formActive,
        v1_routes: clampedV1,
        v2_routes: clampedV2,
        PIS: clampedPIS,
        PAS: clampedPAS,
        ITMS: clampedITMS,
      };

      if (editingUser) {
        // UPDATE MODE
        const updatePayload: Record<string, any> = { ...payload };
        if (formPassword && formPassword.trim().length > 0) {
          updatePayload.password = formPassword.trim();
        }

        let { error: updateError } = await supabase
          .from("users")
          .update(updatePayload)
          .eq("id", editingUser.id);

        if (updateError && (updateError.code === "PGRST204" || updateError.code === "42703")) {
          const { PIS, PAS, ITMS, ...fbPayload } = updatePayload;
          const { error: fbErr } = await supabase
            .from("users")
            .update(fbPayload)
            .eq("id", editingUser.id);
          updateError = fbErr;
        }

        if (updateError) throw updateError;

        notify.success("STU User updated successfully");
        workspace.completeSave(editingUser.id);
        refetch();
        return;
      }

      // CREATE MODE
      // 1. Check if user already exists
      const { data: existingUser } = await supabase
        .from("users")
        .select("id")
        .eq("email", trimmedEmail)
        .maybeSingle();

      if (existingUser) {
        setFormEmailError("A user with this email address already exists.");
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
              organization_id: activeOrgId,
              customer_type: "stu",
              v1_routes: clampedV1,
              v2_routes: clampedV2,
              PIS: clampedPIS,
              PAS: clampedPAS,
              ITMS: clampedITMS,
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
            setIsSubmitting(false);
            return;
          }
        } else {
          notify.error(`Sign up failed: ${signUpError.message}`);
          setIsSubmitting(false);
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
        ...payload,
      };

      let { error: insErr } = await supabase.from("users").insert(insertPayload);
      if (insErr && (insErr.code === "PGRST204" || insErr.code === "42703")) {
        const { PIS, PAS, ITMS, ...fbInsert } = insertPayload;
        const { error: fbErr } = await supabase.from("users").insert(fbInsert);
        insErr = fbErr;
      }

      if (insErr) throw insErr;

      notify.success("STU User created successfully");
      workspace.completeSave();
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Operation failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Request Status Toggle (Opens confirmation dialog)
  const handleRequestToggleActive = (userItem: ILoggedUser) => {
    setStatusPromptUser({
      user: userItem,
      nextActive: !userItem.active,
    });
  };

  // Confirm Status Toggle
  const handleConfirmStatusToggle = async () => {
    if (!statusPromptUser) return;
    const { user: targetUser, nextActive } = statusPromptUser;
    try {
      setIsUpdatingStatus(true);
      const { error } = await supabase
        .from("users")
        .update({ active: nextActive })
        .eq("id", targetUser.id);

      if (error) throw error;
      notify.success(
        `User "${targetUser.email}" ${nextActive ? "activated" : "suspended"}`
      );
      setStatusPromptUser(null);
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Failed to update status");
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  // Prompt Delete
  const handlePromptDelete = async (userItem: ILoggedUser) => {
    setDeletingUser(userItem);
    try {
      setIsLoadingImpact(true);
      const msg = await getUserDeleteImpactMessage(userItem.user_id || userItem.id);
      setDeleteImpactMsg(msg);
    } finally {
      setIsLoadingImpact(false);
    }
  };

  // Confirm Delete
  const handleDeleteConfirm = async () => {
    if (!deletingUser) return;
    try {
      setIsDeleting(true);
      const { error } = await supabase
        .from("users")
        .delete()
        .eq("id", deletingUser.id);

      if (error) throw error;
      notify.success(`User "${deletingUser.email}" deleted successfully`);
      setDeletingUser(null);
      refetch();
    } catch (err: any) {
      notify.error(err.message || "Failed to delete user");
    } finally {
      setIsDeleting(false);
    }
  };



  // Role Badge Variant & Semantic Avatar Helper
  const getRoleBadgeVariant = (
    roleName?: string | null
  ): "info" | "secondary" | "warning" | "destructive" | "outline" => {
    const lower = (roleName || "").toLowerCase();
    switch (lower) {
      case "organization_admin":
        return "info";
      case "region_admin":
        return "secondary";
      case "depot_admin":
        return "warning";
      case "master":
      case "super_admin":
        return "destructive";
      default:
        return "outline";
    }
  };

  const getAvatarTone = (roleName?: string | null) => {
    const lower = (roleName || "").toLowerCase();
    switch (lower) {
      case "organization_admin":
        return "border border-info/30 bg-info-subtle text-info";
      case "region_admin":
        return "border border-border bg-secondary text-secondary-foreground";
      case "depot_admin":
        return "border border-warning/30 bg-warning-subtle text-warning";
      case "master":
      case "super_admin":
        return "border border-destructive/30 bg-destructive-subtle text-destructive";
      default:
        return "border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground";
    }
  };

  if (!activeOrgId) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <div className="w-full max-w-md">
          <EmptyState
            icon={<Building2 className="size-5 text-muted-foreground" />}
            title="No Organization Selected"
            description="Please choose an active organization from the top bar selector to manage its staff accounts."
          />
        </div>
      </div>
    );
  }

  const masterPanel = (
    <MasterListPanel
      title="STU Users"
      icon={<Users />}
      count={filteredUsers.length}
      searchValue={searchTerm}
      onSearchChange={setSearchTerm}
      searchPlaceholder="Search by email, role, region, depot..."
      filters={
        <Select
          value={roleFilter}
          onValueChange={(val) => val && setRoleFilter(val)}
          items={[
            { label: "All Roles", value: "all" },
            { label: "Org Admin", value: "organization_admin" },
            { label: "Region Admin", value: "region_admin" },
            { label: "Depot Admin", value: "depot_admin" },
          ]}
        >
          <SelectTrigger className="w-full" aria-label="Filter by role">
            <div className="flex items-center gap-1.5 truncate">
              <Filter className="size-3.5 shrink-0 text-muted-foreground" />
              <SelectValue placeholder="All Roles" />
            </div>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              <SelectItem value="all">All Roles</SelectItem>
              <SelectItem value="organization_admin">Org Admin</SelectItem>
              <SelectItem value="region_admin">Region Admin</SelectItem>
              <SelectItem value="depot_admin">Depot Admin</SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      }
      headerActions={
        <>
          <Button
            variant="secondary"
            size="icon-sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            aria-label="Refresh users"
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
      isEmpty={filteredUsers.length === 0}
      emptyIcon={<Users className="size-5 text-muted-foreground" />}
      emptyTitle="No users found"
      emptyDescription={
        searchTerm || roleFilter !== "all"
          ? `No users match your filters in ${activeOrgName}.`
          : `No staff user accounts have been added to ${activeOrgName} yet.`
      }
      emptyAction={
        searchTerm || roleFilter !== "all" ? (
          <Button
            variant="neutral"
            size="sm"
            onClick={() => {
              setSearchTerm("");
              setRoleFilter("all");
            }}
          >
            Clear Filters
          </Button>
        ) : canManage ? (
          <Button size="sm" onClick={handleOpenCreate}>
            <Plus data-icon="inline-start" />
            Add User
          </Button>
        ) : undefined
      }
      onListKeyDown={workspace.handleListKeyDown}
    >
      {filteredUsers.map((userItem) => {
        const email = userItem.email || "Unknown";
        const initials = email.slice(0, 2).toUpperCase();
        const roleName = userItem.role?.name || "User";
        const roleLabel = getRoleLabel(roleName);
        const scopeLabel = [userItem.region?.name, userItem.depot?.name]
          .filter(Boolean)
          .join(" · ");

        return (
          <MasterListItem
            key={userItem.id}
            selected={workspace.mode !== "create" && workspace.selectedId === userItem.id}
            onSelect={() => workspace.selectItem(userItem.id)}
            inactive={!userItem.active}
            leading={
              <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                <AvatarFallback
                  className={cn("rounded-lg text-xs font-semibold", getAvatarTone(roleName))}
                >
                  {initials}
                </AvatarFallback>
              </Avatar>
            }
            title={email}
            subtitle={scopeLabel || activeOrgName}
            trailing={
              <Badge variant={userItem.active ? "success" : "secondary"} className="text-[10px]">
                {userItem.active ? "Active" : "Suspended"}
              </Badge>
            }
            meta={
              <Badge variant={getRoleBadgeVariant(roleName)} className="text-[10px]">
                {roleLabel}
              </Badge>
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
            ? `Edit ${editingUser?.email || "STU User"}`
            : "Add STU User"
        }
        subtitle={
          workspace.mode === "edit"
            ? "Modify staff credentials, hierarchy terminal, and active status. Modules are inherited from the organization."
            : `Provision a new staff account under ${activeOrgName}. Modules are inherited from the organization.`
        }
        footer={
          <DetailFormFooter
            formId="stu-user-form"
            onCancel={workspace.cancelForm}
            submitLabel={editingUser ? "Save Changes" : "Create User"}
            submittingLabel="Saving..."
            isSubmitting={isSubmitting}
            isDirty={workspace.isDirty}
          />
        }
      >
        <form id="stu-user-form" onSubmit={handleFormSubmit} className="flex flex-col gap-5">
          <DetailSection
            title="Staff Credentials"
            description="Email address and account password."
            icon={<Mail />}
          >
            <FieldGroup>
              <Field data-invalid={Boolean(formEmailError) || undefined}>
                <FieldLabel htmlFor="user-email">Staff Email *</FieldLabel>
                <Input
                  id="user-email"
                  type="email"
                  value={formEmail}
                  onChange={(e) => {
                    setFormEmail(e.target.value);
                    if (formEmailError) setFormEmailError("");
                  }}
                  disabled={Boolean(editingUser)}
                  placeholder="staff@transport.org"
                  aria-invalid={Boolean(formEmailError)}
                  autoFocus={!editingUser}
                />
                <FieldErrorText message={formEmailError} />
              </Field>

              <Field data-invalid={Boolean(formPasswordError) || undefined}>
                <div className="flex items-center justify-between gap-2">
                  <FieldLabel htmlFor="user-password">
                    {editingUser ? "Password (Editable)" : "Account Password *"}
                  </FieldLabel>
                  {editingUser && editingUser.password && (
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs font-medium text-muted-foreground">
                        Current:
                      </span>
                      <PasswordViewerCell password={editingUser.password} />
                    </div>
                  )}
                </div>
                <div className="relative">
                  <Input
                    id="user-password"
                    type={showPassword ? "text" : "password"}
                    value={formPassword}
                    onChange={(e) => {
                      setFormPassword(e.target.value);
                      if (formPasswordError) setFormPasswordError("");
                    }}
                    placeholder={
                      editingUser
                        ? "Enter new password or leave current"
                        : "Min 8 chars with uppercase, lowercase, number & special char"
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
            title="Role & Organizational Hierarchy"
            description={
              isSuperAdmin(loggedInUser)
                ? "Super Admins can provision Organization Admins, Region Admins, and Depot Admins."
                : "Organization Admins can provision Region Admins and Depot Admins for this tenant."
            }
            icon={<ShieldCheck />}
            tone="info"
          >
            <FieldGroup>
              <Field data-invalid={Boolean(formRoleError) || undefined}>
                <FieldLabel htmlFor="user-role-select">Staff Role *</FieldLabel>
                <Select
                  value={formRoleId}
                  onValueChange={(val) => {
                    setFormRoleId(val ?? "");
                    if (formRoleError) setFormRoleError("");
                    const selected = allRoles.find((r) => r.id === val)?.name?.toLowerCase();
                    if (selected !== "region_admin" && selected !== "depot_admin") {
                      setFormRegionId("");
                      setFormDepotId("");
                    } else if (selected === "region_admin") {
                      setFormDepotId("");
                    }
                  }}
                  items={assignableRoles.map((r) => ({
                    label: getRoleLabel(r.name),
                    value: r.id,
                  }))}
                >
                  <SelectTrigger
                    id="user-role-select"
                    className="w-full"
                    aria-invalid={Boolean(formRoleError)}
                  >
                    <SelectValue placeholder="Select staff role..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {assignableRoles.map((r) => (
                        <SelectItem key={r.id} value={r.id}>
                          {getRoleLabel(r.name)}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                <FieldErrorText message={formRoleError} />
              </Field>

              {(requiresRegion || requiresDepot) && (
                <div className="grid grid-cols-2 gap-4">
                  {requiresRegion && (
                    <Field data-invalid={Boolean(formRegionError) || undefined}>
                      <FieldLabel htmlFor="user-region-select">Assigned Region *</FieldLabel>
                      <Select
                        value={formRegionId}
                        onValueChange={(val) => {
                          setFormRegionId(val ?? "");
                          setFormDepotId("");
                          if (formRegionError) setFormRegionError("");
                        }}
                        items={regions.map((r) => ({
                          label: r.name,
                          value: r.id,
                        }))}
                      >
                        <SelectTrigger
                          id="user-region-select"
                          className="w-full"
                          aria-invalid={Boolean(formRegionError)}
                        >
                          <SelectValue placeholder="Select region...">
                            {(val: string | null) => {
                              if (!val) return null;
                              const match = regions.find((r) => r.id === val);
                              return match ? match.name : val;
                            }}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {regions.map((r) => (
                              <SelectItem key={r.id} value={r.id}>
                                {r.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FieldErrorText message={formRegionError} />
                    </Field>
                  )}

                  {requiresDepot && (
                    <Field data-invalid={Boolean(formDepotError) || undefined}>
                      <FieldLabel htmlFor="user-depot-select">Assigned Depot *</FieldLabel>
                      <Select
                        value={formDepotId}
                        onValueChange={(val) => {
                          setFormDepotId(val ?? "");
                          if (formDepotError) setFormDepotError("");
                        }}
                        items={depots.map((d) => ({
                          label: d.name,
                          value: d.id,
                        }))}
                        disabled={!formRegionId || depots.length === 0}
                      >
                        <SelectTrigger
                          id="user-depot-select"
                          className="w-full"
                          aria-invalid={Boolean(formDepotError)}
                        >
                          <SelectValue placeholder="Select depot...">
                            {(val: string | null) => {
                              if (!val) return null;
                              const match = depots.find((d) => d.id === val);
                              return match ? match.name : val;
                            }}
                          </SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {depots.map((d) => (
                              <SelectItem key={d.id} value={d.id}>
                                {d.name}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                      <FieldErrorText message={formDepotError} />
                      {formRegionId && depots.length === 0 && (
                        <Alert variant="warning" className="mt-1.5">
                          <AlertTriangle />
                          <AlertDescription>No depots found in this region</AlertDescription>
                        </Alert>
                      )}
                    </Field>
                  )}
                </div>
              )}
            </FieldGroup>
          </DetailSection>

          <DetailSection
            title="Account Status"
            description="Control platform sign-in access for this staff account."
            icon={<CheckCircle2 />}
            tone="success"
          >
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-muted/40 p-3.5">
              <div className="flex flex-col gap-0.5">
                <FieldLabel htmlFor="user-active-switch">Account Active</FieldLabel>
                <p className="text-xs text-muted-foreground">
                  Allow this staff member to sign in to the platform.
                </p>
              </div>
              <Switch
                id="user-active-switch"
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
        isEmpty={!selectedUser}
        emptyIcon={<Users className="size-5 text-muted-foreground" />}
        emptyTitle="Select a user"
        emptyDescription="Choose a staff account from the left list to inspect their role, assigned territory, credentials, and inherited modules."
        emptyAction={
          canManage ? (
            <Button size="sm" onClick={handleOpenCreate}>
              <Plus data-icon="inline-start" />
              Add User
            </Button>
          ) : undefined
        }
        icon={
          selectedUser ? (
            <Avatar className="size-10 rounded-xl after:rounded-xl">
              <AvatarFallback
                className={cn(
                  "rounded-xl text-sm font-semibold",
                  getAvatarTone(selectedUser.role?.name)
                )}
              >
                {(selectedUser.email || "U").slice(0, 2).toUpperCase()}
              </AvatarFallback>
            </Avatar>
          ) : undefined
        }
        title={selectedUser?.email || "Unknown"}
        subtitle={
          selectedUser
            ? `${activeOrgName} · Registered ${formatDate(selectedUser.created_at)}`
            : undefined
        }
        badges={
          selectedUser && (
            <>
              <Badge variant={getRoleBadgeVariant(selectedUser.role?.name)}>
                <ShieldCheck data-icon="inline-start" />
                {getRoleLabel(selectedUser.role?.name || "User")}
              </Badge>
              <Badge variant={selectedUser.active ? "success" : "secondary"}>
                {selectedUser.active ? "Active" : "Suspended"}
              </Badge>
            </>
          )
        }
        actions={
          selectedUser &&
          canManage && (
            <>
              <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1">
                <span
                  className={cn(
                    "text-xs font-medium select-none",
                    selectedUser.active ? "text-success" : "text-muted-foreground"
                  )}
                >
                  {selectedUser.active ? "Active" : "Suspended"}
                </span>
                <Switch
                  size="sm"
                  tone="success"
                  checked={Boolean(selectedUser.active)}
                  onCheckedChange={() => handleRequestToggleActive(selectedUser)}
                  aria-label={`Toggle active for ${selectedUser.email}`}
                />
              </div>
              <Button
                variant="neutral"
                size="sm"
                onClick={() => handleOpenEdit(selectedUser)}
              >
                <Pencil data-icon="inline-start" />
                Edit
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => handlePromptDelete(selectedUser)}
              >
                <Trash2 data-icon="inline-start" />
                Delete
              </Button>
            </>
          )
        }
      >
        {selectedUser && (
          <>
            <DetailMetricGrid
              items={[
                {
                  label: "Account Status",
                  value: selectedUser.active ? "Active" : "Suspended",
                  caption: selectedUser.active
                    ? "Sign-in permitted"
                    : "Sign-in blocked",
                  icon: <CheckCircle2 />,
                  tone: selectedUser.active ? "success" : "warning",
                },
                {
                  label: "Staff Role",
                  value: getRoleLabel(selectedUser.role?.name || "User"),
                  caption: activeOrgName,
                  icon: <ShieldCheck />,
                  tone: "brand",
                },
                {
                  label: "Territory Scope",
                  value:
                    selectedUser.depot?.name ||
                    selectedUser.region?.name ||
                    "Organization-wide",
                  caption: selectedUser.depot?.name
                    ? `Depot · ${selectedUser.region?.name || "Region"}`
                    : selectedUser.region?.name
                      ? "Regional scope"
                      : "All regions & depots",
                  icon: <Compass />,
                  tone: "info",
                },
                {
                  label: "Registered On",
                  value: formatDate(selectedUser.created_at),
                  caption: "Staff account created",
                  icon: <Calendar />,
                  tone: "neutral",
                },
              ]}
            />

            <DetailSection
              title="Account & Hierarchy"
              description="Staff identity, credentials, and operational assignment."
              icon={<Users />}
              tone="brand"
            >
              <DetailFieldGrid columns={2}>
                <DetailFieldRow
                  label="Email Address"
                  value={selectedUser.email}
                  icon={<Mail />}
                  tone="brand"
                />
                <DetailFieldRow
                  label="Password"
                  icon={<KeyRound />}
                  tone="warning"
                  value={<PasswordViewerCell password={selectedUser.password} />}
                />
                <DetailFieldRow
                  label="Organization"
                  value={activeOrgName}
                  icon={<Building2 />}
                  tone="info"
                />
                <DetailFieldRow
                  label="Assigned Role"
                  icon={<ShieldCheck />}
                  value={
                    <Badge variant={getRoleBadgeVariant(selectedUser.role?.name)}>
                      {getRoleLabel(selectedUser.role?.name || "User")}
                    </Badge>
                  }
                />
                <DetailFieldRow
                  label="Assigned Region"
                  value={selectedUser.region?.name || "Organization-wide"}
                  icon={<Compass />}
                />
                <DetailFieldRow
                  label="Assigned Depot"
                  value={selectedUser.depot?.name || "All Depots"}
                  icon={<Warehouse />}
                />
                <DetailFieldRow
                  label="Registered On"
                  value={formatDate(selectedUser.created_at)}
                  icon={<Calendar />}
                />
              </DetailFieldGrid>
            </DetailSection>

            <DetailSection
              title="Inherited Organization Entitlements"
              description="Modules and route builders inherited from the parent organization."
              icon={<ShieldCheck />}
              tone="info"
            >
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <DetailModuleTile
                  title="PIS"
                  subtitle="Passenger Information"
                  description="LED signboard displays and route builder authoring."
                  icon={<Airplay />}
                  enabled={Boolean(
                    (selectedUser as { PIS?: boolean }).PIS ||
                      selectedUser.v1_routes ||
                      selectedUser.v2_routes
                  )}
                  tone="brand"
                  badge={
                    selectedUser.v1_routes || selectedUser.v2_routes ? (
                      <div className="flex shrink-0 items-center gap-1">
                        {selectedUser.v1_routes && (
                          <Badge variant="warning" className="text-[10px]">
                            <Tag data-icon="inline-start" />
                            V1
                          </Badge>
                        )}
                        {selectedUser.v2_routes && (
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
                  description="GPS stops, audio announcements, and TTS synthesis."
                  icon={<Volume2 />}
                  enabled={Boolean((selectedUser as { PAS?: boolean }).PAS)}
                  tone="info"
                />
                <DetailModuleTile
                  title="ITMS"
                  subtitle="Intelligent Transit"
                  description="Live fleet telemetry, CAN data, and IP cameras."
                  icon={<Cpu />}
                  enabled={Boolean((selectedUser as { ITMS?: boolean }).ITMS)}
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

      {/* Delete User Dialog */}
      <ConfirmAlertDialog
        open={Boolean(deletingUser)}
        onOpenChange={(open) => {
          if (!open) setDeletingUser(null);
        }}
        tone="destructive"
        title="Delete STU User"
        description={
          isLoadingImpact ? (
            <span className="inline-flex items-center gap-2 text-muted-foreground">
              <Spinner />
              Calculating deletion impact...
            </span>
          ) : (
            deleteImpactMsg
          )
        }
        confirmLabel="Delete User"
        loading={isDeleting}
        disabled={isLoadingImpact}
        onConfirm={handleDeleteConfirm}
      />

      {/* Account Suspension / Activation Confirmation Dialog */}
      <ConfirmAlertDialog
        open={Boolean(statusPromptUser)}
        onOpenChange={(open) => {
          if (!open) setStatusPromptUser(null);
        }}
        tone={statusPromptUser?.nextActive ? "default" : "warning"}
        icon={statusPromptUser?.nextActive ? <CheckCircle2 className="size-5" /> : undefined}
        title={
          statusPromptUser?.nextActive ? "Activate User Account" : "Suspend User Account"
        }
        description={
          statusPromptUser?.nextActive ? (
            <>
              Are you sure you want to activate the account for{" "}
              <strong className="text-foreground">{statusPromptUser?.user.email}</strong>?
              This staff member will immediately be allowed to sign in to the platform.
            </>
          ) : (
            <>
              Are you sure you want to suspend the account for{" "}
              <strong className="text-foreground">{statusPromptUser?.user.email}</strong>?
              The user will immediately be blocked from logging into the platform until
              reactivated.
            </>
          )
        }
        confirmLabel={
          statusPromptUser?.nextActive ? "Yes, Activate" : "Yes, Suspend Account"
        }
        loading={isUpdatingStatus}
        onConfirm={handleConfirmStatusToggle}
      />
    </>
  );
}

export default UsersPage;
