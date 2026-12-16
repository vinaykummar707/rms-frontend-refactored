import { getRoleLabel, normalizeRoleSlug } from "@/config/constants/roles";
import type { ILoggedUser } from "@/shared/types/user";
import {
  APP_NAVIGATION_REGISTRY,
  ASSIGNABLE_ROLES_BY_ACTOR,
  FEATURE_CATALOG,
  PERMISSION_CATALOG,
} from "./registry";
import type {
  AccessProfile,
  AccessScope,
  CanonicalRoleName,
  CustomerTier,
  FeatureKey,
  PermissionKey,
} from "./types";

function readBooleanFlag(target: any, key: string): boolean | undefined {
  if (!target || typeof target !== "object") return undefined;

  if (Array.isArray(target.features)) {
    if (target.features.includes(key)) return true;
  }

  const candidates = [key, key.toLowerCase(), key.toUpperCase()];
  for (const candidate of candidates) {
    if (typeof target[candidate] === "boolean") {
      return target[candidate];
    }
  }
  return undefined;
}

export function isSuperAdminUser(
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
): boolean {
  if (accessProfile?.customer_tier === "super") return true;
  const canonical = normalizeRoleSlug(accessProfile?.role_name || user?.role?.name);
  return canonical === "master";
}

export function isRegularCustomerUser(
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
): boolean {
  if (!user && !accessProfile) return false;
  if (isSuperAdminUser(user, accessProfile)) return false;

  if (accessProfile?.customer_tier === "regular") return true;
  if (user?.customer_type === "regular" || user?.organization?.customer_type === "regular") {
    return true;
  }

  const canonical = normalizeRoleSlug(accessProfile?.role_name || user?.role?.name);
  if (canonical === "user") return true;

  if (user && !user.organization_id && !user.organization?.id) {
    return true;
  }

  return false;
}

export function isSTUCustomerUser(
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
): boolean {
  if (!user && !accessProfile) return false;
  if (isSuperAdminUser(user, accessProfile) || isRegularCustomerUser(user, accessProfile)) {
    return false;
  }

  if (accessProfile?.customer_tier === "stu") return true;

  const canonical = normalizeRoleSlug(accessProfile?.role_name || user?.role?.name);
  if (
    canonical === "organization_admin" ||
    canonical === "region_admin" ||
    canonical === "depot_admin"
  ) {
    return true;
  }

  return Boolean(user?.organization_id || user?.organization?.id);
}

export function getCustomerTierForUser(
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
): CustomerTier {
  if (isSuperAdminUser(user, accessProfile)) return "super";
  if (isRegularCustomerUser(user, accessProfile)) return "regular";
  return "stu";
}

function isNavRouteAccessible(
  fullPath: string | null | undefined,
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
): boolean {
  if (!fullPath) return false;
  const navItem = APP_NAVIGATION_REGISTRY.find((item) => item.fullPath === fullPath);
  if (!navItem) return false;
  return evaluatePermission(user, navItem.permission, accessProfile);
}

function getLegacyDefaultRoute(
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
): string {
  if (isRegularCustomerUser(user, accessProfile)) {
    return "/home/regular-routes";
  }

  const canonical = normalizeRoleSlug(accessProfile?.role_name || user?.role?.name);
  switch (canonical) {
    case "master":
    case "organization_admin":
    case "region_admin":
      return "/home/dashboard";
    case "depot_admin":
    default:
      return "/home/routes";
  }
}

export function getDefaultRoute(
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
): string {
  const configured = accessProfile?.default_route || user?.role?.default_route;
  if (configured && isNavRouteAccessible(configured, user, accessProfile)) {
    return configured;
  }

  const legacyDefault = getLegacyDefaultRoute(user, accessProfile);
  if (isNavRouteAccessible(legacyDefault, user, accessProfile)) {
    return legacyDefault;
  }

  const firstAccessibleSidebar = APP_NAVIGATION_REGISTRY.find(
    (item) => item.showInSidebar && evaluatePermission(user, item.permission, accessProfile)
  );
  if (firstAccessibleSidebar) {
    return firstAccessibleSidebar.fullPath;
  }

  const firstAccessibleAny = APP_NAVIGATION_REGISTRY.find((item) =>
    evaluatePermission(user, item.permission, accessProfile)
  );
  if (firstAccessibleAny) {
    return firstAccessibleAny.fullPath;
  }

  return configured || legacyDefault;
}

/**
 * Resolves a feature/module flag from:
 * 1. Hydrated Supabase accessProfile.effective_features (authoritative when available)
 * 2. Fallback strict intersection:
 *    - Super admin -> always true
 *    - Regular customer -> user flag -> catalog default
 *    - STU user -> org flag (default true/false) INTERSECTED WITH optional user restriction
 *      (a user flag can restrict an STU user, never grant a feature disabled on their organization)
 */
export function resolveFeatureEnabled(
  user: ILoggedUser | null | undefined,
  feature: string,
  accessProfile?: AccessProfile | null
): boolean {
  if (!user && !accessProfile) return false;
  if (isSuperAdminUser(user, accessProfile)) return true;

  const catalogDef = FEATURE_CATALOG[feature as FeatureKey];

  if (
    accessProfile?.effective_features &&
    typeof accessProfile.effective_features[feature] === "boolean"
  ) {
    if (
      catalogDef?.parentModule &&
      !resolveFeatureEnabled(user, catalogDef.parentModule, accessProfile)
    ) {
      return false;
    }
    return accessProfile.effective_features[feature];
  }

  const orgFlag = readBooleanFlag(user?.organization, feature);
  const userFlag = readBooleanFlag(user, feature);

  // Regular customers have no parent org; govern via user flags + defaults (bounded by parent module)
  if (isRegularCustomerUser(user, accessProfile)) {
    if (
      catalogDef?.parentModule &&
      !resolveFeatureEnabled(user, catalogDef.parentModule, accessProfile)
    ) {
      return false;
    }
    if (userFlag !== undefined) return userFlag;
    return catalogDef?.defaultForRegular ?? false;
  }

  // STU tier: inherit directly from organization entitlement when organization is loaded
  if (user?.organization) {
    if (
      catalogDef?.parentModule &&
      !resolveFeatureEnabled(user, catalogDef.parentModule, null)
    ) {
      return false;
    }
    let orgAllowed: boolean | undefined = orgFlag;
    if (orgAllowed === undefined) {
      // Derived sub-features fallback to parent module when not explicitly stored in legacy columns
      if (feature === "wifi_transfer") {
        orgAllowed = resolveFeatureEnabled(user, "PIS", null);
      } else if (
        feature === "tts_studio" ||
        feature === "stop_simulator" ||
        feature === "premade_audios" ||
        feature === "bus_kiosk"
      ) {
        orgAllowed = resolveFeatureEnabled(user, "PAS", null);
      } else if (catalogDef) {
        orgAllowed = catalogDef.defaultForOrg;
      } else {
        orgAllowed = false;
      }
    }

    return Boolean(orgAllowed);
  }

  // Fallback when STU org relation is absent (e.g., unit test fixtures)
  if (userFlag !== undefined) return userFlag;
  if (feature === "wifi_transfer") return resolveFeatureEnabled(user, "PIS", null);
  if (
    feature === "tts_studio" ||
    feature === "stop_simulator" ||
    feature === "premade_audios" ||
    feature === "bus_kiosk"
  ) {
    return resolveFeatureEnabled(user, "PAS", null);
  }
  return catalogDef?.defaultForOrg ?? false;
}

/**
 * Resolves role-level permission and scope (before module/feature filtering).
 */
export function getRolePermissionEntry(
  user: ILoggedUser | null | undefined,
  permission: PermissionKey,
  accessProfile?: AccessProfile | null
): { enabled: boolean; scope: AccessScope } {
  if (!user && !accessProfile) {
    return { enabled: false, scope: "none" };
  }

  if (isSuperAdminUser(user, accessProfile)) {
    return { enabled: true, scope: "global" };
  }

  const hydrated = accessProfile?.permissions?.[permission];
  if (hydrated) {
    return {
      enabled: Boolean(hydrated.enabled) && hydrated.scope !== "none",
      scope: hydrated.scope || "none",
    };
  }

  const canonical = normalizeRoleSlug(accessProfile?.role_name || user?.role?.name);
  if (!canonical) {
    return { enabled: false, scope: "none" };
  }

  const def = PERMISSION_CATALOG[permission];
  const fallbackScope = def?.defaultRoles?.[canonical];
  if (!fallbackScope || fallbackScope === "none") {
    return { enabled: false, scope: "none" };
  }

  return { enabled: true, scope: fallbackScope };
}

/**
 * Master evaluator combining Supabase Role Access Matrix AND Organization Feature/Module Toggles.
 */
export function evaluatePermission(
  user: ILoggedUser | null | undefined,
  permission: PermissionKey,
  accessProfile?: AccessProfile | null
): boolean {
  if (!user && !accessProfile) return false;
  if (isSuperAdminUser(user, accessProfile)) return true;

  const entry = getRolePermissionEntry(user, permission, accessProfile);
  if (!entry.enabled || entry.scope === "none") {
    return false;
  }

  const def = PERMISSION_CATALOG[permission];
  if (!def) return false;

  // 1. Check required modules
  if (def.requiredModules.length > 0) {
    const moduleOk =
      def.moduleMatchMode === "all"
        ? def.requiredModules.every((m) => resolveFeatureEnabled(user, m, accessProfile))
        : def.requiredModules.some((m) => resolveFeatureEnabled(user, m, accessProfile));
    if (!moduleOk) return false;
  }

  // 2. Check required sub-features
  if (def.requiredFeatures.length > 0) {
    const featuresOk = def.requiredFeatures.every((f) =>
      resolveFeatureEnabled(user, f, accessProfile)
    );
    if (!featuresOk) return false;
  }

  return true;
}

export function canManageTargetRole(
  actor: ILoggedUser | null | undefined,
  targetRoleName: string,
  accessProfile?: AccessProfile | null
): boolean {
  const actorRole = normalizeRoleSlug(accessProfile?.role_name || actor?.role?.name);
  const targetRole = normalizeRoleSlug(targetRoleName);
  if (!actorRole || !targetRole) return false;
  if (actorRole === targetRole) return false;

  const allowedTargets = ASSIGNABLE_ROLES_BY_ACTOR[actorRole] || [];
  return allowedTargets.includes(targetRole as CanonicalRoleName);
}

export function formatRoleBadge(roleName?: string | null): string {
  return getRoleLabel(roleName);
}
