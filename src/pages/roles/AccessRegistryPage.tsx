import { useState, useMemo } from "react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ShieldCheck,
  ShieldAlert,
  Building2,
  Sliders,
  RefreshCw,
  Database,
  Lock,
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
  const queryClient = useQueryClient();
  const [selectedOrgId, setSelectedOrgId] = useState<string>("");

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

  if (!can(PERMISSIONS.ROLES_VIEW) && !isSuperAdmin) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-destructive/30 bg-destructive/5 p-12 text-center min-h-[360px]">
        <div className="h-12 w-12 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-3">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h3 className="text-base font-bold text-foreground">Access Restricted</h3>
        <p className="text-xs text-muted-foreground mt-1 max-w-md">
          The App Access Central Registry is strictly restricted to Super Administrators.
        </p>
      </div>
    );
  }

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

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              App Access Central Registry
            </h1>
            <Badge variant={isMigrated ? "default" : "outline"} className="text-[11px]">
              {isMigrated ? "Supabase Synced" : "Registry Fallback Mode"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            Manage per-role permissions in Supabase alongside per-organization modules and feature toggles.
          </p>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={() => {
            refetchMatrix();
            if (effectiveOrgId) refetchOrgFeatures();
          }}
          className="h-9 gap-1.5 text-xs self-start sm:self-auto"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          <span>Refresh Matrix</span>
        </Button>
      </div>

      {!isMatrixLoading && !isMigrated && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardContent className="p-4 flex items-start gap-3 text-xs">
            <Database className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-foreground">
                Database Migration Required for Live Editing
              </p>
              <p className="text-muted-foreground">
                Showing built-in Central Registry defaults. Run{" "}
                <code className="px-1 py-0.5 rounded bg-muted font-mono text-[11px]">
                  supabase/migrations/20261202_app_access_central_registry.sql
                </code>{" "}
                in your Supabase SQL Editor to enable persistent role-permission &amp; org feature toggles.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="roles" className="space-y-4">
        <TabsList>
          <TabsTrigger value="roles" className="gap-1.5 text-xs">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Role Access Matrix</span>
          </TabsTrigger>
          <TabsTrigger value="org-features" className="gap-1.5 text-xs">
            <Sliders className="h-3.5 w-3.5" />
            <span>Organization Feature Toggles</span>
          </TabsTrigger>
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
                <CardHeader className="py-3 px-4 bg-muted/30 border-b">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    {category.replace("_", " ")} Permissions
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b bg-muted/10 text-left">
                        <th className="py-2.5 px-4 font-semibold min-w-[240px]">
                          Permission / Module Gate
                        </th>
                        {activeRoles.map((role) => (
                          <th
                            key={role.id}
                            className="py-2.5 px-3 font-semibold text-center min-w-[140px]"
                          >
                            {getRoleLabel(role.name)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {defs.map((def) => (
                        <tr key={def.key} className="hover:bg-muted/20">
                          <td className="py-2.5 px-4 align-top">
                            <div className="font-semibold text-foreground">{def.label}</div>
                            <div className="text-[11px] text-muted-foreground">
                              <code className="font-mono">{def.key}</code>
                              {def.requiredModules.length > 0 && (
                                <span className="ml-2 text-primary">
                                  Modules: {def.requiredModules.join(" | ")}
                                </span>
                              )}
                              {def.requiredFeatures.length > 0 && (
                                <span className="ml-2 text-indigo-600 dark:text-indigo-400">
                                  Flags: {def.requiredFeatures.join(", ")}
                                </span>
                              )}
                            </div>
                          </td>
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
                              <td key={role.id} className="py-2.5 px-3 text-center">
                                <div className="flex flex-col items-center gap-1.5">
                                  <div className="flex items-center gap-1.5">
                                    {isMasterRole ? (
                                      <Badge variant="secondary" className="text-[10px] gap-1">
                                        <Lock className="h-2.5 w-2.5" />
                                        Global
                                      </Badge>
                                    ) : (
                                      <>
                                        <Switch
                                          size="sm"
                                          checked={enabled}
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
                                            <SelectTrigger className="h-6 text-[10px] px-1.5 w-[92px]">
                                              <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent>
                                              {SCOPE_OPTIONS.map((opt) => (
                                                <SelectItem
                                                  key={opt.value}
                                                  value={opt.value}
                                                  className="text-xs"
                                                >
                                                  {opt.label}
                                                </SelectItem>
                                              ))}
                                            </SelectContent>
                                          </Select>
                                        )}
                                      </>
                                    )}
                                  </div>
                                </div>
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </CardContent>
              </Card>
            ))
          )}
        </TabsContent>

        {/* Tab 2: Per-Organization Feature Toggles */}
        <TabsContent value="org-features" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-bold flex items-center gap-2">
                    <Building2 className="h-4 w-4 text-primary" />
                    <span>Organization Feature &amp; Module Toggles</span>
                  </CardTitle>
                  <CardDescription className="text-xs">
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
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select organization..." />
                    </SelectTrigger>
                    <SelectContent>
                      {organizations.map((org) => (
                        <SelectItem key={org.id} value={org.id} className="text-xs">
                          {org.name}
                        </SelectItem>
                      ))}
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
                        className="flex items-start justify-between gap-3 rounded-lg border p-3 bg-card"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-foreground">
                              {def.label}
                            </span>
                            {def.parentModule && (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                                {def.parentModule}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground leading-snug">
                            {def.description}
                          </p>
                          <code className="text-[10px] font-mono text-muted-foreground">
                            {def.key}
                          </code>
                        </div>
                        <Switch
                          checked={enabled && parentOk}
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
      </Tabs>
    </div>
  );
}

export default AccessRegistryPage;
