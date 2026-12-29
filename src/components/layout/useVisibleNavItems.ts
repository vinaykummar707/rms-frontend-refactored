import { useMemo } from "react";
import { useAccess } from "@/core/access/useAccess";
import { useMaintenance } from "@/core/maintenance/useMaintenance";
import { APP_NAVIGATION_REGISTRY } from "@/core/access/registry";
import type { NavGroupKey, NavRegistryItem } from "@/core/access/types";
import {
  LayoutDashboard,
  Building2,
  Box,
  Warehouse,
  Bus,
  Route,
  Users,
  MapPin,
  GitBranch,
  Navigation,
  Type,
  Volume2,
  Radio,
  ShieldCheck,
  Settings,
  Wrench,
  MonitorPlay,
  Waypoints,
  Cpu,
} from "lucide-react";

export const NAV_ICONS: Record<
  string,
  React.ComponentType<{ className?: string }>
> = {
  dashboard: LayoutDashboard,
  organizations: Building2,
  "regular-customers": Users,
  "regular-routes": Navigation,
  regions: Box,
  depots: Warehouse,
  buses: Bus,
  "wifi-device": Cpu,
  routes: Route,
  "route-assignments": Waypoints,
  "route-configuration": GitBranch,
  stops: MapPin,
  "bus-kiosk": MonitorPlay,
  "premade-audios": Volume2,
  "stage-audios": Radio,
  users: Users,
  roles: ShieldCheck,
  fonts: Type,
  settings: Settings,
  utility: Wrench,
};

export const GROUP_LABELS: Record<NavGroupKey, string | null> = {
  overview: null,
  routes: "TRANSIT & ROUTES",
  pas: "PAS & AUDIO",
  fleet: "BUS FLEET",
  administration: "ADMINISTRATION",
  system: "SYSTEM",
};

export const GROUP_ORDER: NavGroupKey[] = [
  "overview",
  "routes",
  "pas",
  "fleet",
  "administration",
  "system",
];

export interface ResolvedNavItem extends NavRegistryItem {
  displayTitle: string;
  icon: React.ComponentType<{ className?: string }>;
  underMaintenance: boolean;
}

export function useVisibleNavItems() {
  const { can, isSuperAdmin } = useAccess();
  const { isPageInMaintenance } = useMaintenance();

  const items = useMemo<ResolvedNavItem[]>(() => {
    const visible = APP_NAVIGATION_REGISTRY.filter(
      (item) => item.showInSidebar && can(item.permission)
    );

    const ordered: ResolvedNavItem[] = [];
    for (const group of GROUP_ORDER) {
      for (const item of visible) {
        if (item.group !== group) continue;
        let displayTitle = item.title;
        if (item.id === "routes" && isSuperAdmin) displayTitle = "STU Routes";
        if (item.id === "users" && isSuperAdmin) displayTitle = "STU Users";
        ordered.push({
          ...item,
          displayTitle,
          icon: NAV_ICONS[item.id] || Route,
          underMaintenance: isPageInMaintenance(item.id),
        });
      }
    }
    return ordered;
  }, [can, isSuperAdmin, isPageInMaintenance]);

  const sections = useMemo(
    () =>
      GROUP_ORDER.map((group) => ({
        key: group,
        title: GROUP_LABELS[group],
        items: items.filter((item) => item.group === group),
      })).filter((section) => section.items.length > 0),
    [items]
  );

  return { items, sections };
}
