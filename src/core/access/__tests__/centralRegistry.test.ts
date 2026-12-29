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

    // STU users inherit modules directly from their organization (even if user.PAS is stale/false)
    const orgWithAll = makeOrg({ PIS: true, PAS: true, ITMS: true, v1_routes: true, v2_routes: true });
    const inheritedRegionAdmin = makeUser("region_admin", {
      PIS: true,
      PAS: false,
      organization: orgWithAll,
    });
    expect(resolveFeatureEnabled(inheritedRegionAdmin, "PIS")).toBe(true);
    expect(resolveFeatureEnabled(inheritedRegionAdmin, "PAS")).toBe(true);
    expect(evaluatePermission(inheritedRegionAdmin, PERMISSIONS.STOPS_AUDIO)).toBe(true);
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
    expect(evaluatePermission(regularUser, PERMISSIONS.BUSES_VIEW)).toBe(true);
    expect(getRolePermissionEntry(regularUser, PERMISSIONS.BUSES_VIEW).scope).toBe("own");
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

  it("shows expected sidebar navigation items when PIS, PAS, or ITMS modules are enabled on an organization", () => {
    const orgAdmin = makeUser("organization_admin", {
      // Simulate legacy users."PAS" = false column default on org_admin user
      PIS: true,
      PAS: false,
      ITMS: false,
    });

    const makeOrgAdminProfile = (features: Record<string, boolean>): AccessProfile => ({
      user_record_id: orgAdmin.id,
      role_id: orgAdmin.role_id,
      role_name: "organization_admin",
      customer_tier: "stu",
      default_route: "/home/dashboard",
      hierarchy_rank: 80,
      permissions: {
        "dashboard.view": { enabled: true, scope: "org" },
        "regions.view": { enabled: true, scope: "org" },
        "depots.view": { enabled: true, scope: "org" },
        "buses.view": { enabled: true, scope: "org" },
        "routes.view": { enabled: true, scope: "org" },
        "route_configuration.view": { enabled: true, scope: "org" },
        "stops.view": { enabled: true, scope: "org" },
        "premade_audios.view": { enabled: true, scope: "org" },
        "users.view": { enabled: true, scope: "org" },
      },
      org_features: features,
      effective_features: features,
    });

    const getSidebarIds = (profile: AccessProfile) =>
      APP_NAVIGATION_REGISTRY.filter(
        (item) => item.showInSidebar && evaluatePermission(orgAdmin, item.permission, profile)
      ).map((item) => item.id);

    // 1. PIS only: stops & premade-audios hidden
    const pisOnlyIds = getSidebarIds(
      makeOrgAdminProfile({ PIS: true, PAS: false, ITMS: false, premade_audios: false, dashboard: true })
    );
    expect(pisOnlyIds).toEqual(
      expect.arrayContaining(["dashboard", "regions", "depots", "buses", "routes", "users"])
    );
    expect(pisOnlyIds).not.toContain("stops");
    expect(pisOnlyIds).not.toContain("premade-audios");
    expect(pisOnlyIds).not.toContain("stage-audios");

    // 1b. Dashboard feature toggle disabled: dashboard hidden even when dashboard.view permission is granted
    const dashboardDisabledIds = getSidebarIds(
      makeOrgAdminProfile({ PIS: true, PAS: false, ITMS: false, dashboard: false })
    );
    expect(dashboardDisabledIds).not.toContain("dashboard");

    // 2. PAS enabled (+ premade_audios): stops & premade-audios visible
    const pasEnabledIds = getSidebarIds(
      makeOrgAdminProfile({ PIS: true, PAS: true, ITMS: false, premade_audios: true })
    );
    expect(pasEnabledIds).toEqual(
      expect.arrayContaining(["stops", "premade-audios"])
    );
    expect(pasEnabledIds).not.toContain("stage-audios");

    // 3. ITMS only: stops visible, premade-audios hidden (requires PAS)
    const itmsOnlyIds = getSidebarIds(
      makeOrgAdminProfile({ PIS: false, PAS: false, ITMS: true, premade_audios: false })
    );
    expect(itmsOnlyIds).toEqual(expect.arrayContaining(["stops"]));
    expect(itmsOnlyIds).not.toContain("premade-audios");
  });

  it("uses configured accessProfile.default_route when accessible and falls back safely when restricted", () => {
    const depotAdmin = makeUser("depot_admin");

    const customLandingProfile: AccessProfile = {
      user_record_id: depotAdmin.id,
      role_id: depotAdmin.role_id,
      role_name: "depot_admin",
      customer_tier: "stu",
      default_route: "/home/buses",
      hierarchy_rank: 40,
      permissions: {
        "buses.view": { enabled: true, scope: "depot" },
        "routes.view": { enabled: true, scope: "depot" },
      },
      org_features: {
        PIS: true,
        v2_routes: true,
      },
      effective_features: {
        PIS: true,
        v2_routes: true,
      },
    };

    expect(getDefaultRoute(depotAdmin, customLandingProfile)).toBe("/home/buses");

    // If buses.view is disabled while default_route still points to /home/buses,
    // fallback safely to an accessible route (/home/routes) instead of hitting RoleGuard.
    const restrictedLandingProfile: AccessProfile = {
      ...customLandingProfile,
      permissions: {
        "buses.view": { enabled: false, scope: "none" },
        "routes.view": { enabled: true, scope: "depot" },
      },
    };

    expect(getDefaultRoute(depotAdmin, restrictedLandingProfile)).toBe("/home/routes");

    // If even the legacy default (/home/routes) is disabled, pick the first accessible sidebar route.
    const onlyStopsProfile: AccessProfile = {
      ...customLandingProfile,
      default_route: "/home/dashboard",
      permissions: {
        "dashboard.view": { enabled: false, scope: "none" },
        "buses.view": { enabled: false, scope: "none" },
        "routes.view": { enabled: false, scope: "none" },
        "route_assignments.view": { enabled: false, scope: "none" },
        "stops.view": { enabled: true, scope: "depot" },
      },
      org_features: { PIS: true, PAS: true },
      effective_features: { PIS: true, PAS: true },
    };

    expect(getDefaultRoute(depotAdmin, onlyStopsProfile)).toBe("/home/stops");
  });

  it("verifies Regular Customer and STU module access across PIS-only, PAS-only, and PIS+PAS", () => {
    // Regular Customer — PIS only
    const regularPisOnly = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
      PIS: true,
      PAS: false,
      ITMS: false,
      v1_routes: false,
      v2_routes: true,
    });
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.REGULAR_ROUTES_VIEW)).toBe(true);
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.REGULAR_ROUTES_MANAGE)).toBe(true);
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.ROUTES_V2)).toBe(true);
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.ROUTES_WIFI_TRANSFER)).toBe(true);
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.STOPS_VIEW)).toBe(false);
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.STOPS_MANAGE)).toBe(false);
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.STOPS_AUDIO)).toBe(false);
    expect(evaluatePermission(regularPisOnly, PERMISSIONS.BUS_KIOSK_VIEW)).toBe(false);
    expect(resolveFeatureEnabled(regularPisOnly, FEATURES.STOP_SIMULATOR)).toBe(false);

    // Regular Customer — PAS only
    const regularPasOnly = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
      PIS: false,
      PAS: true,
      ITMS: false,
      v1_routes: false,
      v2_routes: true,
    });
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.REGULAR_ROUTES_VIEW)).toBe(true);
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.ROUTES_V2)).toBe(true);
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.ROUTES_V1)).toBe(false);
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.ROUTES_WIFI_TRANSFER)).toBe(false);
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.STOPS_VIEW)).toBe(true);
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.STOPS_MANAGE)).toBe(true);
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.STOPS_AUDIO)).toBe(true);
    expect(evaluatePermission(regularPasOnly, PERMISSIONS.BUS_KIOSK_VIEW)).toBe(true);
    expect(resolveFeatureEnabled(regularPasOnly, FEATURES.STOP_SIMULATOR)).toBe(true);
    expect(resolveFeatureEnabled(regularPasOnly, FEATURES.PREMADE_AUDIOS)).toBe(true);

    // Regular Customer — PIS + PAS
    const regularPisPas = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
      PIS: true,
      PAS: true,
      ITMS: false,
      v1_routes: true,
      v2_routes: true,
    });
    expect(evaluatePermission(regularPisPas, PERMISSIONS.ROUTES_V1)).toBe(true);
    expect(evaluatePermission(regularPisPas, PERMISSIONS.ROUTES_V2)).toBe(true);
    expect(evaluatePermission(regularPisPas, PERMISSIONS.ROUTES_WIFI_TRANSFER)).toBe(true);
    expect(evaluatePermission(regularPisPas, PERMISSIONS.STOPS_VIEW)).toBe(true);
    expect(evaluatePermission(regularPisPas, PERMISSIONS.BUS_KIOSK_VIEW)).toBe(true);
    expect(evaluatePermission(regularPisPas, PERMISSIONS.DASHBOARD_VIEW)).toBe(false);
    expect(evaluatePermission(regularPisPas, PERMISSIONS.BUSES_VIEW)).toBe(true);

    // STU Depot Admin — PAS only
    const depotPasOnly = makeUser("depot_admin", {
      organization: makeOrg({ PIS: false, PAS: true, ITMS: false, v1_routes: false, v2_routes: true }),
    });
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.ROUTES_VIEW)).toBe(true);
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.ROUTES_V2)).toBe(true);
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.ROUTES_V1)).toBe(false);
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.ROUTES_WIFI_TRANSFER)).toBe(false);
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.STOPS_VIEW)).toBe(true);
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.STOPS_AUDIO)).toBe(true);
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.BUS_KIOSK_VIEW)).toBe(true);
    expect(evaluatePermission(depotPasOnly, PERMISSIONS.USERS_VIEW)).toBe(false);
  });

  it("groups sidebar navigation links by module and admin access", () => {
    const byId = new Map(APP_NAVIGATION_REGISTRY.map((item) => [item.id, item]));
    expect(byId.get("dashboard")?.group).toBe("overview");
    expect(byId.get("routes")?.group).toBe("routes");
    expect(byId.get("regular-routes")?.group).toBe("routes");
    expect(byId.get("route-assignments")?.group).toBe("routes");
    expect(byId.get("regions")?.group).toBe("routes");
    expect(byId.get("depots")?.group).toBe("routes");
    expect(byId.get("stops")?.group).toBe("pas");
    expect(byId.get("premade-audios")?.group).toBe("pas");
    expect(byId.get("stage-audios")?.group).toBe("pas");
    expect(byId.get("bus-kiosk")?.group).toBe("pas");
    expect(byId.get("buses")?.group).toBe("fleet");
    expect(byId.get("organizations")?.group).toBe("administration");
    expect(byId.get("regular-customers")?.group).toBe("administration");
    expect(byId.get("users")?.group).toBe("administration");
    expect(byId.get("roles")?.group).toBe("system");
    expect(byId.get("fonts")?.group).toBe("system");
  });

  it("gates Route Assignments across all 5 roles and respects the route_assignments feature toggle", () => {
    const master = makeUser("master", { organization: null, organization_id: null });
    const orgAdmin = makeUser("organization_admin");
    const regionAdmin = makeUser("region_admin");
    const depotAdmin = makeUser("depot_admin");
    const regularUser = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
      PIS: true,
      PAS: false,
      ITMS: false,
    });

    expect(evaluatePermission(master, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW)).toBe(true);
    expect(evaluatePermission(master, PERMISSIONS.ROUTE_ASSIGNMENTS_MANAGE)).toBe(true);
    expect(evaluatePermission(orgAdmin, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW)).toBe(true);
    expect(getRolePermissionEntry(orgAdmin, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW).scope).toBe("org");
    expect(evaluatePermission(regionAdmin, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW)).toBe(true);
    expect(getRolePermissionEntry(regionAdmin, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW).scope).toBe("region");
    expect(evaluatePermission(depotAdmin, PERMISSIONS.ROUTE_ASSIGNMENTS_MANAGE)).toBe(true);
    expect(getRolePermissionEntry(depotAdmin, PERMISSIONS.ROUTE_ASSIGNMENTS_MANAGE).scope).toBe("depot");
    expect(evaluatePermission(regularUser, PERMISSIONS.ROUTE_ASSIGNMENTS_MANAGE)).toBe(true);
    expect(getRolePermissionEntry(regularUser, PERMISSIONS.ROUTE_ASSIGNMENTS_MANAGE).scope).toBe("own");

    const disabledForOrgProfile: AccessProfile = {
      user_record_id: depotAdmin.id,
      role_id: depotAdmin.role_id,
      role_name: "depot_admin",
      customer_tier: "stu",
      default_route: "/home/routes",
      hierarchy_rank: 40,
      permissions: {
        "route_assignments.view": { enabled: true, scope: "depot" },
        "route_assignments.manage": { enabled: true, scope: "depot" },
      },
      org_features: { PIS: true, route_assignments: false },
      effective_features: { PIS: true, route_assignments: false },
    };

    expect(
      evaluatePermission(depotAdmin, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW, disabledForOrgProfile)
    ).toBe(false);
    expect(
      resolveFeatureEnabled(depotAdmin, FEATURES.ROUTE_ASSIGNMENTS, disabledForOrgProfile)
    ).toBe(false);

    const disabledForRegularProfile: AccessProfile = {
      user_record_id: regularUser.id,
      role_id: regularUser.role_id,
      role_name: "user",
      customer_tier: "regular",
      default_route: "/home/regular-routes",
      hierarchy_rank: 20,
      permissions: {
        "route_assignments.view": { enabled: true, scope: "own" },
        "route_assignments.manage": { enabled: true, scope: "own" },
      },
      org_features: {},
      effective_features: { PIS: true, route_assignments: false },
    };

    expect(
      evaluatePermission(regularUser, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW, disabledForRegularProfile)
    ).toBe(false);
    expect(
      evaluatePermission(master, PERMISSIONS.ROUTE_ASSIGNMENTS_VIEW)
    ).toBe(true);
  });

  it("gates Wi-Fi Device & OTA across roles and respects the wifi_ota_update feature flag", () => {
    const master = makeUser("master", { organization: null, organization_id: null });
    const depotAdmin = makeUser("depot_admin");
    const regularUser = makeUser("user", {
      customer_type: "regular",
      organization: null,
      organization_id: null,
      PIS: true,
      PAS: false,
      ITMS: false,
    });

    expect(evaluatePermission(master, PERMISSIONS.WIFI_DEVICE_VIEW)).toBe(true);
    expect(evaluatePermission(master, PERMISSIONS.WIFI_DEVICE_MANAGE)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.WIFI_DEVICE_VIEW)).toBe(true);
    expect(evaluatePermission(depotAdmin, PERMISSIONS.WIFI_DEVICE_MANAGE)).toBe(true);
    expect(evaluatePermission(regularUser, PERMISSIONS.WIFI_DEVICE_VIEW)).toBe(true);
    expect(evaluatePermission(regularUser, PERMISSIONS.WIFI_DEVICE_MANAGE)).toBe(true);

    const disabledForOrgProfile: AccessProfile = {
      user_record_id: depotAdmin.id,
      role_id: depotAdmin.role_id,
      role_name: "depot_admin",
      customer_tier: "stu",
      default_route: "/home/routes",
      hierarchy_rank: 40,
      permissions: {
        "wifi_device.view": { enabled: true, scope: "depot" },
        "wifi_device.manage": { enabled: true, scope: "depot" },
      },
      org_features: { PIS: true, wifi_ota_update: false },
      effective_features: { PIS: true, wifi_ota_update: false },
    };

    expect(
      evaluatePermission(depotAdmin, PERMISSIONS.WIFI_DEVICE_VIEW, disabledForOrgProfile)
    ).toBe(false);
    expect(
      resolveFeatureEnabled(depotAdmin, FEATURES.WIFI_OTA_UPDATE, disabledForOrgProfile)
    ).toBe(false);
  });
});
