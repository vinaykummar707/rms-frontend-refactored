import type { ReactNode } from "react";
import { useAccess } from "@/core/access/useAccess";
import type { PermissionKey } from "@/core/access/types";
import type { UserRole } from "@/config/constants/roles";
import { canAccessRole } from "@/core/authorization/permissions";

interface RoleGuardProps {
  /** Authoritative central access permissions (recommended) */
  permission?: PermissionKey;
  extraPermissions?: readonly PermissionKey[];
  /** Legacy fallback props kept for backwards compatibility */
  roles?: readonly (UserRole | string)[];
  features?: readonly string[];
  children: ReactNode;
}

export function RoleGuard({
  permission,
  extraPermissions = [],
  roles = [],
  features = [],
  children,
}: RoleGuardProps) {
  const { user, accessProfile, can, hasFeature } = useAccess();

  let allowed = true;

  if (permission) {
    allowed = can(permission) && extraPermissions.every((p) => can(p));
  } else {
    const hasRoleAccess = canAccessRole(user, roles, accessProfile);
    const hasFeatureAccess =
      !features || features.length === 0
        ? true
        : features.some((f) => hasFeature(f));
    allowed = hasRoleAccess && hasFeatureAccess;
  }

  if (!allowed) {
    return (
      <div className="flex h-full w-full min-h-[300px] flex-col items-center justify-center gap-2 p-6 text-center">
        <h2 className="text-xl font-semibold text-foreground">Access Denied</h2>
        <p className="text-sm text-muted-foreground">
          You do not have permission to view this content or feature.
        </p>
      </div>
    );
  }

  return <>{children}</>;
}

