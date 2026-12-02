import { useState, useMemo } from "react";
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
import { notify } from "@/core/notifications/notificationService";
import type { ILoggedUser, IRole } from "@/shared/types/user";
import type { IRegion } from "@/shared/types/region";
import type { IDepot } from "@/shared/types/depot";
import { Checkbox } from "@/components/ui/checkbox";
import { PasswordViewerCell } from "@/pages/regularCustomers/components/PasswordViewerCell";
import {
  Card,
  CardHeader,
  CardTitle,
  CardContent,
  CardFooter,
} from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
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
import { EmptyState } from "@/components/common/StateFeedback";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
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
  Check,
  ChevronLeft,
  ChevronRight,
  Radio,
  Sliders,
  Volume2,
  Cpu,
  KeyRound,
} from "lucide-react";

const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]).{8,}$/;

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

  // Dialog States
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [editingUser, setEditingUser] = useState<ILoggedUser | null>(null);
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
  const [formV1, setFormV1] = useState(false);
  const [formV2, setFormV2] = useState(false);
  const [formPIS, setFormPIS] = useState(false);
  const [formPAS, setFormPAS] = useState(false);
  const [formITMS, setFormITMS] = useState(false);
  const [formRouteEngineError, setFormRouteEngineError] = useState("");
  const [formModuleError, setFormModuleError] = useState("");
  const [isCheckingStep, setIsCheckingStep] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const steps = [
    { num: 1, title: "Account Details", icon: KeyRound },
    { num: 2, title: "Transit Modules", icon: Sliders },
  ];

  // Scoped User Query (restricted by users.view scope: global / org / region)
  const userFilters = useMemo(() => {
    const f: Record<string, any> = {};
    if (isSuper) {
      if (selectedOrganization?.id) {
        f.organization_id = selectedOrganization.id;
      }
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

  // Open Create Modal
  const handleOpenCreate = () => {
    setEditingUser(null);
    setCurrentStep(1);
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
    setFormV1(false);
    setFormV2(false);
    setFormPIS(false);
    setFormPAS(false);
    setFormITMS(false);
    setFormRouteEngineError("");
    setFormModuleError("");
    setIsFormOpen(true);
  };

  // Open Edit Modal
  const handleOpenEdit = (userItem: ILoggedUser) => {
    setEditingUser(userItem);
    setCurrentStep(1);
    setFormEmail(userItem.email || "");
    setFormEmailError("");
    setFormPassword(userItem.password || "");
    setFormPasswordError("");
    setShowPassword(false);
    setFormRoleId(userItem.role_id || "");
    setFormRoleError("");
    setFormRegionId(userItem.region_id || "");
    setFormRegionError("");
    setFormDepotId(userItem.depot_id || "");
    setFormDepotError("");
    setFormActive(Boolean(userItem.active));
    const nextPIS = Boolean((userItem as any).PIS) && orgAllowsPIS;
    const nextPAS = Boolean((userItem as any).PAS) && orgAllowsPAS;
    const nextITMS = Boolean((userItem as any).ITMS) && orgAllowsITMS;
    setFormPIS(nextPIS);
    setFormPAS(nextPAS);
    setFormITMS(nextITMS);
    setFormV1(nextPIS && Boolean(userItem.v1_routes) && orgAllowsV1);
    setFormV2(nextPIS && Boolean(userItem.v2_routes) && orgAllowsV2);
    setFormRouteEngineError("");
    setFormModuleError("");
    setIsFormOpen(true);
  };

  // Selected Role inspection
  const selectedRoleName = useMemo(() => {
    const match = allRoles.find((r) => r.id === formRoleId);
    return match?.name?.toLowerCase() || "";
  }, [allRoles, formRoleId]);

  const requiresRegion =
    selectedRoleName === "region_admin" ||
    selectedRoleName === "depot_admin";
  const requiresDepot = selectedRoleName === "depot_admin";

  // Step Navigation
  const handleNext = async () => {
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

    if (!editingUser) {
      if (!formPassword) {
        setFormPasswordError("Password is required.");
        hasError = true;
      } else if (!PASSWORD_REGEX.test(formPassword)) {
        setFormPasswordError(
          "Password must be at least 8 characters and include uppercase, lowercase, number, and a special character."
        );
        hasError = true;
      } else {
        setFormPasswordError("");
      }
    } else {
      if (!formPassword || formPassword.trim().length === 0) {
        setFormPasswordError("Password is required.");
        hasError = true;
      } else if (formPassword !== (editingUser.password || "") && !PASSWORD_REGEX.test(formPassword)) {
        setFormPasswordError(
          "Password must be at least 8 characters and include uppercase, lowercase, number, and a special character."
        );
        hasError = true;
      } else {
        setFormPasswordError("");
      }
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

    // Check email uniqueness & 1:1 hierarchy uniqueness check
    try {
      setIsCheckingStep(true);

      // 1. Check if user already exists
      if (!editingUser) {
        const { data: existingUser } = await supabase
          .from("users")
          .select("id")
          .eq("email", trimmedEmail)
          .maybeSingle();

        if (existingUser) {
          setFormEmailError("A user with this email address already exists.");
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

        return;
      }
    } catch (err: any) {
      console.warn("Step 1 validation check error:", err);
    } finally {
      setIsCheckingStep(false);
    }

    setCurrentStep(2);
  };

  const handleBack = () => {
    setFormRouteEngineError("");
    setFormModuleError("");
    setCurrentStep(1);
  };

  // Form Submit Handler
  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (currentStep === 1) {
      await handleNext();
      return;
    }

    const trimmedEmail = formEmail.trim();

    // Validation: At least one module must be selected
    if (!formPIS && !formPAS && !formITMS) {
      setFormModuleError(
        "At least one intelligent transit module (PIS, PAS, or ITMS) must be enabled."
      );
      return;
    }

    // Validation: If PIS is enabled, at least 1 route engine (V1 or V2) must be selected
    if (formPIS && !formV1 && !formV2) {
      setFormRouteEngineError(
        "At least one route engine (V1 or V2) must be selected when PIS is enabled."
      );
      return;
    }

    try {
      setIsSubmitting(true);

      const clampedPIS = formPIS && orgAllowsPIS;
      const clampedPAS = formPAS && orgAllowsPAS;
      const clampedITMS = formITMS && orgAllowsITMS;
      const clampedV1 = clampedPIS ? formV1 && orgAllowsV1 : false;
      const clampedV2 = clampedPIS ? formV2 && orgAllowsV2 : false;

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
        setIsFormOpen(false);
        setEditingUser(null);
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
        setCurrentStep(1);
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
      setIsFormOpen(false);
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

  return (
    <PageContainer>
      <PageHeader
        title="STU Users"
        count={filteredUsers.length}
        icon={<Users />}
        description={`Manage staff accounts, administrative roles, and depot permissions for ${activeOrgName}.`}
        actions={
          <>
            {canManage && (
              <Button size="sm" onClick={handleOpenCreate}>
                <Plus data-icon="inline-start" />
                Add User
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

      {/* Action Toolbar */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-3.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-1 flex-col items-stretch gap-2.5 sm:max-w-xl sm:flex-row sm:items-center">
          <SearchInput
            containerClassName="flex-1"
            value={searchTerm}
            onChange={setSearchTerm}
            placeholder="Search by email, role, region, depot..."
          />

          <div className="w-full shrink-0 sm:w-[175px]">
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
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      {!activeOrgId ? (
        <EmptyState
          icon={<Building2 className="size-5 text-muted-foreground" />}
          title="No Organization Selected"
          description="Please choose an active organization from the top bar selector to manage its staff accounts."
        />
      ) : isLoading ? (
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
                <Skeleton className="h-5 w-1/2" />
                <Skeleton className="h-4 w-full" />
              </CardContent>
              <CardFooter className="justify-end gap-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-7 w-16" />
              </CardFooter>
            </Card>
          ))}
        </div>
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          icon={<Users className="size-5 text-muted-foreground" />}
          title="No users found"
          description={
            searchTerm || roleFilter !== "all"
              ? `No users match your filters in ${activeOrgName}.`
              : `No staff user accounts have been added to ${activeOrgName} yet.`
          }
          action={
            searchTerm || roleFilter !== "all" ? (
              <Button
                variant="outline"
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
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filteredUsers.map((userItem) => {
            const email = userItem.email || "Unknown";
            const initials = email.slice(0, 2).toUpperCase();
            const roleName = userItem.role?.name || "User";
            const roleLabel = getRoleLabel(roleName);
            const regionName = userItem.region?.name;
            const depotName = userItem.depot?.name;

            return (
              <Card
                key={userItem.id}
                variant="interactive"
                className="flex flex-col justify-between"
              >
                <div className="flex flex-col gap-3">
                  <CardHeader className="pb-0">
                    <div className="flex w-full min-w-0 items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <Avatar className="size-9 shrink-0 rounded-xl after:rounded-xl">
                          <AvatarFallback
                            className={cn(
                              "rounded-xl text-xs font-semibold",
                              getAvatarTone(roleName)
                            )}
                          >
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
                        title={`Click to ${userItem.active ? "suspend" : "activate"}`}
                      >
                        <span
                          className={cn(
                            "text-xs font-medium select-none",
                            userItem.active ? "text-success" : "text-muted-foreground"
                          )}
                        >
                          {userItem.active ? "Active" : "Suspended"}
                        </span>
                        <Switch
                          size="sm"
                          checked={Boolean(userItem.active)}
                          onCheckedChange={() => handleRequestToggleActive(userItem)}
                          aria-label={`Toggle active for ${email}`}
                          className="data-checked:bg-success"
                        />
                      </div>
                    </div>
                  </CardHeader>

                  <CardContent className="space-y-3">
                    <div>
                      <Badge variant={getRoleBadgeVariant(roleName)}>
                        <ShieldCheck data-icon="inline-start" />
                        {roleLabel}
                      </Badge>
                    </div>

                    <div className="flex items-center justify-between border-t border-border/60 pt-2 text-xs">
                      <span className="font-medium text-muted-foreground">Password</span>
                      <PasswordViewerCell password={userItem.password} />
                    </div>

                    {(regionName || depotName) && (
                      <div className="space-y-1.5 border-t border-border/60 pt-2 text-xs text-muted-foreground">
                        {regionName && (
                          <div className="flex items-center gap-1.5">
                            <Compass className="size-3.5 shrink-0 text-primary" />
                            <span
                              className="truncate font-medium text-foreground"
                              title={regionName}
                            >
                              {regionName}
                            </span>
                          </div>
                        )}

                        {depotName && (
                          <div className="flex items-center gap-1.5">
                            <Warehouse className="size-3.5 shrink-0" />
                            <span className="truncate" title={depotName}>
                              {depotName}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {userItem.v1_routes && (
                        <Badge variant="warning">
                          <Tag data-icon="inline-start" />
                          V1 Engine
                        </Badge>
                      )}
                      {userItem.v2_routes && (
                        <Badge variant="default">
                          <Layers data-icon="inline-start" />
                          V2 Engine
                        </Badge>
                      )}
                      {(userItem as { PIS?: boolean }).PIS && (
                        <Badge variant="info">PIS</Badge>
                      )}
                      {(userItem as { PAS?: boolean }).PAS && (
                        <Badge variant="secondary">PAS</Badge>
                      )}
                      {(userItem as { ITMS?: boolean }).ITMS && (
                        <Badge variant="outline">ITMS</Badge>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Calendar className="size-3.5 shrink-0" />
                      <span>Registered {formatDate(userItem.created_at)}</span>
                    </div>
                  </CardContent>
                </div>

                {canManage && (
                  <CardFooter className="justify-end gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenEdit(userItem)}
                    >
                      <Pencil data-icon="inline-start" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handlePromptDelete(userItem)}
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

      {/* Create / Edit User Dialog */}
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
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader className="border-b border-border pb-3">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                {editingUser ? <Pencil className="size-4" /> : <Plus className="size-4" />}
              </div>
              <div>
                <DialogTitle>{editingUser ? "Edit STU User" : "Add STU User"}</DialogTitle>
                <DialogDescription>
                  {editingUser
                    ? "Modify staff credentials, hierarchy terminal, and transit modules."
                    : `Provision a new staff account under ${activeOrgName}.`}
                </DialogDescription>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-3">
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
                        ? "border-primary font-semibold text-primary"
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
                      <span className="font-medium">{step.title}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </DialogHeader>

          <form onSubmit={handleFormSubmit} className="space-y-4">
            {currentStep === 1 && (
              <div className="space-y-4">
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
                  <p className="text-xs text-muted-foreground">
                    {isSuperAdmin(loggedInUser)
                      ? "Super Admins can provision Organization Admins, Region Admins, and Depot Admins."
                      : "Organization Admins can provision Region Admins and Depot Admins for this tenant."}
                  </p>
                </Field>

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

                <div className="flex items-center justify-between rounded-lg border border-border p-3">
                  <div className="space-y-0.5">
                    <FieldLabel htmlFor="user-active-switch">Account Status</FieldLabel>
                    <p className="text-xs text-muted-foreground">
                      Allow this staff member to sign in to the platform.
                    </p>
                  </div>
                  <Switch
                    id="user-active-switch"
                    checked={formActive}
                    onCheckedChange={setFormActive}
                    className="data-checked:bg-success"
                  />
                </div>
              </div>
            )}

            {currentStep === 2 && (
              <div className="space-y-4">
                <div>
                  <span className="block text-sm font-semibold text-foreground">
                    Intelligent Transit Modules
                  </span>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Enable onboard hardware systems, telematics, and announcement technologies.
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label
                    className={cn(
                      "flex flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                      !orgAllowsPIS
                        ? "cursor-not-allowed border-border bg-muted/30 opacity-50"
                        : formPIS
                          ? "cursor-pointer border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "cursor-pointer border-border bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Radio className="size-4 shrink-0 text-info" />
                        <span>PIS Displays</span>
                      </div>
                      <Checkbox
                        checked={formPIS}
                        disabled={!orgAllowsPIS}
                        onCheckedChange={(checked) => {
                          if (!orgAllowsPIS) return;
                          setFormPIS(Boolean(checked));
                          setFormRouteEngineError("");
                          if (formModuleError) setFormModuleError("");
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {orgAllowsPIS
                        ? "Passenger Information System & destination LED signs"
                        : "Not enabled on this organization"}
                    </p>
                  </label>

                  <label
                    className={cn(
                      "flex flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                      !orgAllowsPAS
                        ? "cursor-not-allowed border-border bg-muted/30 opacity-50"
                        : formPAS
                          ? "cursor-pointer border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "cursor-pointer border-border bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Volume2 className="size-4 shrink-0 text-primary" />
                        <span>PAS Audio</span>
                      </div>
                      <Checkbox
                        checked={formPAS}
                        disabled={!orgAllowsPAS}
                        onCheckedChange={(checked) => {
                          if (!orgAllowsPAS) return;
                          setFormPAS(Boolean(checked));
                          if (formModuleError) setFormModuleError("");
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {orgAllowsPAS
                        ? "Synthesized speech announcements & stop arrival chimes"
                        : "Not enabled on this organization"}
                    </p>
                  </label>

                  <label
                    className={cn(
                      "flex flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                      !orgAllowsITMS
                        ? "cursor-not-allowed border-border bg-muted/30 opacity-50"
                        : formITMS
                          ? "cursor-pointer border-primary bg-primary/5 ring-1 ring-primary/20"
                          : "cursor-pointer border-border bg-card hover:bg-muted/40"
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                        <Cpu className="size-4 shrink-0 text-info" />
                        <span>ITMS Telematics</span>
                      </div>
                      <Checkbox
                        checked={formITMS}
                        disabled={!orgAllowsITMS}
                        onCheckedChange={(checked) => {
                          if (!orgAllowsITMS) return;
                          setFormITMS(Boolean(checked));
                          if (formModuleError) setFormModuleError("");
                        }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      {orgAllowsITMS
                        ? "Real-time GPS telemetry & schedule compliance tracking"
                        : "Not enabled on this organization"}
                    </p>
                  </label>
                </div>

                <FieldErrorText message={formModuleError} />

                {formPIS && (
                  <div className="space-y-3 border-t border-border pt-3">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-foreground">
                          Allowed Route Engines
                        </span>
                        <Badge variant="outline">PIS Sub-Features</Badge>
                      </div>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Select supported route format engines for LED destination boards (select V1, V2, or both).
                      </p>
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label
                        className={cn(
                          "flex flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                          !orgAllowsV2
                            ? "cursor-not-allowed border-border bg-muted/30 opacity-50"
                            : formV2
                              ? "cursor-pointer border-success/60 bg-success/5 ring-1 ring-success/20"
                              : formRouteEngineError
                                ? "cursor-pointer border-destructive/60 bg-destructive/5"
                                : "cursor-pointer border-border bg-card hover:bg-muted/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <Sliders className="size-4 shrink-0 text-success" />
                            <span>V2 Route Engine (Modern)</span>
                          </div>
                          <Checkbox
                            checked={formV2}
                            disabled={!orgAllowsV2}
                            onCheckedChange={(checked) => {
                              if (!orgAllowsV2) return;
                              const nextV2 = Boolean(checked);
                              setFormV2(nextV2);
                              if (nextV2 || formV1) {
                                setFormRouteEngineError("");
                              } else {
                                setFormRouteEngineError(
                                  "At least one route format engine (V1 or V2) must be selected when PIS is enabled."
                                );
                              }
                            }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {orgAllowsV2
                            ? "Multi-slide bilingual layouts & split-screen Unicode Kannada"
                            : "Not enabled on this organization"}
                        </p>
                      </label>

                      <label
                        className={cn(
                          "flex flex-col justify-between rounded-lg border p-3 transition-colors select-none",
                          !orgAllowsV1
                            ? "cursor-not-allowed border-border bg-muted/30 opacity-50"
                            : formV1
                              ? "cursor-pointer border-warning/60 bg-warning/5 ring-1 ring-warning/20"
                              : formRouteEngineError
                                ? "cursor-pointer border-destructive/60 bg-destructive/5"
                                : "cursor-pointer border-border bg-card hover:bg-muted/40"
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                            <Tag className="size-4 shrink-0 text-warning" />
                            <span>V1 Route Engine (Legacy)</span>
                          </div>
                          <Checkbox
                            checked={formV1}
                            disabled={!orgAllowsV1}
                            onCheckedChange={(checked) => {
                              if (!orgAllowsV1) return;
                              const nextV1 = Boolean(checked);
                              setFormV1(nextV1);
                              if (nextV1 || formV2) {
                                setFormRouteEngineError("");
                              } else {
                                setFormRouteEngineError(
                                  "At least one route format engine (V1 or V2) must be selected when PIS is enabled."
                                );
                              }
                            }}
                          />
                        </div>
                        <p className="mt-2 text-xs text-muted-foreground">
                          {orgAllowsV1
                            ? "Single destination scroll binary format (Firmware 1.x)"
                            : "Not enabled on this organization"}
                        </p>
                      </label>
                    </div>

                    <FieldErrorText message={formRouteEngineError} />
                  </div>
                )}
              </div>
            )}

            {currentStep === 1 ? (
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setIsFormOpen(false)}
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
                      <span>Continue</span>
                      <ChevronRight data-icon="inline-end" />
                    </>
                  )}
                </Button>
              </DialogFooter>
            ) : (
              <DialogFooter className="sm:items-center sm:justify-between">
                <Button
                  type="button"
                  variant="outline"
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
                    <span>{editingUser ? "Save Changes" : "Create User"}</span>
                  )}
                </Button>
              </DialogFooter>
            )}
          </form>
        </DialogContent>
      </Dialog>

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
    </PageContainer>
  );
}

export default UsersPage;
