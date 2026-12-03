import { describe, it, expect } from "vitest";
import { normalizeRoleSlug } from "@/config/constants/roles";
import {
  APP_NAVIGATION_REGISTRY,
  EDITOR_ROUTE_REGISTRY,
  FEATURES,
  PERMISSIONS,
} from "../registry";
import {
  canManageTargetRole,
  evaluatePermission,
  getDefaultRoute,
  getRolePermissionEntry,
  resolveFeatureEnabled,
} from "../evaluator";
import type { AccessProfile } from "../types";
import type { ILoggedUser } from "@/shared/types/user";

const makeOrg = (overrides: Record<string, any> = {}) => ({
  id: "org-1",
  name: "KSRTC",
  email: "info@ksrtc.gov.in",
  logo: null,
  phone: "9999999999",
  created_at: "2026-01-01T00:00:00Z",
  active: true,
  PIS: true,
  PAS: true,
  ITMS: false,
  v1_routes: false,
  v2_routes: true,
  ...overrides,
});

const makeUser = (
  roleName: string,
  overrides: Record<string, any> = {}
): ILoggedUser =>
  ({
    id: `u-${roleName}`,
    user_id: `auth-${roleName}`,
    email: `${roleName}@ksrtc.gov.in`,
    active: true,
    organization_id: "org-1",
    region_id: "reg-1",
    depot_id: "dep-1",
    role_id: `role-${roleName}`,
    role: { id: `role-${roleName}`, name: roleName },
    customer_type: "stu",
    organization: makeOrg(),
    ...overrides,
  }) as unknown as ILoggedUser;

describe("App Access Central Registry & Evaluator", () => {
  it("normalizes active roles and rejects removed roles (guest, area_admin)", () => {
    expect(normalizeRoleSlug("master")).toBe("master");
    expect(normalizeRoleSlug("super_admin")).toBe("master");
    expect(normalizeRoleSlug("organization_admin")).toBe("organization_admin");
    expect(normalizeRoleSlug("region_admin")).toBe("region_admin");
    expect(normalizeRoleSlug("depot_admin")).toBe("depot_admin");
    expect(normalizeRoleSlug("user")).toBe("user");

    expect(normalizeRoleSlug("guest")).toBe("");
    expect(normalizeRoleSlug("area_admin")).toBe("");
  });

  it("denies removed roles across all permissions", () => {
    const guestUser = makeUser("guest");
    const areaAdmin = makeUser("area_admin");

    expect(evaluatePermission(guestUser, PERMISSIONS.ORGANIZATIONS_VIEW)).toBe(false);
    expect(evaluatePermission(guestUser, PERMISSIONS.ROUTES_VIEW)).toBe(false);
    expect(evaluatePermission(areaAdmin, PERMISSIONS.DASHBOARD_VIEW)).toBe(false);
    expect(evaluatePermission(areaAdmin, PERMISSIONS.ROUTES_VIEW)).toBe(false);
  });

  it("restricts User Management strictly to master, organization_admin, and region_admin", () => {
    const master = makeUser("master", { organization: null, organization_id: null });
    const orgAdmin = makeUser("organization_admin");
    const regionAdmin = makeUser("region_admin");
    const depotAdmin = makeUser("depot_admin");
    const regularUser = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
    });

    expect(evaluatePermission(master, PERMISSIONS.USERS_VIEW)).toBe(true);
    expect(evaluatePermission(orgAdmin, PERMISSIONS.USERS_MANAGE)).toBe(true);
    expect(evaluatePermission(regionAdmin, PERMISSIONS.USERS_MANAGE)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.USERS_VIEW)).toBe(false);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.USERS_MANAGE)).toBe(false);
    expect(evaluatePermission(regularUser, PERMISSIONS.USERS_VIEW)).toBe(false);

    // Assignable target role hierarchy
    expect(canManageTargetRole(master, "organization_admin")).toBe(true);
    expect(canManageTargetRole(master, "guest")).toBe(false);
    expect(canManageTargetRole(master, "area_admin")).toBe(false);
    expect(canManageTargetRole(orgAdmin, "region_admin")).toBe(true);
    expect(canManageTargetRole(orgAdmin, "depot_admin")).toBe(true);
    expect(canManageTargetRole(regionAdmin, "depot_admin")).toBe(true);
    expect(canManageTargetRole(depotAdmin, "depot_admin")).toBe(false);
    expect(canManageTargetRole(depotAdmin, "user")).toBe(false);
  });

  it("enforces organization module/feature toggles as the ceiling for STU users", () => {
    const orgWithoutPIS = makeOrg({ PIS: false, PAS: true, v1_routes: false, v2_routes: false });
    // Even if user row has stale PIS=true / v2_routes=true, org ceiling blocks it
    const orgAdminWithStaleUserFlag = makeUser("organization_admin", {
      PIS: true,
      PAS: true,
      v2_routes: true,
      organization: orgWithoutPIS,
    });

    expect(resolveFeatureEnabled(orgAdminWithStaleUserFlag, "PIS")).toBe(false);
    expect(resolveFeatureEnabled(orgAdminWithStaleUserFlag, "PAS")).toBe(true);
    expect(evaluatePermission(orgAdminWithStaleUserFlag, PERMISSIONS.ROUTES_V2)).toBe(false);
    // Users & Dashboard remain accessible even when PIS is disabled on the organization
    expect(evaluatePermission(orgAdminWithStaleUserFlag, PERMISSIONS.USERS_VIEW)).toBe(true);
    expect(evaluatePermission(orgAdminWithStaleUserFlag, PERMISSIONS.DASHBOARD_VIEW)).toBe(true);
    expect(evaluatePermission(orgAdminWithStaleUserFlag, PERMISSIONS.STOPS_VIEW)).toBe(true);

    // User override can further restrict a module enabled on the org
    const orgWithAll = makeOrg({ PIS: true, PAS: true, ITMS: true, v1_routes: true, v2_routes: true });
    const restrictedRegionAdmin = makeUser("region_admin", {
      PIS: true,
      PAS: false,
      organization: orgWithAll,
    });
    expect(resolveFeatureEnabled(restrictedRegionAdmin, "PIS")).toBe(true);
    expect(resolveFeatureEnabled(restrictedRegionAdmin, "PAS")).toBe(false);
    expect(evaluatePermission(restrictedRegionAdmin, PERMISSIONS.STOPS_AUDIO)).toBe(false);
  });

  it("uses hydrated Supabase AccessProfile permissions and scopes when present", () => {
    const depotAdmin = makeUser("depot_admin");

    const customProfile: AccessProfile = {
      user_record_id: depotAdmin.id,
      role_id: depotAdmin.role_id,
      role_name: "depot_admin",
      customer_tier: "stu",
      default_route: "/home/routes",
      hierarchy_rank: 40,
      permissions: {
        "routes.view": { enabled: true, scope: "depot" },
        // Hypothetical Supabase toggle revoking routes.manage while keeping view
        "routes.manage": { enabled: false, scope: "none" },
      },
      org_features: {
        PIS: true,
        PAS: false,
        v2_routes: true,
      },
      effective_features: {
        PIS: true,
        PAS: false,
        v2_routes: true,
      },
    };

    expect(evaluatePermission(depotAdmin, PERMISSIONS.ROUTES_VIEW, customProfile)).toBe(true);
    expect(getRolePermissionEntry(depotAdmin, PERMISSIONS.ROUTES_VIEW, customProfile).scope).toBe(
      "depot"
    );
    expect(evaluatePermission(depotAdmin, PERMISSIONS.ROUTES_MANAGE, customProfile)).toBe(false);
    expect(getDefaultRoute(depotAdmin, customProfile)).toBe("/home/routes");
  });

  it("keeps navigation & editor registries backed by valid permission keys", () => {
    for (const item of APP_NAVIGATION_REGISTRY) {
      expect(item.permission).toBeTruthy();
    }
    for (const editor of EDITOR_ROUTE_REGISTRY) {
      expect(editor.permission).toBeTruthy();
      expect(editor.extraPermissions?.length).toBeGreaterThan(0);
    }
  });

  it("gates granular sub-feature toggles (wifi_transfer, tts_studio, stop_simulator, font_configuration)", () => {
    const depotAdmin = makeUser("depot_admin");

    const toggledOffProfile: AccessProfile = {
      user_record_id: depotAdmin.id,
      role_id: depotAdmin.role_id,
      role_name: "depot_admin",
      customer_tier: "stu",
      default_route: "/home/routes",
      hierarchy_rank: 40,
      permissions: {
        "routes.view": { enabled: true, scope: "depot" },
        "routes.v2": { enabled: true, scope: "depot" },
        "routes.wifi_transfer": { enabled: true, scope: "depot" },
        "stops.view": { enabled: true, scope: "depot" },
        "stops.audio": { enabled: true, scope: "depot" },
      },
      org_features: {
        PIS: true,
        PAS: true,
        v2_routes: true,
        wifi_transfer: false,
        tts_studio: false,
        stop_simulator: false,
        font_configuration: false,
      },
      effective_features: {
        PIS: true,
        PAS: true,
        v2_routes: true,
        wifi_transfer: false,
        tts_studio: false,
        stop_simulator: false,
        font_configuration: false,
      },
    };

    expect(evaluatePermission(depotAdmin, PERMISSIONS.ROUTES_VIEW, toggledOffProfile)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.ROUTES_V2, toggledOffProfile)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.ROUTES_WIFI_TRANSFER, toggledOffProfile)).toBe(
      false
    );
    expect(evaluatePermission(depotAdmin, PERMISSIONS.STOPS_VIEW, toggledOffProfile)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.STOPS_AUDIO, toggledOffProfile)).toBe(false);
    expect(resolveFeatureEnabled(depotAdmin, FEATURES.STOP_SIMULATOR, toggledOffProfile)).toBe(
      false
    );
    expect(resolveFeatureEnabled(depotAdmin, FEATURES.FONT_CONFIGURATION, toggledOffProfile)).toBe(
      false
    );
  });

  it("enforces Bus Registry permissions and scopes across roles and modules", () => {
    const master = makeUser("master", { organization: null, organization_id: null });
    const orgAdmin = makeUser("organization_admin");
    const regionAdmin = makeUser("region_admin");
    const depotAdmin = makeUser("depot_admin");
    const regularUser = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
    });
    const noModulesOrgAdmin = makeUser("organization_admin", {
      organization: makeOrg({ PIS: false, PAS: false, ITMS: false }),
    });

    expect(evaluatePermission(master, PERMISSIONS.BUSES_VIEW)).toBe(true);
    expect(evaluatePermission(master, PERMISSIONS.BUSES_MANAGE)).toBe(true);
    expect(evaluatePermission(orgAdmin, PERMISSIONS.BUSES_VIEW)).toBe(true);
    expect(evaluatePermission(orgAdmin, PERMISSIONS.BUSES_MANAGE)).toBe(true);
    expect(evaluatePermission(regionAdmin, PERMISSIONS.BUSES_VIEW)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.BUSES_VIEW)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.BUSES_MANAGE)).toBe(true);
    expect(getRolePermissionEntry(depotAdmin, PERMISSIONS.BUSES_VIEW).scope).toBe("depot");
    expect(evaluatePermission(regularUser, PERMISSIONS.BUSES_VIEW)).toBe(false);
    expect(evaluatePermission(noModulesOrgAdmin, PERMISSIONS.BUSES_VIEW)).toBe(false);
  });

  it("gates organization and master Premade Audios access via PAS module and premade_audios feature toggle", () => {
    const master = makeUser("master", { organization: null, organization_id: null });
    const orgAdminPasOn = makeUser("organization_admin", {
      organization: makeOrg({ PIS: true, PAS: true }),
    });
    const orgAdminPasOff = makeUser("organization_admin", {
      organization: makeOrg({ PIS: true, PAS: false }),
    });
    const depotAdmin = makeUser("depot_admin", {
      organization: makeOrg({ PIS: true, PAS: true }),
    });
    const regularUser = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
    });

    expect(evaluatePermission(master, PERMISSIONS.PREMADE_AUDIOS_VIEW)).toBe(true);
    expect(evaluatePermission(master, PERMISSIONS.PREMADE_AUDIOS_MANAGE)).toBe(true);
    expect(evaluatePermission(orgAdminPasOn, PERMISSIONS.PREMADE_AUDIOS_VIEW)).toBe(true);
    expect(evaluatePermission(orgAdminPasOn, PERMISSIONS.PREMADE_AUDIOS_MANAGE)).toBe(true);
    expect(evaluatePermission(orgAdminPasOff, PERMISSIONS.PREMADE_AUDIOS_VIEW)).toBe(false);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.PREMADE_AUDIOS_VIEW)).toBe(false);
    expect(evaluatePermission(regularUser, PERMISSIONS.PREMADE_AUDIOS_VIEW)).toBe(false);

    const toggledOffProfile: AccessProfile = {
      user_record_id: orgAdminPasOn.id,
      role_id: orgAdminPasOn.role_id,
      role_name: "organization_admin",
      customer_tier: "stu",
      default_route: "/home/dashboard",
      hierarchy_rank: 80,
      permissions: {
        "premade_audios.view": { enabled: true, scope: "org" },
        "premade_audios.manage": { enabled: true, scope: "org" },
      },
      org_features: {
        PAS: true,
        premade_audios: false,
      },
      effective_features: {
        PAS: true,
        premade_audios: false,
      },
    };

    expect(evaluatePermission(orgAdminPasOn, PERMISSIONS.PREMADE_AUDIOS_VIEW, toggledOffProfile)).toBe(
      false
    );
    expect(resolveFeatureEnabled(orgAdminPasOn, FEATURES.PREMADE_AUDIOS, toggledOffProfile)).toBe(
      false
    );
    expect(evaluatePermission(master, PERMISSIONS.PREMADE_AUDIOS_VIEW)).toBe(true);
  });
});
