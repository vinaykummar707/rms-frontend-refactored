import type { ReactNode } from "react";
import { useAccess } from "@/core/access/useAccess";
import type { PermissionKey } from "@/core/access/types";
import type { UserRole } from "@/config/constants/roles";
import { canAccessRole } from "@/core/authorization/permissions";
import { AccessRestrictedState } from "@/components/common/StateFeedback";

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

  const allowed = permission
    ? can(permission) && extraPermissions.every((p) => can(p))
    : canAccessRole(user, roles, accessProfile) &&
      (!features || features.length === 0 || features.some((f) => hasFeature(f)));

  if (!allowed) {
    return (
      <div className="flex h-full min-h-[300px] w-full items-center justify-center p-6">
        <AccessRestrictedState className="w-full max-w-md" />
      </div>
    );
  }

  return <>{children}</>;
}

