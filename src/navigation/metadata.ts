import { ROLES, type UserRole } from "@/config/constants/roles";
import type { PermissionKey } from "@/core/access/types";
import {
  APP_NAVIGATION_REGISTRY,
  EDITOR_ROUTE_REGISTRY,
  PERMISSION_CATALOG,
} from "@/core/access/registry";

export interface ProtectedRouteMetadata {
  path: string;
  title: string;
  description: string;
  roles: UserRole[];
  features: string[];
  isNavMenu: boolean;
  permission?: PermissionKey;
  extraPermissions?: PermissionKey[];
}

function getDefaultRolesForPermission(permission: PermissionKey): UserRole[] {
  const def = PERMISSION_CATALOG[permission];
  if (!def) return [];
  return Object.keys(def.defaultRoles).filter(
    (k) => def.defaultRoles[k as keyof typeof def.defaultRoles] !== "none"
  ) as UserRole[];
}

function getRequiredFlagsForPermission(permission: PermissionKey): string[] {
  const def = PERMISSION_CATALOG[permission];
  if (!def) return [];
  return [...def.requiredModules, ...def.requiredFeatures];
}

/**
 * Route authorization metadata derived from the single App Access Central Registry.
 */
export const PROTECTED_ROUTES_METADATA: ProtectedRouteMetadata[] =
  APP_NAVIGATION_REGISTRY.map((item) => ({
    path: item.path,
    title: item.title,
    description: item.description,
    permission: item.permission,
    isNavMenu: item.showInSidebar,
    roles: getDefaultRolesForPermission(item.permission),
    features: getRequiredFlagsForPermission(item.permission),
  }));

export const EDITOR_ROUTES_METADATA: ProtectedRouteMetadata[] =
  EDITOR_ROUTE_REGISTRY.map((item) => ({
    path: item.path,
    title: item.title,
    description: item.description,
    permission: item.permission,
    extraPermissions: item.extraPermissions,
    isNavMenu: false,
    roles: getDefaultRolesForPermission(item.permission),
    features: [
      ...getRequiredFlagsForPermission(item.permission),
      ...(item.extraPermissions || []).flatMap(getRequiredFlagsForPermission),
    ],
  }));

export { ROLES };
