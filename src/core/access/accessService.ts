import { supabase } from "@/integrations/supabase/client";
import type { IRole } from "@/shared/types/user";
import type { ThemeId } from "@/lib/theme/theme.types";
import {
  normalizePasAnnouncementDistances,
  type PasAnnouncementDistancesConfig,
} from "@/features/routes/utils/pasAnnouncementDistances";
import type {
  AccessPermissionRow,
  AccessProfile,
  AccessScope,
  FeatureFlagRow,
  OrgFeatureRow,
  UserFeatureRow,
  PermissionKey,
  RolePermissionRow,
} from "./types";

function isMissingSchemaError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42883" ||
    code === "PGRST202" ||
    code === "PGRST205" ||
    msg.includes("could not find the function") ||
    msg.includes("does not exist")
  );
}

/**
 * Fetches the authoritative Supabase access profile (role permissions + org/effective features).
 * Returns null cleanly if the migration RPC has not yet been executed against Supabase.
 */
export async function fetchMyAccessProfile(): Promise<AccessProfile | null> {
  try {
    const { data, error } = await supabase.rpc("get_my_access_profile");
    if (error) {
      if (!isMissingSchemaError(error)) {
        console.warn("[accessService] get_my_access_profile failed:", error.message);
      }
      return null;
    }
    return (data as AccessProfile) || null;
  } catch (err) {
    console.warn("[accessService] Unexpected RPC error:", err);
    return null;
  }
}

export interface RoleAccessMatrixData {
  migrated: boolean;
  roles: Array<
    IRole & {
      display_name?: string | null;
      customer_tier?: string | null;
      default_route?: string | null;
      hierarchy_rank?: number | null;
      is_system?: boolean | null;
    }
  >;
  permissions: AccessPermissionRow[];
  rolePermissions: RolePermissionRow[];
  featureFlags: FeatureFlagRow[];
}

export async function fetchRoleAccessMatrix(): Promise<RoleAccessMatrixData> {
  const [rolesRes, permsRes, rpRes, flagsRes] = await Promise.all([
    supabase
      .from("roles")
      .select("*")
      .order("hierarchy_rank", { ascending: false }),
    supabase
      .from("access_permissions")
      .select("*")
      .order("category", { ascending: true }),
    supabase.from("role_permissions").select("*"),
    supabase.from("feature_flags").select("*").order("key", { ascending: true }),
  ]);

  if (
    isMissingSchemaError(permsRes.error) ||
    isMissingSchemaError(rpRes.error) ||
    isMissingSchemaError(flagsRes.error)
  ) {
    // Fallback roles query without hierarchy_rank in case roles columns aren't migrated yet
    const fallbackRoles = await supabase.from("roles").select("*");
    return {
      migrated: false,
      roles: (fallbackRoles.data || []) as any[],
      permissions: [],
      rolePermissions: [],
      featureFlags: [],
    };
  }

  if (rolesRes.error) throw rolesRes.error;
  if (permsRes.error) throw permsRes.error;
  if (rpRes.error) throw rpRes.error;
  if (flagsRes.error) throw flagsRes.error;

  return {
    migrated: true,
    roles: (rolesRes.data || []) as any[],
    permissions: (permsRes.data || []) as AccessPermissionRow[],
    rolePermissions: (rpRes.data || []) as RolePermissionRow[],
    featureFlags: (flagsRes.data || []) as FeatureFlagRow[],
  };
}

export async function upsertRolePermission(params: {
  roleId: string;
  permissionKey: PermissionKey | string;
  enabled: boolean;
  scope: AccessScope;
}): Promise<void> {
  const { error } = await supabase.from("role_permissions").upsert(
    {
      role_id: params.roleId,
      permission_key: params.permissionKey,
      enabled: params.enabled,
      scope: params.enabled ? params.scope : "none",
      updated_at: new Date().toISOString(),
    },
    { onConflict: "role_id,permission_key" }
  );
  if (error) throw error;
}

export async function updateRoleDefaultRoute(params: {
  roleId: string;
  defaultRoute: string;
}): Promise<string> {
  const { data, error } = await supabase.rpc("update_role_default_route", {
    p_role_id: params.roleId,
    p_default_route: params.defaultRoute,
  });

  if (error) {
    // Fallback to direct table update if the RPC migration hasn't been applied yet
    if (isMissingSchemaError(error)) {
      const { error: updateError } = await supabase
        .from("roles")
        .update({ default_route: params.defaultRoute })
        .eq("id", params.roleId);
      if (updateError) throw updateError;
      return params.defaultRoute;
    }
    throw error;
  }

  return typeof data === "string" ? data : params.defaultRoute;
}

export async function fetchOrganizationFeatures(
  organizationId: string
): Promise<{ migrated: boolean; features: OrgFeatureRow[] }> {
  const { data, error } = await supabase
    .from("organization_features")
    .select("*")
    .eq("organization_id", organizationId);

  if (isMissingSchemaError(error)) {
    return { migrated: false, features: [] };
  }
  if (error) throw error;
  return { migrated: true, features: (data || []) as OrgFeatureRow[] };
}

export async function upsertOrganizationFeature(params: {
  organizationId: string;
  featureKey: string;
  enabled: boolean;
}): Promise<void> {
  const { error } = await supabase.from("organization_features").upsert(
    {
      organization_id: params.organizationId,
      feature_key: params.featureKey,
      enabled: params.enabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "organization_id,feature_key" }
  );
  if (error) throw error;

  // Keep top-level columns on public.organizations synchronized as well
  const coreColumnMap: Record<string, string> = {
    PIS: "PIS",
    PAS: "PAS",
    ITMS: "ITMS",
    v1_routes: "v1_routes",
    v2_routes: "v2_routes",
  };
  const col = coreColumnMap[params.featureKey];
  if (col) {
    await supabase
      .from("organizations")
      .update({ [col]: params.enabled })
      .eq("id", params.organizationId);
  }
}

export async function updateOrganizationTheme(params: {
  organizationId: string;
  themeId: ThemeId | null;
}): Promise<void> {
  const { error } = await supabase
    .from("organizations")
    .update({ default_theme: params.themeId })
    .eq("id", params.organizationId);
  if (error) throw error;
}

export async function fetchUserFeatureOverrides(
  userId: string
): Promise<{ migrated: boolean; features: UserFeatureRow[] }> {
  const { data, error } = await supabase
    .from("user_feature_overrides")
    .select("*")
    .eq("user_id", userId);

  if (isMissingSchemaError(error)) {
    return { migrated: false, features: [] };
  }
  if (error) throw error;
  return { migrated: true, features: (data || []) as UserFeatureRow[] };
}

export async function upsertUserFeatureOverride(params: {
  userId: string;
  featureKey: string;
  enabled: boolean;
}): Promise<void> {
  const { error } = await supabase.from("user_feature_overrides").upsert(
    {
      user_id: params.userId,
      feature_key: params.featureKey,
      enabled: params.enabled,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,feature_key" }
  );
  if (error) throw error;

  // Keep top-level columns on public.users synchronized for regular customers
  const coreColumnMap: Record<string, string> = {
    PIS: "PIS",
    PAS: "PAS",
    ITMS: "ITMS",
    v1_routes: "v1_routes",
    v2_routes: "v2_routes",
  };
  const col = coreColumnMap[params.featureKey];
  if (col) {
    await supabase
      .from("users")
      .update({ [col]: params.enabled })
      .eq("id", params.userId);
  }
}

/**
 * Fetches the global Master PAS announcement distance configuration from public.feature_flags.
 * Falls back cleanly to DEFAULT_PAS_ANNOUNCEMENT_DISTANCES if the migration has not run yet.
 */
export async function fetchPasAnnouncementDistancesConfig(): Promise<{
  migrated: boolean;
  config: PasAnnouncementDistancesConfig;
}> {
  const { data, error } = await supabase
    .from("feature_flags")
    .select("config")
    .eq("key", "pas_announcement_distances")
    .maybeSingle();

  if (error) {
    const msg = String(error.message || "").toLowerCase();
    if (isMissingSchemaError(error) || msg.includes("config")) {
      return { migrated: false, config: normalizePasAnnouncementDistances(null) };
    }
    throw error;
  }

  if (!data) {
    return { migrated: false, config: normalizePasAnnouncementDistances(null) };
  }

  return {
    migrated: true,
    config: normalizePasAnnouncementDistances((data as { config?: unknown }).config),
  };
}

/**
 * Persists the global Master PAS announcement distance configuration via permission-gated RPC.
 */
export async function updatePasAnnouncementDistancesConfig(
  config: PasAnnouncementDistancesConfig
): Promise<PasAnnouncementDistancesConfig> {
  const normalized = normalizePasAnnouncementDistances(config);
  const { data, error } = await supabase.rpc("update_pas_announcement_distances", {
    p_config: normalized,
  });

  if (error) {
    if (isMissingSchemaError(error)) {
      const { error: updateErr } = await supabase
        .from("feature_flags")
        .update({ config: normalized })
        .eq("key", "pas_announcement_distances");
      if (updateErr) throw updateErr;
      return normalized;
    }
    throw error;
  }

  return normalizePasAnnouncementDistances(data);
}
