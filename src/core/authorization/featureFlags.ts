import type { ILoggedUser } from "@/shared/types/user";
import type { AccessProfile } from "@/core/access/types";
import { resolveFeatureEnabled } from "@/core/access/evaluator";

/**
 * Checks if a user has access to a specific feature/module flag via the Central Access Evaluator.
 * Enforces organization entitlement ceiling for STU users.
 */
export function hasUserFeature(
  user: ILoggedUser | null | undefined,
  feature: string,
  accessProfile?: AccessProfile | null
): boolean {
  return resolveFeatureEnabled(user, feature, accessProfile);
}

/**
 * Returns an object containing the user's route capabilities:
 * - hasV1Routes: can create/export V1 routes
 * - hasV2Routes: can create/export V2 routes
 * - isDualUser: can create/export both V1 and V2 routes
 * - isV1Only: can ONLY create/export V1 routes
 * - isV2Only: can ONLY create/export V2 routes
 */
export function getUserRouteAccess(
  user: ILoggedUser | null | undefined,
  accessProfile?: AccessProfile | null
) {
  const hasV1 = hasUserFeature(user, "v1_routes", accessProfile);
  const hasV2 = hasUserFeature(user, "v2_routes", accessProfile);

  return {
    hasV1Routes: hasV1,
    hasV2Routes: hasV2,
    isDualUser: hasV1 && hasV2,
    isV1Only: hasV1 && !hasV2,
    isV2Only: hasV2 && !hasV1,
  };
}
