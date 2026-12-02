import type { ILoggedUser } from "@/shared/types/user";
import { normalizeRoleSlug, ROLES, type RoleType } from "@/config/constants/roles";
import type { AccessProfile } from "@/core/access/types";
import { canManageTargetRole } from "@/core/access/evaluator";
import { isSuperAdmin, isRegularCustomer } from "./customerTier";
import { hasUserFeature } from "./featureFlags";

export function canAccessModule(
  user: ILoggedUser | null | undefined,
  moduleName: "PIS" | "PAS" | "ITMS",
  accessProfile?: AccessProfile | null
): boolean {
  if (!user) return false;
  if (isSuperAdmin(user, accessProfile)) return true;
  return hasUserFeature(user, moduleName, accessProfile);
}

export function canAccessRole(
  user: ILoggedUser | null | undefined,
  allowedRoles: readonly (RoleType | string)[],
  accessProfile?: AccessProfile | null
): boolean {
  if (!user) return false;
  if (allowedRoles.length === 0) return true;

  const isSuper = isSuperAdmin(user, accessProfile);
  const isRegular = isRegularCustomer(user, accessProfile);
  const canonicalRole = normalizeRoleSlug(accessProfile?.role_name || user.role?.name);
  const lowerRoles = allowedRoles.map((r) => normalizeRoleSlug(r) || r.toLowerCase());

  if (isSuper && lowerRoles.includes(ROLES.MASTER)) return true;
  if (isRegular && (lowerRoles.includes(ROLES.USER) || lowerRoles.includes("regular"))) {
    return true;
  }
  if (canonicalRole && lowerRoles.includes(canonicalRole)) return true;

  return false;
}

export function canCreateUserOfRole(
  loggedInUser: ILoggedUser | null | undefined,
  targetRoleName: string,
  accessProfile?: AccessProfile | null
): boolean {
  return canManageTargetRole(loggedInUser, targetRoleName, accessProfile);
}

export function canManageResourceInTenant(
  user: ILoggedUser | null | undefined,
  resourceOrganizationId?: string | null,
  accessProfile?: AccessProfile | null
): boolean {
  if (!user) return false;
  if (isSuperAdmin(user, accessProfile)) return true;
  if (isRegularCustomer(user, accessProfile)) return false;

  const userOrgId = user.organization_id || user.organization?.id;
  return Boolean(userOrgId && userOrgId === resourceOrganizationId);
}

