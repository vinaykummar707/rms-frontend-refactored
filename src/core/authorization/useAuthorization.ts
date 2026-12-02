import { useAccess } from "@/core/access/useAccess";
import { canManageResourceInTenant } from "./permissions";
import type { RoleType } from "@/config/constants/roles";
import { canAccessRole } from "./permissions";

export function useAuthorization() {
  const access = useAccess();

  return {
    user: access.user,
    accessProfile: access.accessProfile,
    isSuperAdmin: access.isSuperAdmin,
    isRegularCustomer: access.isRegularCustomer,
    isSTUCustomer: access.isSTUCustomer,
    customerTier:
      access.tier === "super"
        ? ("super_admin" as const)
        : access.tier,
    defaultRoute: access.defaultRoute,
    routeAccess: access.routeAccess,
    can: access.can,
    scopeOf: access.scopeOf,
    canAccessModule: access.hasModule,
    canAccessRole: (roles: readonly (RoleType | string)[]) =>
      canAccessRole(access.user, roles, access.accessProfile),
    canCreateUserOfRole: access.canManageRole,
    canManageResourceInTenant: (orgId?: string | null) =>
      canManageResourceInTenant(access.user, orgId, access.accessProfile),
    hasFeature: access.hasFeature,
  };
}

export default useAuthorization;

