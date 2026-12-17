import { Outlet, useLocation } from "react-router-dom";
import { cn } from "cn";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { APP_NAVIGATION_REGISTRY } from "@/core/access/registry";
import { ROUTES } from "@/navigation/routes";
import { MasterMaintenanceBanner } from "@/components/maintenance/MasterMaintenanceBanner";
import { AppSidebar } from "./AppSidebar";
import { AppHeader } from "./AppHeader";

const SPLIT_PANEL_ROUTES = new Set<string>([
  ROUTES.ORGANIZATIONS,
  ROUTES.REGIONS,
  ROUTES.DEPOTS,
  ROUTES.USERS,
  ROUTES.REGULAR_CUSTOMERS,
  ROUTES.BUSES,
  ROUTES.STOPS,
  ROUTES.PREMADE_AUDIOS,
  ROUTES.STAGE_AUDIOS,
  ROUTES.FONTS,
  ROUTES.ROUTES,
  ROUTES.REGULAR_ROUTES,
]);

export function AppShell() {
  const location = useLocation();
  const normalizedPath = location.pathname.replace(/\/+$/, "");
  const isSplitPanelRoute = SPLIT_PANEL_ROUTES.has(normalizedPath);

  const activeNavItem = APP_NAVIGATION_REGISTRY.find(
    (item) =>
      location.pathname === item.fullPath ||
      location.pathname.startsWith(`${item.fullPath}/`)
  );

  return (
    <SidebarProvider className="h-svh max-h-svh overflow-hidden">
      <div className="flex h-full w-full overflow-hidden bg-background text-foreground">
        <AppSidebar />
        <SidebarInset className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <AppHeader />
          <MasterMaintenanceBanner currentPageKey={activeNavItem?.id} />
          <div
            data-slot="app-content"
            className={cn(
              "min-h-0 min-w-0 flex-1",
              isSplitPanelRoute
                ? "flex flex-col overflow-hidden"
                : "overflow-y-auto p-(--page-padding)"
            )}
          >
            <Outlet />
          </div>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}

export default AppShell;

