import { Link, useLocation } from "react-router-dom";
import { useAccess } from "@/core/access/useAccess";
import { APP_NAVIGATION_REGISTRY } from "@/core/access/registry";
import type { NavGroupKey } from "@/core/access/types";
import {
  Sidebar,
  SidebarHeader,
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
  operations: "OPERATIONS",
  audio: "AUDIO STUDIO",
  administration: "ADMINISTRATION",
  system: "SYSTEM",
};

const GROUP_ORDER: NavGroupKey[] = [
  "overview",
  "operations",
  "audio",
  "administration",
  "system",
];

export function AppSidebar() {
  const location = useLocation();
  const { can, isSuperAdmin, isRegularCustomer } = useAccess();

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
    <Sidebar collapsible="icon" className="border-r border-border">
      {/* Brand Header */}
      <SidebarHeader className="border-b h-14 border-sidebar-border px-3.5 py-3">
        <Link
          to="/home"
          className="flex items-center gap-3 transition-opacity hover:opacity-90"
        >
          <div className="flex flex-col truncate group-data-[collapsible=icon]:hidden">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-sm tracking-tight text-foreground">
                Navitronix RMS
              </span>
            </div>
            <span className="text-[10px] text-muted-foreground truncate">
              {isRegularCustomer ? "Enterprise Portal" : "STU Transit Hub"}
            </span>
          </div>
        </Link>
      </SidebarHeader>

      {/* Nav Content Groups driven directly by Central Access Registry */}
      <SidebarContent className="gap-2 px-2 py-3">
        {visibleSections.map((section) => (
          <SidebarGroup key={section.key} className="p-0">
            {section.title && (
              <SidebarGroupLabel className="text-[10px] font-semibold text-muted-foreground/80 tracking-wider uppercase px-2 mb-0.5">
                {section.title}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => {
                  const isActive =
                    location.pathname === item.fullPath ||
                    location.pathname.startsWith(`${item.fullPath}/`);
                  const Icon = item.icon;
                  return (
                    <SidebarMenuItem key={item.fullPath}>
                      <SidebarMenuButton
                        render={<Link to={item.fullPath} />}
                        isActive={isActive}
                        tooltip={item.displayTitle}
                        className={`h-8.5 gap-2.5 rounded-lg px-2.5 transition-colors cursor-pointer select-none ${
                          isActive
                            ? "bg-primary text-primary-foreground font-semibold shadow-xs"
                            : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                        }`}
                      >
                        <Icon className="shrink-0" />
                        <span className="truncate">{item.displayTitle}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarRail />
    </Sidebar>
  );
}

export default AppSidebar;
