import { Link, useLocation } from "react-router-dom";
import { useAccess } from "@/core/access/useAccess";
import { useMaintenance } from "@/core/maintenance/useMaintenance";
import { useAgencyBranding } from "@/components/branding/AgencyBrandingSync";
import { APP_NAVIGATION_REGISTRY } from "@/core/access/registry";
import type { NavGroupKey } from "@/core/access/types";
import {
  Sidebar,
  SidebarHeader,
  SidebarFooter,
  SidebarContent,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarGroupContent,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarRail,
} from "@/components/ui/sidebar";
import {
  LayoutDashboard,
  Building2,
  Box,
  Warehouse,
  Bus,
  BusFront,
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
} from "lucide-react";

const NAV_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  dashboard: LayoutDashboard,
  organizations: Building2,
  "regular-customers": Users,
  "regular-routes": Navigation,
  regions: Box,
  depots: Warehouse,
  buses: Bus,
  routes: Route,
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

const GROUP_LABELS: Record<NavGroupKey, string | null> = {
  overview: null,
  routes: "TRANSIT & ROUTES",
  pas: "PAS & AUDIO",
  fleet: "BUS FLEET",
  administration: "ADMINISTRATION",
  system: "SYSTEM",
};

const GROUP_ORDER: NavGroupKey[] = [
  "overview",
  "routes",
  "pas",
  "fleet",
  "administration",
  "system",
];

export function AppSidebar() {
  const location = useLocation();
  const { can, isSuperAdmin, isRegularCustomer } = useAccess();
  const { isPageInMaintenance } = useMaintenance();
  const agencyBranding = useAgencyBranding();

  const visibleItems = APP_NAVIGATION_REGISTRY.filter(
    (item) => item.showInSidebar && can(item.permission)
  );

  const visibleSections = GROUP_ORDER.map((group) => ({
    key: group,
    title: GROUP_LABELS[group],
    items: visibleItems
      .filter((item) => item.group === group)
      .map((item) => {
        let title = item.title;
        if (item.id === "routes" && isSuperAdmin) title = "STU Routes";
        if (item.id === "users" && isSuperAdmin) title = "STU Users";
        return {
          ...item,
          displayTitle: title,
          icon: NAV_ICONS[item.id] || Route,
        };
      }),
  })).filter((section) => section.items.length > 0);

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      {/* Brand Header */}
      <SidebarHeader className="h-14 border-b border-sidebar-border/80 px-3 py-2.5 justify-center">
        <Link
          to="/home"
          className="flex items-center gap-2.5 transition-opacity hover:opacity-90"
        >
          <div className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-sidebar-accent text-sidebar-accent-foreground shadow-sm ring-1 ring-sidebar-border">
            {agencyBranding?.logo_url ? (
              <img src={agencyBranding.logo_url} alt="" className="size-7 rounded-lg object-contain" />
            ) : (
              <BusFront className="size-4.5 stroke-[2.2]" />
            )}
          </div>
          <div className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-bold tracking-tight text-sidebar-foreground">
              {agencyBranding?.display_name || "Navitronix RMS"}
            </span>
            <span className="truncate text-xs text-sidebar-foreground">
              {agencyBranding
                ? "Transit Management Portal"
                : isRegularCustomer
                  ? "Enterprise Portal"
                  : "STU Transit Hub"}
            </span>
          </div>
        </Link>
      </SidebarHeader>

      {/* Nav Content Groups driven directly by Central Access Registry */}
      <SidebarContent className="gap-3 px-2 py-3">
        {visibleSections.map((section) => (
          <SidebarGroup key={section.key} className="p-0">
            {section.title && (
              <SidebarGroupLabel className="mb-1 px-2.5 text-[11px] font-semibold tracking-wider uppercase">
                {section.title}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu className="gap-0.5">
                {section.items.map((item) => {
                  const isActive =
                    location.pathname === item.fullPath ||
                    location.pathname.startsWith(`${item.fullPath}/`);
                  const Icon = item.icon;
                  const underMaintenance = isPageInMaintenance(item.id);
                  return (
                    <SidebarMenuItem key={item.fullPath}>
                      <SidebarMenuButton
                        render={<Link to={item.fullPath} />}
                        isActive={isActive}
                        tooltip={
                          underMaintenance
                            ? `${item.displayTitle} (Under Maintenance)`
                            : item.displayTitle
                        }
                        className="h-(--control-height-lg) gap-2.5 rounded-lg px-2.5 text-sidebar-foreground transition-[color,background-color,box-shadow] duration-150 select-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground data-active:shadow-xs"
                      >
                        <Icon className="shrink-0" />
                        <span className="truncate">{item.displayTitle}</span>
                        {underMaintenance && (
                          <Wrench
                            aria-label="Under maintenance"
                            className="ml-auto size-3.5 shrink-0 text-warning group-data-[collapsible=icon]:hidden"
                          />
                        )}
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border/80 px-3 py-2.5 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center gap-2 rounded-lg bg-sidebar-accent px-2.5 py-2 text-xs text-sidebar-accent-foreground">
          <span className="size-2 shrink-0 rounded-full bg-sidebar-accent-foreground" />
          <span className="truncate font-medium">
            {agencyBranding?.display_name || "PIS / PAS Control Suite"}
          </span>
        </div>
      </SidebarFooter>

      <SidebarRail />
    </Sidebar>
  );
}

export default AppSidebar;
