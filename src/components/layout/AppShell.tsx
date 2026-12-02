import { Outlet, useLocation } from "react-router-dom";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { APP_NAVIGATION_REGISTRY } from "@/core/access/registry";
import { MasterMaintenanceBanner } from "@/components/maintenance/MasterMaintenanceBanner";
import { AppSidebar } from "./AppSidebar";
import { AppHeader } from "./AppHeader";

export function AppShell() {
  const location = useLocation();
  const activeNavItem = APP_NAVIGATION_REGISTRY.find(
    (item) =>
      location.pathname === item.fullPath ||
      location.pathname.startsWith(`${item.fullPath}/`)
  );

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background text-foreground">
        <AppSidebar />
        <SidebarInset className="flex flex-col flex-1 min-w-0">
          <AppHeader />
          <MasterMaintenanceBanner currentPageKey={activeNavItem?.id} />
          <main className="flex-1 p-3 sm:p-(--page-padding) overflow-y-auto">
            <Outlet />
          </main>
        </SidebarInset>
      </div>
    </SidebarProvider>
  );
}

export default AppShell;

