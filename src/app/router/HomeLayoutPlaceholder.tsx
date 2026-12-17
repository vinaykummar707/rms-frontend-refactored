import { Outlet, Link, useLocation } from "react-router-dom";
import { useAuth } from "@/core/auth/useAuth";
import { PROTECTED_ROUTES_METADATA } from "@/navigation/metadata";
import { useAccess } from "@/core/access/useAccess";
import { canAccessRole } from "@/core/authorization/permissions";
import { useAgencyBranding } from "@/components/branding/AgencyBrandingSync";

export function HomeLayoutPlaceholder() {
  const agencyBranding = useAgencyBranding();
  const { signOut } = useAuth();
  const { user, accessProfile, can, hasFeature, isRegularCustomer: isRegular } = useAccess();
  const location = useLocation();

  // Filter accessible routes for navigation bar via Central Registry
  const visibleRoutes = PROTECTED_ROUTES_METADATA.filter((route) => {
    if (!route.isNavMenu) return false;
    if (route.permission) return can(route.permission);
    if (!canAccessRole(user, route.roles, accessProfile)) return false;
    if (route.features.length > 0) {
      return route.features.some((f) => hasFeature(f));
    }
    return true;
  });

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      {/* Top Application Bar */}
      <header className="sticky top-0 z-40 border-b border-border bg-card/80 backdrop-blur-md px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <span className="font-bold text-lg tracking-tight">
              {agencyBranding?.display_name || "Navitronix RMS"}
            </span>
            <span className="rounded bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-brand-text">
              Refactored
            </span>
          </div>

          <nav className="hidden md:flex items-center gap-1 overflow-x-auto py-1">
            {visibleRoutes.map((r) => {
              const fullPath = `/home/${r.path}`;
              const isActive = location.pathname === fullPath;
              return (
                <Link
                  key={r.path}
                  to={fullPath}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    isActive
                      ? "bg-primary text-primary-foreground font-semibold"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {r.title}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-4">
          <div className="hidden sm:flex flex-col text-right text-xs">
            <span className="font-semibold text-foreground">{user?.email}</span>
            <span className="text-[10px] text-muted-foreground">
              {user?.role?.name || "User"} • {isRegular ? "Regular" : "STU"}
            </span>
          </div>
          <button
            onClick={() => signOut()}
            className="rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-muted"
          >
            Sign Out
          </button>
        </div>
      </header>

      {/* Main Outlet Container */}
      <main className="flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}

