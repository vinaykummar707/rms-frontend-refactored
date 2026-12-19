import { useLocation, Link } from "react-router-dom";
import { useAuth } from "@/core/auth/useAuth";
import { useAuthStore } from "@/core/auth/authStore";
import { useAccess } from "@/core/access/useAccess";
import { useAgencyBranding } from "@/components/branding/AgencyBrandingSync";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { getRoleLabel } from "@/config/constants/roles";
import { PROTECTED_ROUTES_METADATA } from "@/navigation/metadata";
import { GlobalOrgSelector } from "./GlobalOrgSelector";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Separator } from "@/components/ui/separator";
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { BusFront, LogOut, Shield } from "lucide-react";

interface AppHeaderProps {
  showSidebarTrigger?: boolean;
  showBrand?: boolean;
}

export function AppHeader({
  showSidebarTrigger = true,
  showBrand = false,
}: AppHeaderProps) {
  const location = useLocation();
  const { signOut } = useAuth();
  const { isRegularCustomer } = useAccess();
  const agencyBranding = useAgencyBranding();
  const user = useAuthStore((state) => state.user);

  // Find active route title
  const currentPathSegment = location.pathname.split("/").pop();
  const currentRouteMeta = PROTECTED_ROUTES_METADATA.find(
    (r) => r.path === currentPathSegment
  );
  const pageTitle = currentRouteMeta?.title || "Overview";

  const userInitials = user?.email
    ? user.email.slice(0, 2).toUpperCase()
    : "NV";

  return (
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border bg-card px-4 shadow-2xs transition-[width,height] ease-linear">
      {/* Left: Brand (top-nav mode) or Sidebar trigger + Breadcrumbs */}
      <div className="flex items-center gap-2.5 min-w-0">
        {showBrand && (
          <>
            <Link
              to="/home"
              className="flex shrink-0 items-center gap-2.5 transition-opacity hover:opacity-90"
            >
              <div className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-sidebar-border bg-sidebar text-sidebar-primary shadow-2xs">
                {agencyBranding?.logo_url ? (
                  <img
                    src={agencyBranding.logo_url}
                    alt=""
                    className="size-8 rounded-lg object-contain"
                  />
                ) : (
                  <BusFront className="size-4.5 stroke-[2.2]" />
                )}
              </div>
              <div className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-bold leading-tight tracking-tight text-foreground">
                  {agencyBranding?.display_name || "Navitronix RMS"}
                </span>
                <span className="truncate text-[11px] leading-tight text-muted-foreground">
                  {agencyBranding
                    ? "Transit Management Portal"
                    : isRegularCustomer
                      ? "Enterprise Portal"
                      : "STU Transit Hub"}
                </span>
              </div>
            </Link>
            <Separator orientation="vertical" className="mx-1 h-5" />
          </>
        )}

        {showSidebarTrigger && (
          <>
            <SidebarTrigger className="-ml-1 hover:bg-brand-subtle hover:text-brand-subtle-foreground" />
            <Separator orientation="vertical" className="h-4" />
          </>
        )}

        <Breadcrumb className="hidden sm:flex">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<Link to="/home" />}
                className="text-muted-foreground hover:text-brand-text"
              >
                Home
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage className="inline-flex items-center gap-1.5 font-semibold text-foreground truncate max-w-[220px]">
                <span className="size-1.5 rounded-full bg-brand-text shrink-0" />
                <span className="truncate">{pageTitle}</span>
              </BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>

      {/* Right: Global Org Selector, Theme Toggle, and User Menu */}
      <div className="flex items-center gap-2 shrink-0">
        <GlobalOrgSelector />

        <Separator orientation="vertical" className=" mx-0.5 hidden sm:block" />

        {/* Quick Theme Switcher & Appearance Gallery */}
        <ThemeSwitcher />

        {/* User Profile Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                variant="neutral"
                className="relative gap-2 rounded-full pl-1 pr-2.5"
              />
            }
          >
            <Avatar className="size-6 rounded-full ring-1 ring-brand-border">
              <AvatarFallback className="text-xs font-bold bg-brand-subtle text-brand-subtle-foreground">
                {userInitials}
              </AvatarFallback>
            </Avatar>
            {/* <span className="hidden md:inline-block text-xs font-medium text-foreground max-w-[140px] truncate">
              {user?.email}
            </span> */}
          </DropdownMenuTrigger>

          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel className="font-normal">
                <div className="flex flex-col gap-1.5">
                  <p className="truncate text-xs font-semibold leading-none text-foreground">
                    {user?.email}
                  </p>
                  <div className="flex items-center gap-1.5">
                    <Badge variant="brand">
                      {getRoleLabel(user?.role?.name)}
                    </Badge>
                    {user?.customer_type === "regular" && (
                      <Badge variant="secondary" className="uppercase">
                        Regular
                      </Badge>
                    )}
                  </div>
                </div>
              </DropdownMenuLabel>
            </DropdownMenuGroup>

            {user?.organization && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="flex items-center gap-1.5 font-normal text-muted-foreground">
                    <Shield className="size-3.5 shrink-0 text-brand-text" />
                    <span className="truncate">{user.organization.name}</span>
                  </DropdownMenuLabel>
                </DropdownMenuGroup>
              </>
            )}

            <DropdownMenuSeparator />

            <DropdownMenuItem variant="destructive" onClick={() => signOut()}>
              <LogOut />
              <span>Sign out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

export default AppHeader;
