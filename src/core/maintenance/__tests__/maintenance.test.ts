import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APP_NAVIGATION_REGISTRY } from "@/core/access/registry";
import {
  GLOBAL_MAINTENANCE_KEY,
  PAGE_MAINTENANCE_TARGET_MAP,
  PAGE_MAINTENANCE_TARGETS,
  ROUTE_EDITOR_MAINTENANCE_KEY,
  buildMaintenanceMap,
  resolveMaintenanceState,
} from "../maintenanceRegistry";

describe("Maintenance Registry & Independent Page Coverage", () => {
  it("registers every APP_NAVIGATION_REGISTRY page plus independent route-editor target", () => {
    expect(PAGE_MAINTENANCE_TARGETS).toHaveLength(
      APP_NAVIGATION_REGISTRY.length + 1
    );

    for (const navItem of APP_NAVIGATION_REGISTRY) {
      expect(PAGE_MAINTENANCE_TARGET_MAP[navItem.id]).toBeDefined();
      expect(PAGE_MAINTENANCE_TARGET_MAP[navItem.id].path).toBe(navItem.fullPath);
    }

    expect(PAGE_MAINTENANCE_TARGET_MAP[ROUTE_EDITOR_MAINTENANCE_KEY]).toBeDefined();
  });

  it("builds a complete default map and preserves Supabase overrides", () => {
    const map = buildMaintenanceMap([
      {
        key: "routes",
        scope: "page",
        label: "Routes",
        is_enabled: true,
        title: "Routes Upgrade",
        message: "Upgrading route export engine",
        estimated_end_at: "2026-12-02T16:00:00.000Z",
      },
    ]);

    expect(map[GLOBAL_MAINTENANCE_KEY].is_enabled).toBe(false);
    expect(map.routes.is_enabled).toBe(true);
    expect(map.routes.title).toBe("Routes Upgrade");
    expect(map.routes.message).toBe("Upgrading route export engine");
    expect(map[ROUTE_EDITOR_MAINTENANCE_KEY].is_enabled).toBe(false);
    expect(map.stops.is_enabled).toBe(false);
  });
});

describe("Maintenance Evaluation, Independence & Master Bypass", () => {
  it("keeps everything accessible when global and target page flags are disabled", () => {
    const map = buildMaintenanceMap([]);

    expect(resolveMaintenanceState(map, "stops", false)).toEqual({
      isGlobalActive: false,
      isPageActive: false,
      blocked: false,
      bypassed: false,
      activeScope: null,
      activeRecord: null,
    });
  });

  it("blocks non-master users across every page when global maintenance is enabled, while master always bypasses", () => {
    const map = buildMaintenanceMap([
      {
        key: GLOBAL_MAINTENANCE_KEY,
        scope: "global",
        label: "Entire Application",
        is_enabled: true,
        title: "System Maintenance",
        message: "Scheduled DB upgrade",
      },
    ]);

    const nonMasterDashboard = resolveMaintenanceState(map, "dashboard", false);
    expect(nonMasterDashboard.blocked).toBe(true);
    expect(nonMasterDashboard.bypassed).toBe(false);
    expect(nonMasterDashboard.activeScope).toBe("global");
    expect(nonMasterDashboard.activeRecord?.title).toBe("System Maintenance");

    const nonMasterEditor = resolveMaintenanceState(
      map,
      ROUTE_EDITOR_MAINTENANCE_KEY,
      false
    );
    expect(nonMasterEditor.blocked).toBe(true);
    expect(nonMasterEditor.activeScope).toBe("global");

    const masterResult = resolveMaintenanceState(map, "dashboard", true);
    expect(masterResult.blocked).toBe(false);
    expect(masterResult.bypassed).toBe(true);
    expect(masterResult.isGlobalActive).toBe(true);
  });

  it("enforces per-page maintenance independently without affecting sibling pages or editor", () => {
    const map = buildMaintenanceMap([
      {
        key: "routes",
        scope: "page",
        label: "Routes",
        is_enabled: true,
        message: "Routes module maintenance",
      },
    ]);

    const routesBlocked = resolveMaintenanceState(map, "routes", false);
    expect(routesBlocked.blocked).toBe(true);
    expect(routesBlocked.activeScope).toBe("page");
    expect(routesBlocked.activeRecord?.message).toBe("Routes module maintenance");

    // Sibling pages and standalone route editor remain live
    expect(resolveMaintenanceState(map, "regular-routes", false).blocked).toBe(false);
    expect(
      resolveMaintenanceState(map, ROUTE_EDITOR_MAINTENANCE_KEY, false).blocked
    ).toBe(false);
    expect(resolveMaintenanceState(map, "stops", false).blocked).toBe(false);

    // Master always bypasses even when page maintenance is enabled
    const masterOnRoutes = resolveMaintenanceState(map, "routes", true);
    expect(masterOnRoutes.blocked).toBe(false);
    expect(masterOnRoutes.bypassed).toBe(true);
    expect(masterOnRoutes.isPageActive).toBe(true);
  });

  it("enforces route-editor independently without blocking routes or regular-routes", () => {
    const map = buildMaintenanceMap([
      {
        key: ROUTE_EDITOR_MAINTENANCE_KEY,
        scope: "page",
        label: "Route Builder / Studio",
        is_enabled: true,
      },
    ]);

    expect(
      resolveMaintenanceState(map, ROUTE_EDITOR_MAINTENANCE_KEY, false).blocked
    ).toBe(true);
    expect(resolveMaintenanceState(map, "routes", false).blocked).toBe(false);
    expect(resolveMaintenanceState(map, "regular-routes", false).blocked).toBe(false);
    expect(
      resolveMaintenanceState(map, ROUTE_EDITOR_MAINTENANCE_KEY, true).blocked
    ).toBe(false);
  });
});

describe("Supabase Maintenance Migration Parity", () => {
  it("seeds global and every registered page key cleanly with RLS and realtime", () => {
    const migrationsDir = path.resolve(
      import.meta.dirname,
      "../../../../supabase/migrations"
    );
    const baseSql = fs.readFileSync(
      path.join(migrationsDir, "20261204_create_maintenance_settings.sql"),
      "utf8"
    );
    const allMigrationsSql = fs
      .readdirSync(migrationsDir)
      .filter((name) => name.endsWith(".sql"))
      .map((name) => fs.readFileSync(path.join(migrationsDir, name), "utf8"))
      .join("\n");

    expect(baseSql).toContain("CREATE TABLE IF NOT EXISTS public.app_maintenance");
    expect(baseSql).toContain(`('${GLOBAL_MAINTENANCE_KEY}'`);
    for (const target of PAGE_MAINTENANCE_TARGETS) {
      expect(allMigrationsSql, `Missing seed row for ${target.key}`).toContain(
        `('${target.key}'`
      );
    }
    expect(baseSql).toContain("public.auth_is_super_admin()");
    expect(baseSql).toContain("key = '__global__'");
    expect(baseSql).toContain("supabase_realtime ADD TABLE public.app_maintenance");
  });
});
