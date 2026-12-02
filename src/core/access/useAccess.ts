import { useCallback, useMemo } from "react";
import { useAuthStore } from "@/core/auth/authStore";
import { normalizeRoleSlug } from "@/config/constants/roles";
import {
  canManageTargetRole,
  evaluatePermission,
  getCustomerTierForUser,
  getDefaultRoute,
  getRolePermissionEntry,
  isRegularCustomerUser,
  isSTUCustomerUser,
  isSuperAdminUser,
  resolveFeatureEnabled,
} from "./evaluator";
import type {
  AccessScope,
  CanonicalRoleName,
  FeatureKey,
  ModuleKey,
  PermissionKey,
} from "./types";

export function useAccess() {
  const user = useAuthStore((state) => state.user);
  const accessProfile = useAuthStore((state) => state.accessProfile);

  const canonicalRole = useMemo(
    () => normalizeRoleSlug(accessProfile?.role_name || user?.role?.name),
    [accessProfile?.role_name, user?.role?.name]
  );

  const isSuperAdmin = useMemo(
    () => isSuperAdminUser(user, accessProfile),
    [user, accessProfile]
  );
  const isRegularCustomer = useMemo(
    () => isRegularCustomerUser(user, accessProfile),
    [user, accessProfile]
  );
  const isSTUCustomer = useMemo(
    () => isSTUCustomerUser(user, accessProfile),
    [user, accessProfile]
  );
  const tier = useMemo(
    () => getCustomerTierForUser(user, accessProfile),
    [user, accessProfile]
  );
  const defaultRoute = useMemo(
    () => getDefaultRoute(user, accessProfile),
    [user, accessProfile]
  );

  const can = useCallback(
    (permission: PermissionKey) => evaluatePermission(user, permission, accessProfile),
    [user, accessProfile]
  );

  const scopeOf = useCallback(
    (permission: PermissionKey): AccessScope =>
      getRolePermissionEntry(user, permission, accessProfile).scope,
    [user, accessProfile]
  );

  const hasFeature = useCallback(
    (feature: FeatureKey | string) => resolveFeatureEnabled(user, feature, accessProfile),
    [user, accessProfile]
  );

  const hasModule = useCallback(
    (moduleName: ModuleKey) =>
      isSuperAdmin || resolveFeatureEnabled(user, moduleName, accessProfile),
    [isSuperAdmin, user, accessProfile]
  );

  const canManageRole = useCallback(
    (targetRole: CanonicalRoleName | string) =>
      canManageTargetRole(user, targetRole, accessProfile),
    [user, accessProfile]
  );

  const routeAccess = useMemo(() => {
    const hasV1Routes = resolveFeatureEnabled(user, "v1_routes", accessProfile);
    const hasV2Routes = resolveFeatureEnabled(user, "v2_routes", accessProfile);
    return {
      hasV1Routes,
      hasV2Routes,
      isDualUser: hasV1Routes && hasV2Routes,
      isV1Only: hasV1Routes && !hasV2Routes,
      isV2Only: !hasV1Routes && hasV2Routes,
    };
  }, [user, accessProfile]);

  return {
    user,
    accessProfile,
    role: canonicalRole,
    tier,
    defaultRoute,
    isSuperAdmin,
    isRegularCustomer,
    isSTUCustomer,
    can,
    scopeOf,
    hasFeature,
    hasModule,
    canManageRole,
    routeAccess,
  };
}

export default useAccess;
