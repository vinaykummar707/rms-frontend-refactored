import { useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAccess } from "@/core/access/useAccess";
import {
  PERMISSIONS,
  PERMISSION_CATALOG,
  FEATURE_CATALOG,
} from "@/core/access/registry";
import {
  fetchRoleAccessMatrix,
  upsertRolePermission,
  fetchOrganizationFeatures,
  upsertOrganizationFeature,
} from "@/core/access/accessService";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { PageContainer, PageHeader } from "@/components/common/PageShell";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
import { MaintenanceControlPanel } from "@/components/maintenance/MaintenanceControlPanel";
import { useMaintenance } from "@/core/maintenance/useMaintenance";
import {
  ShieldCheck,
  Building2,
  Sliders,
  RefreshCw,
  Database,
  Lock,
  Wrench,
} from "lucide-react";

const SCOPE_OPTIONS: { value: AccessScope; label: string }[] = [
  { value: "global", label: "Global" },
  { value: "org", label: "Organization" },
  { value: "region", label: "Region" },
  { value: "depot", label: "Depot" },
  { value: "own", label: "Own Only" },
  { value: "none", label: "None" },
];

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

  const requestedTab = searchParams.get("tab");
  const activeTab =
    requestedTab === "maintenance" && isSuperAdmin
      ? "maintenance"
      : requestedTab === "org-features"
        ? "org-features"
        : "roles";

  const { organizations = [], isLoading: isOrgsLoading } = useOrganizations();

  const effectiveOrgId = selectedOrgId || organizations[0]?.id || "";
  const activeOrg = useMemo(
    () => organizations.find((o) => o.id === effectiveOrgId) || null,
    [organizations, effectiveOrgId]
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

  const rolePermMutation = useMutation({
    mutationFn: upsertRolePermission,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["access-registry-matrix"] });
      void refreshCurrentAccessProfile();
      notify.success("Role permission updated in Supabase");
    },
    onError: (err: any) => {
      notify.error(err?.message || "Failed to update role permission");
    },
  });

  const orgFeatureMutation = useMutation({
    mutationFn: upsertOrganizationFeature,
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["access-registry-org-features", effectiveOrgId],
      });
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      void refreshCurrentAccessProfile();
      notify.success("Organization feature toggle updated");
    },
    onError: (err: any) => {
      notify.error(err?.message || "Failed to update organization feature");
    },
  });

  const activeRoles = useMemo(() => {
    const list = matrixData?.roles || [];
    return list.filter((r) => Boolean(normalizeRoleSlug(r.name)));
  }, [matrixData?.roles]);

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
      map.set("font_configuration", false);
    }
    return map;
  }, [orgFeaturesData, activeOrg]);

  const isMigrated = matrixData?.migrated ?? false;

  if (!can(PERMISSIONS.ROLES_VIEW) && !isSuperAdmin) {
    return (
      <PageContainer>
        <AccessRestrictedState description="The App Access Central Registry is strictly restricted to Super Administrators." />
      </PageContainer>
    );
  }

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
            variant="soft"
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
          {isMatrixLoading ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-64 w-full" />
            </div>
          ) : (
            permissionGroups.map(([category, defs]) => (
              <Card key={category} className="overflow-hidden">
                <CardHeader className="py-3 px-4 bg-surface-tinted/75 border-b border-brand-border/50">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-brand-subtle-foreground">
                    {category.replace("_", " ")} Permissions
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/20 hover:bg-muted/20">
                        <TableHead className="min-w-[240px]">
                          Permission / Module Gate
                        </TableHead>
                        {activeRoles.map((role) => (
                          <TableHead
                            key={role.id}
                            className="text-center min-w-[140px]"
                          >
                            {getRoleLabel(role.name)}
                          </TableHead>
                        ))}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {defs.map((def) => (
                        <TableRow key={def.key}>
                          <TableCell className="align-top whitespace-normal">
                            <div className="text-sm font-medium text-foreground">
                              {def.label}
                            </div>
                            <div className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <code className="font-mono">{def.key}</code>
                              {def.requiredModules.length > 0 && (
                                <span className="text-primary">
                                  Modules: {def.requiredModules.join(" | ")}
                                </span>
                              )}
                              {def.requiredFeatures.length > 0 && (
                                <span className="text-info">
                                  Flags: {def.requiredFeatures.join(", ")}
                                </span>
                              )}
                            </div>
                          </TableCell>
                          {activeRoles.map((role) => {
                            const canonical = normalizeRoleSlug(role.name);
                            const isMasterRole = canonical === "master";
                            const dbEntry = rolePermLookup.get(`${role.id}:${def.key}`);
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
                              <TableCell key={role.id} className="text-center">
                                <div className="flex flex-col items-center gap-1.5">
                                  <div className="flex items-center gap-2">
                                    {isMasterRole ? (
                                      <Badge variant="secondary" className="gap-1">
                                        <Lock className="size-3" />
                                        Global
                                      </Badge>
                                    ) : (
                                      <>
                                        <Switch
                                          size="sm"
                                          checked={enabled}
                                          aria-label={`Toggle ${def.label} for ${getRoleLabel(role.name)}`}
                                          disabled={!isMigrated || rolePermMutation.isPending}
                                          onCheckedChange={(checked) => {
                                            rolePermMutation.mutate({
                                              roleId: role.id,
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
                                        {enabled && (
                                          <Select
                                            value={scope}
                                            disabled={!isMigrated || rolePermMutation.isPending}
                                            onValueChange={(val) => {
                                              if (!val) return;
                                              const nextScope = val as AccessScope;
                                              rolePermMutation.mutate({
                                                roleId: role.id,
                                                permissionKey: def.key,
                                                enabled: nextScope !== "none",
                                                scope: nextScope,
                                              });
                                            }}
                                            items={SCOPE_OPTIONS}
                                          >
                                            <SelectTrigger
                                              className="w-[100px]"
                                              aria-label={`Scope for ${def.label} (${getRoleLabel(role.name)})`}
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
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* Tab 2: Per-Organization Feature Toggles */}
        <TabsContent value="org-features" className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Building2 className="size-4 text-primary" />
                    <span>Organization Feature &amp; Module Toggles</span>
                  </CardTitle>
                  <CardDescription>
                    Each organization&apos;s enabled modules and sub-features cap what its users can access.
                  </CardDescription>
                </div>

                <div className="w-full sm:w-[260px]">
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

            <CardContent className="space-y-3">
              {isOrgFeaturesLoading || !activeOrg ? (
                <Skeleton className="h-40 w-full" />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(Object.keys(FEATURE_CATALOG) as FeatureKey[]).map((key) => {
                    const def = FEATURE_CATALOG[key];
                    const enabled = orgFeatureMap.get(key) ?? false;
                    const parentOk =
                      !def.parentModule || (orgFeatureMap.get(def.parentModule) ?? false);
                    return (
                      <div
                        key={key}
                        className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                          enabled && parentOk
                            ? "border-brand-border/75 bg-surface-tinted/50"
                            : "border-border bg-card hover:border-brand-border/40"
                        }`}
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-semibold text-foreground">
                              {def.label}
                            </span>
                            {def.parentModule && (
                              <Badge variant="brand">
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
                          checked={enabled && parentOk}
                          aria-label={`Toggle ${def.label} for ${activeOrg.name}`}
                          disabled={
                            !orgFeaturesData?.migrated ||
                            !parentOk ||
                            orgFeatureMutation.isPending
                          }
                          onCheckedChange={(checked) => {
                            orgFeatureMutation.mutate({
                              organizationId: activeOrg.id,
                              featureKey: key,
                              enabled: checked,
                            });
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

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
