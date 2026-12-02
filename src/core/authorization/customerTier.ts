import type { ILoggedUser, IUser } from "@/shared/types/user";
import type { AccessProfile } from "@/core/access/types";
import {
  getDefaultRoute,
  isRegularCustomerUser,
  isSTUCustomerUser,
  isSuperAdminUser,
} from "@/core/access/evaluator";

export type CustomerTier = "super_admin" | "regular" | "stu";

/**
 * Checks if the logged in user is Navitronix Super Admin ('master' or 'super_admin').
 */
export function isSuperAdmin(
  user: ILoggedUser | IUser | null | undefined,
  accessProfile?: AccessProfile | null
): boolean {
  return isSuperAdminUser(user as ILoggedUser, accessProfile);
}

/**
 * Checks if the user is a Regular Customer (independent body builder, freelancer).
 */
export function isRegularCustomer(
  user: ILoggedUser | IUser | null | undefined,
  accessProfile?: AccessProfile | null
): boolean {
  return isRegularCustomerUser(user as ILoggedUser, accessProfile);
}

/**
 * Checks if the user is an STU Customer (organized State Transport Undertaking).
 */
export function isSTUCustomer(
  user: ILoggedUser | IUser | null | undefined,
  accessProfile?: AccessProfile | null
): boolean {
  return isSTUCustomerUser(user as ILoggedUser, accessProfile);
}

/**
 * Resolves the primary customer tier of the user.
 */
export function getCustomerTier(
  user: ILoggedUser | IUser | null | undefined,
  accessProfile?: AccessProfile | null
): CustomerTier {
  if (isSuperAdmin(user, accessProfile)) return "super_admin";
  if (isRegularCustomer(user, accessProfile)) return "regular";
  return "stu";
}

/**
 * Resolves the default landing route for a logged-in user.
 */
export function getDefaultRouteForUser(
  currentUser: ILoggedUser | IUser | null | undefined,
  accessProfile?: AccessProfile | null
): string {
  if (!currentUser) return "/login";
  return getDefaultRoute(currentUser as ILoggedUser, accessProfile);
}
