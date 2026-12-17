import { useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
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
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { SearchInput } from "@/components/common/SearchInput";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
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
    description: "Primary platform modules and the V2 Route Builder shared across PIS, PAS, and ITMS.",
    keys: ["PIS", "PAS", "ITMS", "v2_routes"],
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
    title: "System & Display Configuration",
    description: "Specialized hardware display, font configuration, and bulk import tools.",
    keys: ["font_configuration", "excel_import"],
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
        <section key={category.id} className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
            <div className="flex items-center gap-2">
              <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-subtle-foreground">
                <CategoryIcon className="size-3.5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-foreground leading-none">
                  {category.title}
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  {category.description}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              {category.parentModule && !parentEnabled && (
                <Badge variant="warning">Requires {category.parentModule}</Badge>
              )}
              <Badge variant="secondary" className="font-mono tabular-nums">
                {enabledCount} / {items.length} enabled
              </Badge>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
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
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                    isActive
                      ? "border-brand-border/75 bg-surface-tinted/50"
                      : !parentOk
                        ? "border-border/60 bg-surface-sunken/50 opacity-75"
                        : "border-border bg-card hover:border-brand-border/40"
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-sm font-semibold text-foreground">
                        {def.label}
                      </span>
                      {def.parentModule && (
                        <Badge variant={parentOk ? "brand" : "outline"}>
                          {def.parentModule}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-snug">
                      {def.description}
                    </p>
                    <code className="block text-xs font-mono text-muted-foreground">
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
        </section>
      );
    });

  if (!can(PERMISSIONS.ROLES_VIEW) && !isSuperAdmin) {
    return (
      <PageContainer>
        <AccessRestrictedState description="The App Access Central Registry is strictly restricted to Super Administrators." />
      </PageContainer>
    );
  }

  const canEditRegistry = can(PERMISSIONS.ROLES_MANAGE) || isSuperAdmin;

  return (
    <PageContainer className="space-y-6">
      <PageHeader
        title="App Access Central Registry"
        description="Manage per-role permissions in Supabase alongside per-organization modules and feature toggles."
        icon={<ShieldCheck className="size-4" />}
        badge={
          <Badge variant={isMigrated ? "brand" : "warning"}>
            {isMigrated ? "Supabase Synced" : "Registry Fallback Mode"}
          </Badge>
        }
        actions={
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              refetchMatrix();
              if (effectiveOrgId) refetchOrgFeatures();
              if (isSuperAdmin) void refetchMaintenance();
            }}
          >
            <RefreshCw className="size-3.5" data-icon="inline-start" />
            Refresh Matrix
          </Button>
        }
      />

      {!isMatrixLoading && !isMigrated && (
        <Alert variant="warning">
          <Database className="size-4" />
          <AlertTitle>Database Migration Required for Live Editing</AlertTitle>
          <AlertDescription>
            Showing built-in Central Registry defaults. Run{" "}
            <code className="px-1 py-0.5 rounded bg-muted font-mono text-xs text-foreground">
              supabase/migrations/20261202_app_access_central_registry.sql
            </code>{" "}
            in your Supabase SQL Editor to enable persistent role-permission &amp; org feature toggles.
          </AlertDescription>
        </Alert>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(nextTab) => {
          setSearchParams(nextTab === "roles" ? {} : { tab: String(nextTab) });
        }}
        className="space-y-4"
      >
        <TabsList>
          <TabsTrigger value="roles" className="gap-1.5">
            <ShieldCheck className="size-3.5" />
            <span>Role Access Matrix</span>
          </TabsTrigger>
          <TabsTrigger value="org-features" className="gap-1.5">
            <Sliders className="size-3.5" />
            <span>Organization Feature Toggles</span>
          </TabsTrigger>
          <TabsTrigger value="regular-features" className="gap-1.5">
            <Users className="size-3.5" />
            <span>Regular Customers</span>
          </TabsTrigger>
          {isSuperAdmin && (
            <TabsTrigger value="pas-distances" className="gap-1.5">
              <Volume2 className="size-3.5" />
              <span>PAS Distances</span>
            </TabsTrigger>
          )}
          {isSuperAdmin && (
            <TabsTrigger value="maintenance" className="gap-1.5">
              <Wrench className="size-3.5" />
              <span>Maintenance Mode</span>
              {(isGlobalMaintenance || activePageCount > 0) && (
                <Badge variant="warning" className="ml-0.5 tabular-nums">
                  {isGlobalMaintenance ? "Global" : activePageCount}
                </Badge>
              )}
            </TabsTrigger>
          )}
        </TabsList>

        {/* Tab 1: Role Access Matrix */}
        <TabsContent value="roles" className="space-y-4">
          <Card className="bg-background">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <ShieldCheck className="size-4 text-brand-text" />
                    <span>Role Access Matrix</span>
                  </CardTitle>
                  <CardDescription>
                    Select a role to toggle its permissions and data scope per category.
                  </CardDescription>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <SearchInput
                    containerClassName=""
                    value={rolePermSearch}
                    onChange={setRolePermSearch}
                    placeholder="Filter permissions..."
                  />
                  <div className="">
                    <Select
                      value={effectiveRole?.id || ""}
                      onValueChange={(val) => val && setSelectedRoleId(val)}
                      disabled={isMatrixLoading || activeRoles.length === 0}
                      items={activeRoles.map((r) => ({
                        label: getRoleLabel(r.name),
                        value: r.id,
                      }))}
                    >
                      <SelectTrigger aria-label="Select role">
                        <SelectValue placeholder="Select role..." />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {activeRoles.map((role) => (
                            <SelectItem key={role.id} value={role.id}>
                              {getRoleLabel(role.name)}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {isMatrixLoading || !effectiveRole ? (
                <div className="space-y-3">
                  <Skeleton className="h-24 w-full" />
                  <Skeleton className="h-64 w-full" />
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
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-border bg-surface-tinted/40 p-3.5">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-subtle-foreground mt-0.5">
                            <Home className="size-4" />
                          </div>
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-sm font-semibold text-foreground">
                                Default Landing Page
                              </span>
                              <Badge variant="outline" className="font-mono text-xs">
                                {currentDefaultRoute}
                              </Badge>
                              {hasPermissionWarning && (
                                <Badge variant="warning">
                                  Permission disabled — will auto-fallback
                                </Badge>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground">
                              Page where{" "}
                              <span className="font-medium text-foreground">
                                {getRoleLabel(effectiveRole.name)}
                              </span>{" "}
                              lands after sign-in or when visiting <code className="font-mono">/</code> or{" "}
                              <code className="font-mono">/home</code>.
                            </p>
                          </div>
                        </div>

                        <div className="shrink-0 sm:w-[270px]">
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
                            <SelectTrigger aria-label="Default landing page">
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
                    <section key={category} className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <div className="flex items-center gap-2">
                          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-subtle-foreground">
                            <CategoryIcon className="size-3.5" />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-foreground leading-none capitalize">
                              {meta?.title || `${category.replace("_", " ")} Permissions`}
                            </h3>
                            <p className="text-xs text-muted-foreground mt-1">
                              {meta?.description ||
                                `Manage ${category.replace("_", " ")} permissions for ${getRoleLabel(effectiveRole.name)}.`}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {isMasterRole && (
                            <Badge variant="secondary" className="gap-1">
                              <Lock className="size-3" />
                              Global Bypass
                            </Badge>
                          )}
                          <Badge variant="secondary" className="font-mono tabular-nums">
                            {enabledCount} / {filteredDefs.length} enabled
                          </Badge>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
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
                              className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                                enabled
                                  ? "border-brand-border/75 bg-surface-tinted/50"
                                  : "border-border bg-card hover:border-brand-border/40"
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3">
                                <div className="space-y-1 min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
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
                                  <p className="text-xs text-muted-foreground leading-snug">
                                    {def.description}
                                  </p>
                                  <code className="block text-xs font-mono text-muted-foreground">
                                    {def.key}
                                  </code>
                                </div>

                                {isMasterRole ? (
                                  <Badge variant="secondary" className="gap-1 shrink-0">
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
                                <div className="flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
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
                                          <SelectItem
                                            key={opt.value}
                                            value={opt.value}
                                          >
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
                    </section>
                  );
                })}
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Per-Organization Feature Toggles */}
        <TabsContent value="org-features" className="space-y-4 ">
          <Card className="bg-background">
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="size-4 text-brand-text" />
                    <span>Organization Feature &amp; Module Toggles</span>
                  </CardTitle>
                  <CardDescription>
                    Each organization&apos;s enabled modules and sub-features cap what its users can access.
                  </CardDescription>
                </div>

                <div className="">
                  <Select
                    value={effectiveOrgId}
                    onValueChange={(val) => val && setSelectedOrgId(val)}
                    disabled={isOrgsLoading || organizations.length === 0}
                    items={organizations.map((o) => ({ label: o.name, value: o.id }))}
                  >
                    <SelectTrigger aria-label="Select organization">
                      <SelectValue placeholder="Select organization..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {organizations.map((org) => (
                          <SelectItem key={org.id} value={org.id}>
                            {org.name}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {isOrgFeaturesLoading || !activeOrg ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                <>
                  {isSuperAdmin && (
                    <AgencyBrandingSection
                      key={activeOrg.id}
                      owner={{ organizationId: activeOrg.id }}
                      targetLabel={activeOrg.name}
                    />
                  )}

                  {/* Organization Theme */}
                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                      <div className="flex items-center gap-2">
                        <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-brand-subtle text-brand-subtle-foreground">
                          <Palette className="size-3.5" />
                        </div>
                        <div>
                          <h3 className="text-sm font-semibold text-foreground leading-none">
                            Theme &amp; Branding
                          </h3>
                          <p className="text-xs text-muted-foreground mt-1">
                            Automatically applies this theme whenever a user logs in under {activeOrg.name}.
                          </p>
                        </div>
                      </div>

                      <Badge
                        variant={
                          isValidThemeId(activeOrg.default_theme) ? "brand" : "secondary"
                        }
                      >
                        {isValidThemeId(activeOrg.default_theme)
                          ? getThemeDefinition(activeOrg.default_theme).name
                          : "Platform Default"}
                      </Badge>
                    </div>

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
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-brand-border/75 bg-surface-tinted/50 p-4">
                          <div className="space-y-1.5 min-w-0">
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
                            <p className="text-xs text-muted-foreground leading-snug">
                              {assignedThemeDef
                                ? assignedThemeDef.description
                                : "No organization-level theme override. Users keep their own selected theme."}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <div className="">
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
                            </div>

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
                                <RotateCcw className="size-3.5" data-icon="inline-start" />
                                <span>Reset</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </section>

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
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Regular Customer Feature Toggles */}
        <TabsContent value="regular-features" className="space-y-4">
          <Card className="bg-background" >
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="size-4 text-brand-text" />
                    <span>Regular Customer Feature &amp; Module Toggles</span>
                  </CardTitle>
                  <CardDescription>
                    Configure transit modules and sub-features for standalone commercial customers.
                  </CardDescription>
                </div>

                <div className="">
                  <Select
                    value={effectiveRegularUserId}
                    onValueChange={(val) => val && setSelectedRegularUserId(val)}
                    disabled={isRegularCustomersLoading || regularCustomers.length === 0}
                    items={regularCustomers.map((u) => ({
                      label: u.email,
                      value: u.id,
                    }))}
                  >
                    <SelectTrigger aria-label="Select regular customer">
                      <SelectValue placeholder="Select regular customer..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {regularCustomers.map((customer) => (
                          <SelectItem key={customer.id} value={customer.id}>
                            {customer.email}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardHeader>

            <CardContent className="space-y-6">
              {isRegularCustomersLoading || isRegularFeaturesLoading ? (
                <Skeleton className="h-40 w-full" />
              ) : !activeRegularCustomer ? (
                <Alert>
                  <Users className="size-4" />
                  <AlertTitle>No Regular Customers Found</AlertTitle>
                  <AlertDescription>
                    Create a regular customer account first, then configure their transit modules and sub-features here.
                  </AlertDescription>
                </Alert>
              ) : (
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
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {isSuperAdmin && (
          <TabsContent value="pas-distances" className="space-y-4">
            <PasAnnouncementDistancesPanel />
          </TabsContent>
        )}

        {isSuperAdmin && (
          <TabsContent value="maintenance" className="space-y-4">
            <MaintenanceControlPanel />
          </TabsContent>
        )}
      </Tabs>
    </PageContainer>
  );
}

export default AccessRegistryPage;
