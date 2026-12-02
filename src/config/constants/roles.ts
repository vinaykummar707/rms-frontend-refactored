import type { CanonicalRoleName } from "@/core/access/types";

export const ROLES = {
  MASTER: "master",
  SUPER_ADMIN: "master",
  ORGANIZATION_ADMIN: "organization_admin",
  REGION_ADMIN: "region_admin",
  DEPOT_ADMIN: "depot_admin",
  USER: "user",
} as const;

export type RoleType = (typeof ROLES)[keyof typeof ROLES];
export type UserRole = RoleType;

export const ROLE_LABELS: Record<string, string> = {
  master: "Super Admin",
  super_admin: "Super Admin",
  organization_admin: "Organization Admin",
  region_admin: "Region Admin",
  depot_admin: "Depot Admin",
  user: "User",
};

/**
 * Normalizes raw role strings from Supabase or legacy tokens into canonical role slugs.
 * Removed roles ('guest', 'area_admin') return empty string so they cannot inherit privileges.
 */
export function normalizeRoleSlug(roleName?: string | null): CanonicalRoleName | "" {
  if (!roleName) return "";
  const slug = roleName.toLowerCase().trim().replace(/[\s-]+/g, "_");
  if (slug === "master" || slug === "super_admin") return "master";
  if (slug === "organization_admin" || slug === "org_admin") return "organization_admin";
  if (slug === "region_admin") return "region_admin";
  if (slug === "depot_admin") return "depot_admin";
  if (slug === "user") return "user";
  return "";
}

export const getRoleLabel = (roleName?: string | null): string => {
  if (!roleName) return "—";
  const lower = roleName.toLowerCase().trim();
  if (ROLE_LABELS[lower]) return ROLE_LABELS[lower];
  const canonical = normalizeRoleSlug(roleName);
  if (canonical && ROLE_LABELS[canonical]) return ROLE_LABELS[canonical];
  return roleName
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
};

export const getUserCreationRoleLabel = (roleName?: string | null): string => {
  const baseLabel = getRoleLabel(roleName);
  return baseLabel.replace(/\bAdmin\b/g, "User");
};
