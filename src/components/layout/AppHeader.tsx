import { useLocation, Link } from "react-router-dom";
import { useAuth } from "@/core/auth/useAuth";
import { useAuthStore } from "@/core/auth/authStore";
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
import { LogOut, Shield } from "lucide-react";

export function AppHeader() {
  const location = useLocation();
  const { signOut } = useAuth();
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
    <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between border-b border-border/80 bg-card/90 px-4 shadow-2xs backdrop-blur-md transition-[width,height] ease-linear">
      {/* Left: Sidebar trigger + Breadcrumbs */}
      <div className="flex items-center gap-2.5 min-w-0">
        <SidebarTrigger className="-ml-1 hover:bg-brand-subtle hover:text-brand-subtle-foreground" />
        <Separator orientation="vertical" className="h-4" />

        <Breadcrumb className="hidden sm:flex">
          <BreadcrumbList>
            <BreadcrumbItem>
              <BreadcrumbLink
                render={<Link to="/home" />}
                className="text-muted-foreground hover:text-primary"
              >
                Home
              </BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator />
            <BreadcrumbItem>
              <BreadcrumbPage className="inline-flex items-center gap-1.5 font-semibold text-foreground truncate max-w-[220px]">
                <span className="size-1.5 rounded-full bg-primary shrink-0" />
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
                variant="ghost"
                className="relative h-8 gap-2 rounded-full pl-1 pr-2.5 hover:bg-hover-surface"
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
                    <Shield className="size-3.5 shrink-0 text-primary" />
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
