import { Link, useLocation } from "react-router-dom";
import { cn } from "cn";
import { useAgencyBranding } from "@/components/branding/AgencyBrandingSync";
import { Wrench } from "lucide-react";
import { useVisibleNavItems } from "./useVisibleNavItems";

/**
 * Second-tier horizontal navigation bar styled with the sidebar brand surface
 * (`bg-sidebar` + `bg-sidebar-primary` active pill) for non-Master roles
 * (Org Admin, Region Admin, Depot Admin, Regular Customers).
 */
export function AppTopNav() {
  const location = useLocation();
  const { items } = useVisibleNavItems();
  const agencyBranding = useAgencyBranding();

  return (
    <nav
      aria-label="Primary navigation"
      className="flex h-11 shrink-0 items-center justify-between gap-4 border-b border-sidebar-border bg-sidebar px-4 text-sidebar-foreground shadow-2xs"
    >
      <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
        {items.map((item) => {
          const isActive =
            location.pathname === item.fullPath ||
            location.pathname.startsWith(`${item.fullPath}/`);
          const Icon = item.icon;

          return (
            <Link
              key={item.fullPath}
              to={item.fullPath}
              aria-current={isActive ? "page" : undefined}
              title={
                item.underMaintenance
                  ? `${item.displayTitle} (Under Maintenance)`
                  : item.displayTitle
              }
              className={cn(
                "inline-flex h-8 shrink-0 items-center gap-2 rounded-lg px-3 text-xs font-medium transition-[color,background-color,box-shadow] duration-150 select-none outline-none",
                "focus-visible:ring-2 focus-visible:ring-sidebar-ring",
                isActive
                  ? "bg-sidebar-primary font-semibold text-sidebar-primary-foreground shadow-xs"
                  : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
              )}
            >
              <Icon className="size-3.5 shrink-0" />
              <span className="whitespace-nowrap">{item.displayTitle}</span>
              {item.underMaintenance && (
                <Wrench
                  aria-label="Under maintenance"
                  className="size-3 shrink-0 text-warning"
                />
              )}
            </Link>
          );
        })}
      </div>

      <div className="flex shrink-0 items-center gap-2 rounded-md bg-sidebar-accent px-2.5 py-1 text-[11px] font-medium text-sidebar-accent-foreground">
        <span className="size-1.5 shrink-0 rounded-full bg-sidebar-primary" />
        <span className="max-w-[180px] truncate">
          {agencyBranding?.display_name || "PIS / PAS Control Suite"}
        </span>
      </div>
    </nav>
  );
}

export default AppTopNav;
