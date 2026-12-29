import { useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { cn } from "cn";
import { useAccess } from "@/core/access/useAccess";
import {
  APP_NAVIGATION_REGISTRY,
  PERMISSIONS,
  PERMISSION_CATALOG,
  FEATURE_CATALOG,
} from "@/core/access/registry";
import {
  fetchRoleAccessMatrix,
  upsertRolePermission,
  updateRoleDefaultRoute,
  fetchOrganizationFeatures,
  upsertOrganizationFeature,
  updateOrganizationTheme,
  fetchUserFeatureOverrides,
  upsertUserFeatureOverride,
} from "@/core/access/accessService";
import { supabase } from "@/integrations/supabase/client";
import { THEME_REGISTRY } from "@/lib/theme/theme.registry";
import { isValidThemeId } from "@/lib/theme/theme.storage";
import { getThemeDefinition } from "@/lib/theme/theme.utils";
import type { ThemeId } from "@/lib/theme/theme.types";
import { refreshCurrentAccessProfile } from "@/core/auth/authService";
import { useOrganizations } from "@/features/organizations";
import { getRoleLabel, normalizeRoleSlug } from "@/config/constants/roles";
import { notify } from "@/core/notifications/notificationService";
import type { AccessScope, FeatureKey, PermissionKey } from "@/core/access/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectGroup,
  SelectItem,
} from "@/components/ui/select";
import { SearchInput } from "@/components/common/SearchInput";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
import {
  DetailSection,
  DetailWorkspacePanel,
  MasterDetailLayout,
  MasterListItem,
  MasterListPanel,
} from "@/components/master-detail";
import { MaintenanceControlPanel } from "@/components/maintenance/MaintenanceControlPanel";
import { useMaintenance } from "@/core/maintenance/useMaintenance";
import { AgencyBrandingSection } from "@/components/branding/AgencyBrandingSection";
import { PasAnnouncementDistancesPanel } from "@/components/access/PasAnnouncementDistancesPanel";
import {
  ShieldCheck,
  Building2,
  Sliders,
  RefreshCw,
  Database,
  Lock,
  Wrench,
  Airplay,
  Volume2,
  Type,
  LayoutDashboard,
  Users,
  Box,
  Warehouse,
  Bus,
  MapPin,
  Route as RouteIcon,
  Settings,
  Palette,
  RotateCcw,
  Home,
} from "lucide-react";

const FEATURE_CATEGORIES: Array<{
  id: string;
  title: string;
  description: string;
  parentModule?: FeatureKey;
  keys: FeatureKey[];
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: "core-modules",
    title: "Core Transit Modules & Route Builder",
    description: "Primary platform modules, analytics dashboard, route assignments, and the V2 Route Builder shared across PIS, PAS, and ITMS.",
    keys: ["PIS", "PAS", "ITMS", "v2_routes", "route_assignments", "dashboard"],
    icon: Sliders,
  },
  {
    id: "pis-features",
    title: "PIS — Displays & Legacy Transfer",
    description: "Legacy V1 route builder and signboard Wi-Fi transfer capabilities under PIS.",
    parentModule: "PIS",
    keys: ["v1_routes", "wifi_transfer"],
    icon: Airplay,
  },
  {
    id: "pas-features",
    title: "PAS — Audio & Announcements",
    description: "Premade audio libraries, Edge-TTS synthesis, stop simulation, bus kiosk, and announcement distance rules under PAS.",
    parentModule: "PAS",
    keys: ["premade_audios", "tts_studio", "stop_simulator", "bus_kiosk", "pas_announcement_distances"],
    icon: Volume2,
  },
  {
    id: "itms-features",
    title: "ITMS — Live Telemetry & Video",
    description: "Real-time vehicle GPS map, CAN bus telemetry inspector, and live camera stream playback under ITMS.",
    parentModule: "ITMS",
    keys: ["itms_live_telemetry"],
    icon: Bus,
  },
  {
    id: "system-tools",
    title: "System, OTA & Display Configuration",
    description: "Specialized hardware OTA updates, display font configuration, and bulk import tools.",
    keys: ["wifi_ota_update", "font_configuration", "excel_import"],
    icon: Type,
  },
];

const SCOPE_OPTIONS: { value: AccessScope; label: string }[] = [
  { value: "global", label: "Global" },
  { value: "org", label: "Organization" },
  { value: "region", label: "Region" },
  { value: "depot", label: "Depot" },
  { value: "own", label: "Own Only" },
  { value: "none", label: "None" },
];

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string") {
    return error.message;
  }
  return fallback;
}

type RegularCustomerAccessRecord = {
  id: string;
  email: string | null;
  customer_type: string | null;
  active: boolean | null;
  PIS: boolean | null;
  PAS: boolean | null;
  ITMS: boolean | null;
  v1_routes: boolean | null;
  v2_routes: boolean | null;
  organization_id: string | null;
  role: { name: string } | null;
};

const PERMISSION_CATEGORY_META: Record<
  string,
  {
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  overview: {
    title: "Overview & Analytics",
    description: "Dashboard and tenant telemetry access.",
    icon: LayoutDashboard,
  },
  organization: {
    title: "Organization Management",
    description: "STU organization provisioning and global tenant switching.",
    icon: Building2,
  },
  regular_customer: {
    title: "Regular Customers",
    description: "Standalone individual transit customer management.",
    icon: Users,
  },
  region: {
    title: "Regions",
    description: "Administrative operating regions within an organization.",
    icon: Box,
  },
  depot: {
    title: "Depots",
    description: "Terminal depot facilities under operating regions.",
    icon: Warehouse,
  },
  bus: {
    title: "Bus Registry",
    description: "Depot-scoped bus fleet and camera IP registry.",
    icon: Bus,
  },
  user: {
    title: "User Management",
    description: "Staff user account provisioning and role assignments.",
    icon: Users,
  },
  stop: {
    title: "Bus Stops & Stop Audio",
    description: "Stop directory and Edge-TTS stop announcement triggers.",
    icon: MapPin,
  },
  audio: {
    title: "Audio Studio Libraries",
    description: "Premade audios and waypoint stage announcement clips.",
    icon: Volume2,
  },
  route: {
    title: "Routes & Display Engines",
    description: "V1/V2 route builders, Wi-Fi transfer, and route configuration.",
    icon: RouteIcon,
  },
  system: {
    title: "System & Registry",
    description: "Roles matrix, font configuration, settings, and utilities.",
    icon: Settings,
  },
};

export function AccessRegistryPage() {
  const { can, isSuperAdmin } = useAccess();
  const {
    isGlobalMaintenance,
    activePageCount,
    refetch: refetchMaintenance,
  } = useMaintenance();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");
  const [selectedRegularUserId, setSelectedRegularUserId] = useState<string>("");
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [rolePermSearch, setRolePermSearch] = useState<string>("");
  const [masterSearch, setMasterSearch] = useState<string>("");
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const requestedTab = searchParams.get("tab");
  const activeTab =
    requestedTab === "maintenance" && isSuperAdmin
      ? "maintenance"
      : requestedTab === "pas-distances" && isSuperAdmin
        ? "pas-distances"
        : requestedTab === "org-features"
          ? "org-features"
          : requestedTab === "regular-features"
            ? "regular-features"
            : "roles";

  const { organizations = [], isLoading: isOrgsLoading } = useOrganizations();

  const effectiveOrgId = selectedOrgId || organizations[0]?.id || "";
  const activeOrg = useMemo(
    () => organizations.find((o) => o.id === effectiveOrgId) || null,
    [organizations, effectiveOrgId]
  );

  const {
    data: regularCustomers = [],
    isLoading: isRegularCustomersLoading,
  } = useQuery({
    queryKey: ["access-registry-regular-customers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("users")
        .select("id, email, customer_type, active, PIS, PAS, ITMS, v1_routes, v2_routes, organization_id, role:roles(name)")
        .or("customer_type.eq.regular,organization_id.is.null")
        .order("email", { ascending: true });
      if (error) throw error;
      return ((data || []) as unknown as RegularCustomerAccessRecord[]).filter((u) => {
        const slug = normalizeRoleSlug(u.role?.name);
        return slug !== "master" && (u.customer_type === "regular" || slug === "user" || !u.organization_id);
      });
    },
    enabled: can(PERMISSIONS.ROLES_VIEW),
  });

  const effectiveRegularUserId =
    selectedRegularUserId || regularCustomers[0]?.id || "";
  const activeRegularCustomer = useMemo(
    () => regularCustomers.find((u) => u.id === effectiveRegularUserId) || null,
    [regularCustomers, effectiveRegularUserId]
  );

  const {
    data: matrixData,
    isLoading: isMatrixLoading,
    refetch: refetchMatrix,
  } = useQuery({
    queryKey: ["access-registry-matrix"],
    queryFn: fetchRoleAccessMatrix,
    enabled: can(PERMISSIONS.ROLES_VIEW),
  });

  const {
    data: orgFeaturesData,
    isLoading: isOrgFeaturesLoading,
    refetch: refetchOrgFeatures,
  } = useQuery({
    queryKey: ["access-registry-org-features", effectiveOrgId],
    queryFn: () => fetchOrganizationFeatures(effectiveOrgId),
    enabled: Boolean(effectiveOrgId) && can(PERMISSIONS.ROLES_VIEW),
  });

  const {
    data: regularFeaturesData,
    isLoading: isRegularFeaturesLoading,
  } = useQuery({
    queryKey: ["access-registry-regular-features", effectiveRegularUserId],
    queryFn: () => fetchUserFeatureOverrides(effectiveRegularUserId),
    enabled: Boolean(effectiveRegularUserId) && can(PERMISSIONS.ROLES_VIEW),
  });

  const rolePermMutation = useMutation({
    mutationFn: upsertRolePermission,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["access-registry-matrix"] });
      void refreshCurrentAccessProfile();
      notify.success("Role permission updated in Supabase");
    },
    onError: (err: unknown) => {
      notify.error(errorMessage(err, "Failed to update role permission"));
    },
  });

  const roleDefaultRouteMutation = useMutation({
    mutationFn: updateRoleDefaultRoute,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["access-registry-matrix"] });
      void refreshCurrentAccessProfile();
      const matchedNav = APP_NAVIGATION_REGISTRY.find(
        (item) => item.fullPath === variables.defaultRoute
      );
      notify.success(
        "Default landing page updated",
        matchedNav ? `${matchedNav.title} (${matchedNav.fullPath})` : variables.defaultRoute
      );
    },
    onError: (err: unknown) => {
      notify.error(errorMessage(err, "Failed to update default landing page"));
    },
  });

  const orgFeatureMutation = useMutation({
    mutationFn: async (params: {
      organizationId: string;
      featureKey: string;
      enabled: boolean;
    }) => {
      await upsertOrganizationFeature(params);

      // When enabling a parent module (e.g., PAS or PIS), ensure default child features
      // are also enabled so dependent pages (e.g., Premade Audios, V2 Routes) unlock cleanly.
      if (params.enabled && (params.featureKey === "PAS" || params.featureKey === "PIS")) {
        const childDefaults = (Object.keys(FEATURE_CATALOG) as FeatureKey[]).filter(
          (k) =>
            FEATURE_CATALOG[k].parentModule === params.featureKey &&
            FEATURE_CATALOG[k].defaultForOrg
        );
        await Promise.all(
          childDefaults.map((childKey) =>
            upsertOrganizationFeature({
              organizationId: params.organizationId,
              featureKey: childKey,
              enabled: true,
            })
          )
        );
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["access-registry-org-features", effectiveOrgId],
      });
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      void refreshCurrentAccessProfile();
      notify.success("Organization feature toggle updated");
    },
    onError: (err: unknown) => {
      notify.error(errorMessage(err, "Failed to update organization feature"));
    },
  });

  const regularFeatureMutation = useMutation({
    mutationFn: async (params: {
      userId: string;
      featureKey: string;
      enabled: boolean;
    }) => {
      await upsertUserFeatureOverride(params);

      if (params.enabled && (params.featureKey === "PAS" || params.featureKey === "PIS")) {
        const childDefaults = (Object.keys(FEATURE_CATALOG) as FeatureKey[]).filter(
          (k) =>
            FEATURE_CATALOG[k].parentModule === params.featureKey &&
            FEATURE_CATALOG[k].defaultForRegular
        );
        await Promise.all(
          childDefaults.map((childKey) =>
            upsertUserFeatureOverride({
              userId: params.userId,
              featureKey: childKey,
              enabled: true,
            })
          )
        );
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["access-registry-regular-features", effectiveRegularUserId],
      });
      queryClient.invalidateQueries({
        queryKey: ["access-registry-regular-customers"],
      });
      queryClient.invalidateQueries({ queryKey: ["users"] });
      void refreshCurrentAccessProfile();
      notify.success("Regular customer feature toggle updated");
    },
    onError: (err: unknown) => {
      notify.error(errorMessage(err, "Failed to update regular customer feature"));
    },
  });

  const orgThemeMutation = useMutation({
    mutationFn: updateOrganizationTheme,
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      void refreshCurrentAccessProfile();
      const label = variables.themeId
        ? getThemeDefinition(variables.themeId).name
        : "Platform Default";
      notify.success(`Organization theme set to ${label}`);
    },
    onError: (err: unknown) => {
      const msg =
        err instanceof Error ? err.message : "Failed to update organization theme";
      notify.error(msg);
    },
  });

  const activeRoles = useMemo(() => {
    const list = matrixData?.roles || [];
    return list.filter((r) => Boolean(normalizeRoleSlug(r.name)));
  }, [matrixData?.roles]);

  const effectiveRole = useMemo(() => {
    if (selectedRoleId) {
      const matched = activeRoles.find((r) => r.id === selectedRoleId);
      if (matched) return matched;
    }
    return (
      activeRoles.find((r) => normalizeRoleSlug(r.name) === "organization_admin") ||
      activeRoles[0] ||
      null
    );
  }, [activeRoles, selectedRoleId]);

  const rolePermLookup = useMemo(() => {
    const map = new Map<string, { enabled: boolean; scope: AccessScope }>();
    (matrixData?.rolePermissions || []).forEach((rp) => {
      map.set(`${rp.role_id}:${rp.permission_key}`, {
        enabled: rp.enabled,
        scope: rp.scope,
      });
    });
    return map;
  }, [matrixData?.rolePermissions]);

  const permissionGroups = useMemo(() => {
    const groups = new Map<string, (typeof PERMISSION_CATALOG)[PermissionKey][]>();
    Object.values(PERMISSION_CATALOG).forEach((def) => {
      const list = groups.get(def.category) || [];
      list.push(def);
      groups.set(def.category, list);
    });
    return Array.from(groups.entries());
  }, []);

  const orgFeatureMap = useMemo(() => {
    const map = new Map<string, boolean>();
    if (orgFeaturesData?.migrated) {
      orgFeaturesData.features.forEach((f) => map.set(f.feature_key, f.enabled));
    } else if (activeOrg) {
      map.set("PIS", Boolean(activeOrg.PIS));
      map.set("PAS", Boolean(activeOrg.PAS));
      map.set("ITMS", Boolean(activeOrg.ITMS));
      map.set("v1_routes", Boolean(activeOrg.v1_routes));
      map.set("v2_routes", activeOrg.v2_routes ?? true);
      map.set("wifi_transfer", Boolean(activeOrg.PIS));
      map.set("tts_studio", Boolean(activeOrg.PAS));
      map.set("stop_simulator", Boolean(activeOrg.PAS));
      map.set("premade_audios", Boolean(activeOrg.PAS));
      map.set("bus_kiosk", Boolean(activeOrg.PAS));
      map.set("itms_live_telemetry", Boolean(activeOrg.ITMS));
      map.set("dashboard", true);
      map.set("route_assignments", true);
      map.set("wifi_ota_update", true);
      map.set("font_configuration", false);
      map.set("excel_import", false);
    }
    return map;
  }, [orgFeaturesData, activeOrg]);

  const isMigrated = matrixData?.migrated ?? false;

  const regularFeatureMap = useMemo(() => {
    const map = new Map<string, boolean>();
    if (activeRegularCustomer) {
      map.set("PIS", activeRegularCustomer.PIS ?? true);
      map.set("PAS", Boolean(activeRegularCustomer.PAS));
      map.set("ITMS", Boolean(activeRegularCustomer.ITMS));
      map.set("v1_routes", Boolean(activeRegularCustomer.v1_routes));
      map.set("v2_routes", activeRegularCustomer.v2_routes ?? true);
      map.set("wifi_transfer", activeRegularCustomer.PIS ?? true);
      map.set("tts_studio", Boolean(activeRegularCustomer.PAS));
      map.set("stop_simulator", Boolean(activeRegularCustomer.PAS));
      map.set("premade_audios", Boolean(activeRegularCustomer.PAS));
      map.set("bus_kiosk", Boolean(activeRegularCustomer.PAS));
      map.set("itms_live_telemetry", Boolean(activeRegularCustomer.ITMS));
      map.set("dashboard", false);
      map.set("route_assignments", true);
      map.set("wifi_ota_update", true);
      map.set("font_configuration", false);
      map.set("excel_import", false);
    }
    if (regularFeaturesData?.migrated) {
      regularFeaturesData.features.forEach((f) => map.set(f.feature_key, f.enabled));
    }
    return map;
  }, [regularFeaturesData, activeRegularCustomer]);

  const renderFeatureCategories = ({
    featureMap,
    targetLabel,
    disabled,
    onToggle,
  }: {
    featureMap: Map<string, boolean>;
    targetLabel: string;
    disabled: boolean;
    onToggle: (featureKey: string, enabled: boolean) => void;
  }) =>
    FEATURE_CATEGORIES.map((category) => {
      const CategoryIcon = category.icon;
      const parentEnabled =
        !category.parentModule || (featureMap.get(category.parentModule) ?? false);
      const items = category.keys.map((k) => FEATURE_CATALOG[k]).filter(Boolean);
      const enabledCount = items.filter(
        (def) =>
          (featureMap.get(def.key) ?? false) &&
          (!def.parentModule || (featureMap.get(def.parentModule) ?? false))
      ).length;

      return (
        <DetailSection
          key={category.id}
          title={category.title}
          description={category.description}
          icon={<CategoryIcon />}
          tone={
            category.parentModule === "PAS"
              ? "info"
              : category.parentModule === "ITMS"
                ? "warning"
                : category.id === "system-tools"
                  ? "neutral"
                  : "brand"
          }
          actions={
            <div className="flex items-center gap-1.5">
              {category.parentModule && !parentEnabled && (
                <Badge variant="warning">Requires {category.parentModule}</Badge>
              )}
              <Badge variant="secondary" className="font-mono tabular-nums">
                {enabledCount} / {items.length} enabled
              </Badge>
            </div>
          }
        >
          <div className="grid grid-cols-2 gap-3">
            {items.map((def) => {
              const enabled = featureMap.get(def.key) ?? false;
              const parentOk =
                def.key === "v2_routes"
                  ? Boolean(
                      featureMap.get("PIS") ||
                        featureMap.get("PAS") ||
                        featureMap.get("ITMS")
                    )
                  : !def.parentModule || (featureMap.get(def.parentModule) ?? false);
              const isActive = enabled && parentOk;

              return (
                <div
                  key={def.key}
                  className={cn(
                    "flex items-start justify-between gap-3 rounded-xl border p-3.5 transition-colors",
                    isActive
                      ? "border-brand-border/75 bg-surface-tinted"
                      : !parentOk
                        ? "border-border bg-surface-sunken/60 opacity-75"
                        : "border-border bg-card hover:border-brand-border/60"
                  )}
                >
                  <div className="flex min-w-0 flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground">
                        {def.label}
                      </span>
                      {def.parentModule && (
                        <Badge variant={parentOk ? "brand" : "outline"}>
                          {def.parentModule}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs leading-snug text-muted-foreground">
                      {def.description}
                    </p>
                    <code className="block font-mono text-xs text-muted-foreground">
                      {def.key}
                    </code>
                  </div>
                  <Switch
                    checked={isActive}
                    aria-label={`Toggle ${def.label} for ${targetLabel}`}
                    disabled={disabled || !parentOk}
                    onCheckedChange={(checked) => onToggle(def.key, checked)}
                  />
                </div>
              );
            })}
          </div>
        </DetailSection>
      );
    });

  if (!can(PERMISSIONS.ROLES_VIEW) && !isSuperAdmin) {
    return (
      <div className="flex h-full items-center justify-center p-8">
        <AccessRestrictedState description="The App Access Central Registry is strictly restricted to Super Administrators." />
      </div>
    );
  }

  const canEditRegistry = can(PERMISSIONS.ROLES_MANAGE) || isSuperAdmin;

  const sectionOptions = [
    { value: "roles", label: "Role Access Matrix" },
    { value: "org-features", label: "Organization Features" },
    { value: "regular-features", label: "Regular Customers" },
    ...(isSuperAdmin
      ? [
          { value: "pas-distances", label: "PAS Distances" },
          { value: "maintenance", label: "Maintenance Mode" },
        ]
      : []),
  ];

  const handleSectionChange = (nextTab: string | null) => {
    if (!nextTab) return;
    setMasterSearch("");
    setSearchParams(nextTab === "roles" ? {} : { tab: nextTab });
  };

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true);
      await Promise.all([
        refetchMatrix(),
        ...(effectiveOrgId ? [refetchOrgFeatures()] : []),
        ...(isSuperAdmin ? [refetchMaintenance()] : []),
      ]);
      notify.info("Access registry refreshed");
    } finally {
      setIsRefreshing(false);
    }
  };

  const searchLower = masterSearch.trim().toLowerCase();

  const filteredRoles = activeRoles.filter((role) => {
    if (!searchLower) return true;
    return (
      getRoleLabel(role.name).toLowerCase().includes(searchLower) ||
      role.name.toLowerCase().includes(searchLower)
    );
  });

  const filteredOrgs = organizations.filter((org) => {
    if (!searchLower) return true;
    return (
      org.name.toLowerCase().includes(searchLower) ||
      (org.email || "").toLowerCase().includes(searchLower)
    );
  });

  const filteredRegularCustomers = regularCustomers.filter((customer) => {
    if (!searchLower) return true;
    return (customer.email || "").toLowerCase().includes(searchLower);
  });

  const isSystemTab =
    activeTab === "pas-distances" || activeTab === "maintenance";

  const totalPermissionCount = Object.keys(PERMISSION_CATALOG).length;

  const getEnabledPermissionCount = (roleId: string, roleName: string) => {
    const canonical = normalizeRoleSlug(roleName);
    if (canonical === "master") return totalPermissionCount;
    return Object.values(PERMISSION_CATALOG).filter((def) => {
      const dbEntry = rolePermLookup.get(`${roleId}:${def.key}`);
      const defaultScope = canonical ? def.defaultRoles[canonical] : undefined;
      return dbEntry
        ? dbEntry.enabled && dbEntry.scope !== "none"
        : Boolean(defaultScope && defaultScope !== "none");
    }).length;
  };

  const masterCount =
    activeTab === "roles"
      ? filteredRoles.length
      : activeTab === "org-features"
        ? filteredOrgs.length
        : activeTab === "regular-features"
          ? filteredRegularCustomers.length
          : 2;

  const masterIsLoading =
    activeTab === "roles"
      ? isMatrixLoading
      : activeTab === "org-features"
        ? isOrgsLoading
        : activeTab === "regular-features"
          ? isRegularCustomersLoading
          : false;

  const masterIsEmpty =
    activeTab === "roles"
      ? filteredRoles.length === 0
      : activeTab === "org-features"
        ? filteredOrgs.length === 0
        : activeTab === "regular-features"
          ? filteredRegularCustomers.length === 0
          : false;

  const masterPanel = (
    <MasterListPanel
      title="Access Registry"
      icon={<ShieldCheck />}
      count={masterCount}
      badge={
        <Badge
          variant={isMigrated ? "success" : "warning"}
          className="text-[10px]"
        >
          {isMigrated ? "Synced" : "Fallback"}
        </Badge>
      }
      searchValue={isSystemTab ? undefined : masterSearch}
      onSearchChange={isSystemTab ? undefined : setMasterSearch}
      searchPlaceholder={
        activeTab === "roles"
          ? "Search roles..."
          : activeTab === "org-features"
            ? "Search organizations..."
            : "Search regular customers..."
      }
      filters={
        <Select
          value={activeTab}
          onValueChange={handleSectionChange}
          items={sectionOptions}
        >
          <SelectTrigger aria-label="Select registry section" className="w-full">
            <SelectValue placeholder="Select section..." />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {sectionOptions.map((opt) => (
                <SelectItem key={opt.value} value={opt.value}>
                  {opt.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      }
      headerActions={
        <Button
          variant="secondary"
          size="icon-sm"
          onClick={handleRefresh}
          disabled={isRefreshing}
          aria-label="Refresh access registry"
          title="Refresh Matrix"
        >
          <RefreshCw className={cn(isRefreshing && "animate-spin")} />
        </Button>
      }
      isLoading={masterIsLoading}
      isEmpty={masterIsEmpty}
      emptyIcon={<ShieldCheck className="size-5 text-muted-foreground" />}
      emptyTitle={
        activeTab === "roles"
          ? "No roles found"
          : activeTab === "org-features"
            ? "No organizations found"
            : "No regular customers found"
      }
      emptyDescription={
        masterSearch
          ? `No entries match "${masterSearch}".`
          : "No records available in this registry section."
      }
    >
      {activeTab === "roles" &&
        filteredRoles.map((role) => {
          const canonical = normalizeRoleSlug(role.name);
          const isMasterRole = canonical === "master";
          const enabledCount = getEnabledPermissionCount(role.id, role.name);
          const fallbackDefault =
            canonical === "user"
              ? "/home/regular-routes"
              : canonical === "depot_admin"
                ? "/home/routes"
                : "/home/dashboard";
          const landingRoute = role.default_route || fallbackDefault;

          return (
            <MasterListItem
              key={role.id}
              selected={effectiveRole?.id === role.id}
              onSelect={() => setSelectedRoleId(role.id)}
              leading={
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground">
                  <ShieldCheck className="size-4" />
                </span>
              }
              title={getRoleLabel(role.name)}
              subtitle={<span className="font-mono">{landingRoute}</span>}
              trailing={
                <Badge
                  variant={isMasterRole ? "brand" : "secondary"}
                  className="font-mono text-[10px] tabular-nums"
                >
                  {enabledCount}/{totalPermissionCount}
                </Badge>
              }
              meta={
                isMasterRole ? (
                  <Badge variant="outline" className="text-[10px]">
                    <Lock data-icon="inline-start" />
                    Global Bypass
                  </Badge>
                ) : undefined
              }
            />
          );
        })}

      {activeTab === "org-features" &&
        filteredOrgs.map((org) => {
          const themeLabel = isValidThemeId(org.default_theme)
            ? getThemeDefinition(org.default_theme).shortName
            : "Default Theme";
          return (
            <MasterListItem
              key={org.id}
              selected={effectiveOrgId === org.id}
              onSelect={() => setSelectedOrgId(org.id)}
              inactive={!org.active}
              leading={
                <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                  <AvatarFallback className="rounded-lg border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                    {org.name.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              }
              title={org.name}
              subtitle={themeLabel}
              trailing={
                <Badge
                  variant={org.active ? "success" : "secondary"}
                  className="text-[10px]"
                >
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
          );
        })}

      {activeTab === "regular-features" &&
        filteredRegularCustomers.map((customer) => {
          const email = customer.email || "Unknown";
          return (
            <MasterListItem
              key={customer.id}
              selected={effectiveRegularUserId === customer.id}
              onSelect={() => setSelectedRegularUserId(customer.id)}
              inactive={customer.active === false}
              leading={
                <Avatar className="size-8 shrink-0 rounded-lg after:rounded-lg">
                  <AvatarFallback className="rounded-lg border border-brand-border/70 bg-brand-subtle text-xs font-semibold text-brand-subtle-foreground">
                    {email.slice(0, 2).toUpperCase()}
                  </AvatarFallback>
                </Avatar>
              }
              title={email}
              subtitle="Standalone Customer"
              trailing={
                <Badge
                  variant={customer.active ? "success" : "secondary"}
                  className="text-[10px]"
                >
                  {customer.active ? "Active" : "Suspended"}
                </Badge>
              }
              meta={
                <>
                  {customer.PIS && (
                    <Badge variant="brand" className="text-[10px]">
                      PIS
                    </Badge>
                  )}
                  {customer.PAS && (
                    <Badge variant="info" className="text-[10px]">
                      PAS
                    </Badge>
                  )}
                  {customer.ITMS && (
                    <Badge variant="outline" className="text-[10px]">
                      ITMS
                    </Badge>
                  )}
                </>
              }
            />
          );
        })}

      {isSystemTab && isSuperAdmin && (
        <>
          <MasterListItem
            selected={activeTab === "pas-distances"}
            onSelect={() => handleSectionChange("pas-distances")}
            leading={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-info/35 bg-info-subtle text-info-subtle-foreground">
                <Volume2 className="size-4" />
              </span>
            }
            title="PAS Announcement Distances"
            subtitle="GPS trigger radius rules for stop announcements"
          />
          <MasterListItem
            selected={activeTab === "maintenance"}
            onSelect={() => handleSectionChange("maintenance")}
            leading={
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-warning/35 bg-warning-subtle text-warning-subtle-foreground">
                <Wrench className="size-4" />
              </span>
            }
            title="Maintenance Mode"
            subtitle="Global & per-page maintenance lock controls"
            trailing={
              (isGlobalMaintenance || activePageCount > 0) ? (
                <Badge variant="warning" className="tabular-nums text-[10px]">
                  {isGlobalMaintenance ? "Global" : activePageCount}
                </Badge>
              ) : (
                <Badge variant="secondary" className="text-[10px]">
                  Off
                </Badge>
              )
            }
          />
        </>
      )}
    </MasterListPanel>
  );

  const migrationAlert = !isMatrixLoading && !isMigrated && (
    <Alert variant="warning">
      <Database className="size-4" />
      <AlertTitle>Database Migration Required for Live Editing</AlertTitle>
      <AlertDescription>
        Showing built-in Central Registry defaults. Run{" "}
        <code className="rounded bg-muted px-1 py-0.5 font-mono text-xs text-foreground">
          supabase/migrations/20261202_app_access_central_registry.sql
        </code>{" "}
        in your Supabase SQL Editor to enable persistent role-permission &amp; org feature toggles.
      </AlertDescription>
    </Alert>
  );

  const detailPanel =
    activeTab === "roles" ? (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!isMatrixLoading && !effectiveRole}
        emptyIcon={<ShieldCheck className="size-5 text-muted-foreground" />}
        emptyTitle="Select a role"
        emptyDescription="Choose a role from the left list to manage its default landing page, permissions, and data scopes."
        icon={<ShieldCheck />}
        title={effectiveRole ? getRoleLabel(effectiveRole.name) : "Role Access Matrix"}
        subtitle="Configure default landing route, enabled permissions, and hierarchy data scope per category."
        badges={
          effectiveRole && (
            <>
              <Badge variant="brand" className="font-mono tabular-nums">
                {getEnabledPermissionCount(effectiveRole.id, effectiveRole.name)} /{" "}
                {totalPermissionCount} enabled
              </Badge>
              {normalizeRoleSlug(effectiveRole.name) === "master" && (
                <Badge variant="secondary" className="gap-1">
                  <Lock className="size-3" />
                  Global Bypass
                </Badge>
              )}
            </>
          )
        }
        actions={
          <SearchInput
            containerClassName="w-[220px]"
            value={rolePermSearch}
            onChange={setRolePermSearch}
            placeholder="Filter permissions..."
          />
        }
      >
        {migrationAlert}
        {isMatrixLoading || !effectiveRole ? (
          <div className="flex flex-col gap-4">
            <Skeleton className="h-24 w-full rounded-xl" />
            <Skeleton className="h-64 w-full rounded-xl" />
          </div>
        ) : (
          <>
            {(() => {
              const canonical = normalizeRoleSlug(effectiveRole.name);
              const isMasterRole = canonical === "master";
              const canEditRoles = can(PERMISSIONS.ROLES_MANAGE) || isSuperAdmin;
              const fallbackDefault =
                canonical === "user"
                  ? "/home/regular-routes"
                  : canonical === "depot_admin"
                    ? "/home/routes"
                    : "/home/dashboard";
              const currentDefaultRoute =
                effectiveRole.default_route || fallbackDefault;

              const landingOptions = APP_NAVIGATION_REGISTRY.map((item) => {
                const dbEntry = rolePermLookup.get(
                  `${effectiveRole.id}:${item.permission}`
                );
                const defaultScope = canonical
                  ? PERMISSION_CATALOG[item.permission]?.defaultRoles[canonical]
                  : undefined;
                const permEnabled = isMasterRole
                  ? true
                  : dbEntry
                    ? dbEntry.enabled && dbEntry.scope !== "none"
                    : Boolean(defaultScope && defaultScope !== "none");
                return {
                  value: item.fullPath,
                  label: `${item.title} (${item.fullPath})`,
                  title: item.title,
                  permEnabled,
                };
              });

              const activeLandingOption = landingOptions.find(
                (opt) => opt.value === currentDefaultRoute
              );
              const hasPermissionWarning =
                activeLandingOption && !activeLandingOption.permEnabled;

              return (
                <DetailSection
                  title="Default Landing Page"
                  description={`Initial destination for ${getRoleLabel(effectiveRole.name)} after sign-in or visiting /home.`}
                  icon={<Home />}
                  tone="brand"
                  actions={
                    <div className="flex items-center gap-1.5">
                      <Badge variant="outline" className="font-mono text-xs">
                        {currentDefaultRoute}
                      </Badge>
                      {hasPermissionWarning && (
                        <Badge variant="warning">Auto-fallback active</Badge>
                      )}
                    </div>
                  }
                >
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-xs text-muted-foreground">
                      Choose which authorized navigation page opens by default for users assigned this role.
                    </p>
                    <div className="w-[280px] shrink-0">
                      <Select
                        value={currentDefaultRoute}
                        disabled={
                          !isMigrated ||
                          !canEditRoles ||
                          roleDefaultRouteMutation.isPending
                        }
                        onValueChange={(val) => {
                          if (!val || val === currentDefaultRoute) return;
                          roleDefaultRouteMutation.mutate({
                            roleId: effectiveRole.id,
                            defaultRoute: val,
                          });
                        }}
                        items={landingOptions.map((opt) => ({
                          label: opt.label,
                          value: opt.value,
                        }))}
                      >
                        <SelectTrigger aria-label="Default landing page" className="w-full">
                          <SelectValue placeholder="Select landing page..." />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectGroup>
                            {landingOptions.map((opt) => (
                              <SelectItem
                                key={opt.value}
                                value={opt.value}
                                disabled={!opt.permEnabled}
                              >
                                {opt.title} ({opt.value})
                                {!opt.permEnabled ? " — No Permission" : ""}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </DetailSection>
              );
            })()}

            {permissionGroups.map(([category, defs]) => {
              const q = rolePermSearch.trim().toLowerCase();
              const filteredDefs = q
                ? defs.filter(
                    (d) =>
                      d.label.toLowerCase().includes(q) ||
                      d.key.toLowerCase().includes(q) ||
                      d.description.toLowerCase().includes(q)
                  )
                : defs;
              if (filteredDefs.length === 0) return null;

              const meta = PERMISSION_CATEGORY_META[category];
              const CategoryIcon = meta?.icon || ShieldCheck;
              const canonical = normalizeRoleSlug(effectiveRole.name);
              const isMasterRole = canonical === "master";

              const enabledCount = filteredDefs.filter((def) => {
                if (isMasterRole) return true;
                const dbEntry = rolePermLookup.get(
                  `${effectiveRole.id}:${def.key}`
                );
                const defaultScope = canonical
                  ? def.defaultRoles[canonical]
                  : undefined;
                return dbEntry
                  ? dbEntry.enabled && dbEntry.scope !== "none"
                  : Boolean(defaultScope && defaultScope !== "none");
              }).length;

              return (
                <DetailSection
                  key={category}
                  title={
                    meta?.title || `${category.replace("_", " ")} Permissions`
                  }
                  description={
                    meta?.description ||
                    `Manage ${category.replace("_", " ")} permissions for ${getRoleLabel(effectiveRole.name)}.`
                  }
                  icon={<CategoryIcon />}
                  tone="neutral"
                  actions={
                    <Badge variant="secondary" className="font-mono tabular-nums">
                      {enabledCount} / {filteredDefs.length} enabled
                    </Badge>
                  }
                >
                  <div className="grid grid-cols-2 gap-3">
                    {filteredDefs.map((def) => {
                      const dbEntry = rolePermLookup.get(
                        `${effectiveRole.id}:${def.key}`
                      );
                      const defaultScope = canonical
                        ? def.defaultRoles[canonical]
                        : undefined;
                      const enabled = isMasterRole
                        ? true
                        : dbEntry
                          ? dbEntry.enabled && dbEntry.scope !== "none"
                          : Boolean(defaultScope && defaultScope !== "none");
                      const scope: AccessScope = isMasterRole
                        ? "global"
                        : dbEntry?.scope || defaultScope || "none";

                      return (
                        <div
                          key={def.key}
                          className={cn(
                            "flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors",
                            enabled
                              ? "border-brand-border/75 bg-surface-tinted"
                              : "border-border bg-card hover:border-brand-border/60"
                          )}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 flex-col gap-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="text-sm font-semibold text-foreground">
                                  {def.label}
                                </span>
                                {def.requiredModules.map((mod) => (
                                  <Badge key={mod} variant="brand">
                                    {mod}
                                  </Badge>
                                ))}
                                {def.requiredFeatures.map((feat) => (
                                  <Badge key={feat} variant="info">
                                    {feat}
                                  </Badge>
                                ))}
                              </div>
                              <p className="text-xs leading-snug text-muted-foreground">
                                {def.description}
                              </p>
                              <code className="block font-mono text-xs text-muted-foreground">
                                {def.key}
                              </code>
                            </div>

                            {isMasterRole ? (
                              <Badge variant="secondary" className="shrink-0 gap-1">
                                <Lock className="size-3" />
                                Global
                              </Badge>
                            ) : (
                              <Switch
                                checked={enabled}
                                aria-label={`Toggle ${def.label} for ${getRoleLabel(effectiveRole.name)}`}
                                disabled={!isMigrated || rolePermMutation.isPending}
                                onCheckedChange={(checked) => {
                                  rolePermMutation.mutate({
                                    roleId: effectiveRole.id,
                                    permissionKey: def.key,
                                    enabled: checked,
                                    scope: checked
                                      ? scope === "none"
                                        ? "org"
                                        : scope
                                      : "none",
                                  });
                                }}
                              />
                            )}
                          </div>

                          {enabled && !isMasterRole && (
                            <div className="flex items-center justify-between gap-2 border-t border-border pt-2.5">
                              <span className="text-xs font-medium text-muted-foreground">
                                Data Scope
                              </span>
                              <Select
                                value={scope}
                                disabled={!isMigrated || rolePermMutation.isPending}
                                onValueChange={(val) => {
                                  if (!val) return;
                                  const nextScope = val as AccessScope;
                                  rolePermMutation.mutate({
                                    roleId: effectiveRole.id,
                                    permissionKey: def.key,
                                    enabled: nextScope !== "none",
                                    scope: nextScope,
                                  });
                                }}
                                items={SCOPE_OPTIONS}
                              >
                                <SelectTrigger
                                  size="sm"
                                  className="w-[130px]"
                                  aria-label={`Scope for ${def.label} (${getRoleLabel(effectiveRole.name)})`}
                                >
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectGroup>
                                    {SCOPE_OPTIONS.map((opt) => (
                                      <SelectItem key={opt.value} value={opt.value}>
                                        {opt.label}
                                      </SelectItem>
                                    ))}
                                  </SelectGroup>
                                </SelectContent>
                              </Select>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </DetailSection>
              );
            })}
          </>
        )}
      </DetailWorkspacePanel>
    ) : activeTab === "org-features" ? (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!isOrgsLoading && !activeOrg}
        emptyIcon={<Building2 className="size-5 text-muted-foreground" />}
        emptyTitle="Select an organization"
        emptyDescription="Choose an organization from the left list to manage its agency branding, theme override, and enabled modules."
        icon={<Building2 />}
        title={activeOrg?.name || "Organization Features"}
        subtitle="Enabled modules and sub-features act as the access ceiling for all users in this organization."
        badges={
          activeOrg && (
            <>
              <Badge variant={activeOrg.active ? "success" : "secondary"}>
                {activeOrg.active ? "Active" : "Suspended"}
              </Badge>
              <Badge
                variant={
                  isValidThemeId(activeOrg.default_theme) ? "brand" : "outline"
                }
              >
                {isValidThemeId(activeOrg.default_theme)
                  ? getThemeDefinition(activeOrg.default_theme).name
                  : "Platform Default Theme"}
              </Badge>
            </>
          )
        }
      >
        {migrationAlert}
        {isOrgFeaturesLoading || !activeOrg ? (
          <Skeleton className="h-48 w-full rounded-xl" />
        ) : (
          <>
            {isSuperAdmin && (
              <AgencyBrandingSection
                key={activeOrg.id}
                owner={{ organizationId: activeOrg.id }}
                targetLabel={activeOrg.name}
              />
            )}

            <DetailSection
              title="Theme & Branding"
              description={`Automatically applies this theme whenever a user logs in under ${activeOrg.name}.`}
              icon={<Palette />}
              tone="brand"
              actions={
                <Badge
                  variant={
                    isValidThemeId(activeOrg.default_theme) ? "brand" : "secondary"
                  }
                >
                  {isValidThemeId(activeOrg.default_theme)
                    ? getThemeDefinition(activeOrg.default_theme).name
                    : "Platform Default"}
                </Badge>
              }
            >
              {(() => {
                const assignedThemeId = isValidThemeId(activeOrg.default_theme)
                  ? activeOrg.default_theme
                  : null;
                const assignedThemeDef = assignedThemeId
                  ? getThemeDefinition(assignedThemeId)
                  : null;
                const themeItems = [
                  { value: "__default__", label: "Platform Default (User Choice)" },
                  ...THEME_REGISTRY.map((t) => ({
                    value: t.id,
                    label: `${t.name} (${t.mode})`,
                  })),
                ];

                return (
                  <div className="flex items-center justify-between gap-4 rounded-xl border border-brand-border/75 bg-surface-tinted p-4">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {assignedThemeDef
                            ? assignedThemeDef.name
                            : "Platform Default (User Choice)"}
                        </span>
                        {assignedThemeDef && (
                          <>
                            <Badge variant="outline" className="capitalize">
                              {assignedThemeDef.mode}
                            </Badge>
                            <Badge variant="secondary">
                              {assignedThemeDef.collection}
                            </Badge>
                            <Badge variant="secondary" className="capitalize">
                              {assignedThemeDef.density}
                            </Badge>
                          </>
                        )}
                      </div>
                      <p className="text-xs leading-snug text-muted-foreground">
                        {assignedThemeDef
                          ? assignedThemeDef.description
                          : "No organization-level theme override. Users keep their own selected theme."}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <Select
                        value={assignedThemeId || "__default__"}
                        disabled={orgThemeMutation.isPending}
                        onValueChange={(val) => {
                          if (!val) return;
                          const nextTheme =
                            val === "__default__" ? null : (val as ThemeId);
                          orgThemeMutation.mutate({
                            organizationId: activeOrg.id,
                            themeId: nextTheme,
                          });
                        }}
                        items={themeItems}
                      >
                        <SelectTrigger aria-label={`Select theme for ${activeOrg.name}`}>
                          <SelectValue placeholder="Choose theme..." />
                        </SelectTrigger>
                        <SelectContent alignItemWithTrigger={false} className="max-h-72">
                          <SelectGroup>
                            {themeItems.map((opt) => (
                              <SelectItem key={opt.value} value={opt.value}>
                                {opt.label}
                              </SelectItem>
                            ))}
                          </SelectGroup>
                        </SelectContent>
                      </Select>

                      {assignedThemeId && (
                        <Button
                          type="button"
                          variant="neutral"
                          size="sm"
                          disabled={orgThemeMutation.isPending}
                          onClick={() =>
                            orgThemeMutation.mutate({
                              organizationId: activeOrg.id,
                              themeId: null,
                            })
                          }
                        >
                          <RotateCcw data-icon="inline-start" />
                          Reset
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </DetailSection>

            {renderFeatureCategories({
              featureMap: orgFeatureMap,
              targetLabel: activeOrg.name,
              disabled:
                !canEditRegistry ||
                !orgFeaturesData?.migrated ||
                orgFeatureMutation.isPending,
              onToggle: (featureKey, enabled) =>
                orgFeatureMutation.mutate({
                  organizationId: activeOrg.id,
                  featureKey,
                  enabled,
                }),
            })}
          </>
        )}
      </DetailWorkspacePanel>
    ) : activeTab === "regular-features" ? (
      <DetailWorkspacePanel
        mode="view"
        isEmpty={!isRegularCustomersLoading && !activeRegularCustomer}
        emptyIcon={<Users className="size-5 text-muted-foreground" />}
        emptyTitle="No Regular Customers Found"
        emptyDescription="Create a regular customer account first, then configure their transit modules and sub-features here."
        icon={<Users />}
        title={activeRegularCustomer?.email || "Regular Customer Features"}
        subtitle="Configure transit modules, sub-features, and agency branding for standalone commercial customers."
        badges={
          activeRegularCustomer && (
            <Badge variant={activeRegularCustomer.active ? "success" : "secondary"}>
              {activeRegularCustomer.active ? "Active" : "Suspended"}
            </Badge>
          )
        }
      >
        {migrationAlert}
        {isRegularCustomersLoading || isRegularFeaturesLoading ? (
          <Skeleton className="h-48 w-full rounded-xl" />
        ) : activeRegularCustomer ? (
          <>
            {isSuperAdmin && (
              <AgencyBrandingSection
                key={activeRegularCustomer.id}
                owner={{ userId: activeRegularCustomer.id }}
                targetLabel={activeRegularCustomer.email || "regular customer"}
              />
            )}
            {renderFeatureCategories({
              featureMap: regularFeatureMap,
              targetLabel: activeRegularCustomer.email || "regular customer",
              disabled:
                !canEditRegistry ||
                !regularFeaturesData?.migrated ||
                regularFeatureMutation.isPending,
              onToggle: (featureKey, enabled) =>
                regularFeatureMutation.mutate({
                  userId: activeRegularCustomer.id,
                  featureKey,
                  enabled,
                }),
            })}
          </>
        ) : null}
      </DetailWorkspacePanel>
    ) : activeTab === "pas-distances" && isSuperAdmin ? (
      <DetailWorkspacePanel
        mode="view"
        icon={<Volume2 />}
        title="PAS Announcement Distances"
        subtitle="Configure global GPS trigger distances for waypoint voice announcements."
      >
        <PasAnnouncementDistancesPanel />
      </DetailWorkspacePanel>
    ) : (
      <DetailWorkspacePanel
        mode="view"
        icon={<Wrench />}
        title="Maintenance Mode"
        subtitle="Manage global and per-page maintenance locks across the platform."
        badges={
          (isGlobalMaintenance || activePageCount > 0) && (
            <Badge variant="warning" className="tabular-nums">
              {isGlobalMaintenance
                ? "Global Lock Active"
                : `${activePageCount} Page Lock(s)`}
            </Badge>
          )
        }
      >
        <MaintenanceControlPanel />
      </DetailWorkspacePanel>
    );

  return <MasterDetailLayout master={masterPanel} detail={detailPanel} />;
}

export default AccessRegistryPage;
