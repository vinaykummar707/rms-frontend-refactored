import { Link, useLocation } from "react-router-dom";
import { useAccess } from "@/core/access/useAccess";
import { useAgencyBranding } from "@/components/branding/AgencyBrandingSync";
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
import { BusFront, Wrench } from "lucide-react";
import { useVisibleNavItems } from "./useVisibleNavItems";

export function AppSidebar() {
  const location = useLocation();
  const { isRegularCustomer } = useAccess();
  const agencyBranding = useAgencyBranding();
  const { sections: visibleSections } = useVisibleNavItems();

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      {/* Brand Header */}
      <SidebarHeader className="h-14 border-b border-sidebar-border/80 px-4 py-2.5 justify-center group-data-[collapsible=icon]:px-0">
        <Link
          to="/home"
          className="flex items-center gap-3 transition-opacity hover:opacity-90 group-data-[collapsible=icon]:justify-center"
        >
          <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sidebar-accent text-sidebar-accent-foreground shadow-sm ring-1 ring-sidebar-border">
            {agencyBranding?.logo_url ? (
              <img src={agencyBranding.logo_url} alt="" className="size-9 rounded-xl object-contain" />
            ) : (
              <BusFront className="size-5 stroke-[2.1]" />
            )}
          </div>
          <div className="flex min-w-0 flex-col leading-tight group-data-[collapsible=icon]:hidden">
            <span className="truncate text-sm font-bold tracking-tight text-sidebar-foreground">
              {agencyBranding?.display_name || "Navitronix RMS"}
            </span>
            <span className="mt-0.5 truncate text-[11px] text-sidebar-foreground/65">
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
      <SidebarContent className="gap-4 px-3 py-4 group-data-[collapsible=icon]:gap-2 group-data-[collapsible=icon]:px-2 group-data-[collapsible=icon]:py-3">
        {visibleSections.map((section, sectionIdx) => (
          <SidebarGroup key={section.key} className="p-0">
            {sectionIdx > 0 && (
              <div
                aria-hidden="true"
                className="mx-auto mb-2 hidden h-px w-7 bg-sidebar-border/80 group-data-[collapsible=icon]:block"
              />
            )}
            {section.title && (
              <SidebarGroupLabel className="mb-1.5 h-6 px-3 text-[11px] font-semibold tracking-wider uppercase text-sidebar-foreground/55 group-data-[collapsible=icon]:hidden">
                {section.title}
              </SidebarGroupLabel>
            )}
            <SidebarGroupContent>
              <SidebarMenu className="gap-1 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:gap-1.5">
                {section.items.map((item) => {
                  const isActive =
                    location.pathname === item.fullPath ||
                    location.pathname.startsWith(`${item.fullPath}/`);
                  const Icon = item.icon;
                  const underMaintenance = item.underMaintenance;
                  return (
                    <SidebarMenuItem key={item.fullPath} className="w-full">
                      <SidebarMenuButton
                        render={<Link to={item.fullPath} />}
                        isActive={isActive}
                        tooltip={
                          underMaintenance
                            ? `${item.displayTitle} (Under Maintenance)`
                            : item.displayTitle
                        }
                        className="h-10 gap-3 rounded-xl px-3 text-[13.5px] font-medium text-sidebar-foreground/85 transition-[color,background-color,box-shadow] duration-150 select-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-active:bg-sidebar-primary data-active:font-semibold data-active:text-sidebar-primary-foreground data-active:shadow-xs"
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

      <SidebarFooter className="border-t border-sidebar-border/80 px-3 py-3 group-data-[collapsible=icon]:hidden">
        <div className="flex items-center gap-2.5 rounded-xl bg-sidebar-accent/75 px-3 py-2.5 text-xs text-sidebar-accent-foreground">
          <span className="size-2 shrink-0 rounded-full bg-sidebar-primary" />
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
