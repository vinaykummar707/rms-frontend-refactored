import { APP_NAVIGATION_REGISTRY } from "@/core/access/registry";
import { ROUTES } from "@/navigation/routes";
import type {
  MaintenanceKey,
  MaintenancePageKey,
  MaintenanceRecord,
  MaintenanceTargetDefinition,
  ResolvedMaintenanceState,
} from "./types";

export const GLOBAL_MAINTENANCE_KEY = "__global__" as const;
export const ROUTE_EDITOR_MAINTENANCE_KEY: MaintenancePageKey = "route-editor";

export const GLOBAL_MAINTENANCE_DEFAULT: MaintenanceRecord = {
  key: GLOBAL_MAINTENANCE_KEY,
  scope: "global",
  label: "Entire Application",
  description:
    "Platform-wide maintenance lock across all non-master portals and standalone editors.",
  is_enabled: false,
  title: null,
  message: null,
  estimated_end_at: null,
};

/**
 * Authoritative catalog of every independently toggleable page & standalone editor workspace.
 */
export const PAGE_MAINTENANCE_TARGETS: readonly MaintenanceTargetDefinition[] = [
  ...APP_NAVIGATION_REGISTRY.map((item) => ({
    key: item.id as MaintenancePageKey,
    label: item.title,
    path: item.fullPath,
    group: item.group,
    description: item.description,
  })),
  {
    key: ROUTE_EDITOR_MAINTENANCE_KEY,
    label: "Route Builder / Studio",
    path: `${ROUTES.ROUTES_CREATE_V2} / ${ROUTES.ROUTES_CREATE_V1}`,
    group: "operations",
    description: "Standalone V1 & V2 LED signboard route builder & preview studio",
  },
];

export const PAGE_MAINTENANCE_TARGET_MAP: Record<string, MaintenanceTargetDefinition> =
  Object.fromEntries(PAGE_MAINTENANCE_TARGETS.map((item) => [item.key, item]));

export function buildDefaultMaintenanceRecord(key: MaintenanceKey): MaintenanceRecord {
  if (key === GLOBAL_MAINTENANCE_KEY) {
    return { ...GLOBAL_MAINTENANCE_DEFAULT };
  }
  const meta = PAGE_MAINTENANCE_TARGET_MAP[key];
  return {
    key,
    scope: "page",
    label: meta?.label || String(key),
    description: meta?.description || null,
    is_enabled: false,
    title: null,
    message: null,
    estimated_end_at: null,
  };
}

export function buildMaintenanceMap(
  records: readonly MaintenanceRecord[]
): Record<string, MaintenanceRecord> {
  const map: Record<string, MaintenanceRecord> = {
    [GLOBAL_MAINTENANCE_KEY]: { ...GLOBAL_MAINTENANCE_DEFAULT },
  };

  for (const target of PAGE_MAINTENANCE_TARGETS) {
    map[target.key] = buildDefaultMaintenanceRecord(target.key);
  }

  for (const rec of records) {
    map[rec.key] = {
      ...buildDefaultMaintenanceRecord(rec.key),
      ...rec,
    };
  }

  return map;
}

/**
 * Evaluates effective maintenance lock state for a given page key and actor privilege.
 * Master / Super Admin users always bypass both global and per-page maintenance locks.
 */
export function resolveMaintenanceState(
  recordsMap: Record<string, MaintenanceRecord> | undefined,
  pageKey: MaintenancePageKey | string | undefined,
  isSuperAdmin: boolean
): ResolvedMaintenanceState {
  const globalRecord = recordsMap?.[GLOBAL_MAINTENANCE_KEY] ?? null;
  const pageRecord = pageKey ? (recordsMap?.[pageKey] ?? null) : null;

  const isGlobalActive = Boolean(globalRecord?.is_enabled);
  const isPageActive = Boolean(pageRecord?.is_enabled);

  if (!isGlobalActive && !isPageActive) {
    return {
      isGlobalActive: false,
      isPageActive: false,
      blocked: false,
      bypassed: false,
      activeScope: null,
      activeRecord: null,
    };
  }

  const activeScope = isGlobalActive ? "global" : "page";
  const activeRecord = isGlobalActive ? globalRecord : pageRecord;

  if (isSuperAdmin) {
    return {
      isGlobalActive,
      isPageActive,
      blocked: false,
      bypassed: true,
      activeScope,
      activeRecord,
    };
  }

  return {
    isGlobalActive,
    isPageActive,
    blocked: true,
    bypassed: false,
    activeScope,
    activeRecord,
  };
}
