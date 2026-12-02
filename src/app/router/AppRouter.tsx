import { Routes, Route, Navigate, Link } from "react-router-dom";
import { FileQuestion } from "lucide-react";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Button } from "@/components/ui/button";
import { AuthGuard } from "../guards/AuthGuard";
import { PublicGuard } from "../guards/PublicGuard";
import { RoleGuard } from "../guards/RoleGuard";
import { LoginPage } from "@/pages/auth/LoginPage";
import { AppShell } from "@/components/layout/AppShell";
import { OrganizationsPage } from "@/pages/organizations/OrganizationsPage";
import { RegionsPage } from "@/pages/regions/RegionsPage";
import { DepotsPage } from "@/pages/depots/DepotsPage";
import { BusRegistryPage } from "@/pages/buses/BusRegistryPage";
import { RoutesPage } from "@/pages/routes/RoutesPage";
import { RegularRoutesPage } from "@/pages/regularRoutes/RegularRoutesPage";
import { UsersPage } from "@/pages/users/UsersPage";
import { RegularCustomersPage } from "@/pages/regularCustomers/RegularCustomersPage";
import { StopsPage } from "@/pages/stops";
import { PremadeAudiosPage } from "@/pages/premadeAudios/PremadeAudiosPage";
import { StageAudiosPage } from "@/pages/stageAudios/StageAudiosPage";
import { AccessRegistryPage } from "@/pages/roles/AccessRegistryPage";
import { CreateRoutePage } from "@/pages/routes/CreateRoutePage";
import { RoutePlaceholder } from "./RoutePlaceholder";
import { ROUTES } from "@/navigation/routes";
import {
  PROTECTED_ROUTES_METADATA,
  EDITOR_ROUTES_METADATA,
} from "@/navigation/metadata";
import { getDefaultRouteForUser } from "@/core/authorization/customerTier";
import { useAuthStore } from "@/core/auth/authStore";

export function AppRouter() {
  const user = useAuthStore((state) => state.user);
  const accessProfile = useAuthStore((state) => state.accessProfile);

  const getProtectedMeta = (path: string) =>
    PROTECTED_ROUTES_METADATA.find((r) => r.path === path);

  return (
    <Routes>
      {/* Root Redirect */}
      <Route path={ROUTES.ROOT} element={<Navigate to={ROUTES.HOME} replace />} />

      {/* Public Routes */}
      <Route
        path={ROUTES.LOGIN}
        element={
          <PublicGuard>
            <LoginPage />
          </PublicGuard>
        }
      />

      {/* Standalone Route Editor Paths (V1 & V2) */}
      {EDITOR_ROUTES_METADATA.map((editorRoute) => {
        const isV2Route =
          editorRoute.path === ROUTES.ROUTES_CREATE_V2 ||
          editorRoute.path === ROUTES.ROUTES_CREATE_V2_ROUTE ||
          editorRoute.path === ROUTES.ROUTES_CREATE_V2_DEPOT ||
          editorRoute.path === ROUTES.ROUTES_CREATE_V2_DEPOT_ROUTE;

        return (
          <Route
            key={editorRoute.path}
            path={editorRoute.path}
            element={
              <AuthGuard>
                <RoleGuard
                  permission={editorRoute.permission}
                  extraPermissions={editorRoute.extraPermissions}
                  roles={editorRoute.roles}
                  features={editorRoute.features}
                >
                  {isV2Route ? (
                    <CreateRoutePage />
                  ) : (
                    <RoutePlaceholder
                      title={editorRoute.title}
                      path={editorRoute.path}
                      description={editorRoute.description}
                      roles={editorRoute.roles}
                    />
                  )}
                </RoleGuard>
              </AuthGuard>
            }
          />
        );
      })}

      {/* Main Protected Application Section */}
      <Route
        path={ROUTES.HOME}
        element={
          <AuthGuard>
            <AppShell />
          </AuthGuard>
        }
      >
        {/* Dynamic Default Landing based on user customer tier & role */}
        <Route
          index
          element={<Navigate to={getDefaultRouteForUser(user, accessProfile)} replace />}
        />

        {/* Organizations Page - Fully implemented with Cards Grid */}
        <Route
          path="organizations"
          element={
            <RoleGuard
              permission={getProtectedMeta("organizations")?.permission}
              roles={getProtectedMeta("organizations")?.roles || []}
              features={getProtectedMeta("organizations")?.features || []}
            >
              <OrganizationsPage />
            </RoleGuard>
          }
        />

        {/* Regions Page */}
        <Route
          path="regions"
          element={
            <RoleGuard
              permission={getProtectedMeta("regions")?.permission}
              roles={getProtectedMeta("regions")?.roles || []}
              features={getProtectedMeta("regions")?.features || []}
            >
              <RegionsPage />
            </RoleGuard>
          }
        />

        {/* Depots Page */}
        <Route
          path="depots"
          element={
            <RoleGuard
              permission={getProtectedMeta("depots")?.permission}
              roles={getProtectedMeta("depots")?.roles || []}
              features={getProtectedMeta("depots")?.features || []}
            >
              <DepotsPage />
            </RoleGuard>
          }
        />

        {/* Bus Registry Page */}
        <Route
          path="buses"
          element={
            <RoleGuard
              permission={getProtectedMeta("buses")?.permission}
              roles={getProtectedMeta("buses")?.roles || []}
              features={getProtectedMeta("buses")?.features || []}
            >
              <BusRegistryPage />
            </RoleGuard>
          }
        />

        {/* Routes Page */}
        <Route
          path="routes"
          element={
            <RoleGuard
              permission={getProtectedMeta("routes")?.permission}
              roles={getProtectedMeta("routes")?.roles || []}
              features={getProtectedMeta("routes")?.features || []}
            >
              <RoutesPage />
            </RoleGuard>
          }
        />

        {/* Regular Routes Page */}
        <Route
          path="regular-routes"
          element={
            <RoleGuard
              permission={getProtectedMeta("regular-routes")?.permission}
              roles={getProtectedMeta("regular-routes")?.roles || []}
              features={getProtectedMeta("regular-routes")?.features || []}
            >
              <RegularRoutesPage />
            </RoleGuard>
          }
        />

        {/* STU Users Page - Card Grid Style */}
        <Route
          path="users"
          element={
            <RoleGuard
              permission={getProtectedMeta("users")?.permission}
              roles={getProtectedMeta("users")?.roles || []}
              features={getProtectedMeta("users")?.features || []}
            >
              <UsersPage />
            </RoleGuard>
          }
        />

        {/* Regular Customers Page - Card Grid Style */}
        <Route
          path="regular-customers"
          element={
            <RoleGuard
              permission={getProtectedMeta("regular-customers")?.permission}
              roles={getProtectedMeta("regular-customers")?.roles || []}
              features={getProtectedMeta("regular-customers")?.features || []}
            >
              <RegularCustomersPage />
            </RoleGuard>
          }
        />

        {/* Transit Stops Page */}
        <Route
          path="stops"
          element={
            <RoleGuard
              permission={getProtectedMeta("stops")?.permission}
              roles={getProtectedMeta("stops")?.roles || []}
              features={getProtectedMeta("stops")?.features || []}
            >
              <StopsPage />
            </RoleGuard>
          }
        />

        {/* Premade Audios Page */}
        <Route
          path="premade-audios"
          element={
            <RoleGuard
              permission={getProtectedMeta("premade-audios")?.permission}
              roles={getProtectedMeta("premade-audios")?.roles || []}
              features={getProtectedMeta("premade-audios")?.features || []}
            >
              <PremadeAudiosPage />
            </RoleGuard>
          }
        />

        {/* Stage Audios Page */}
        <Route
          path="stage-audios"
          element={
            <RoleGuard
              permission={getProtectedMeta("stage-audios")?.permission}
              roles={getProtectedMeta("stage-audios")?.roles || []}
              features={getProtectedMeta("stage-audios")?.features || []}
            >
              <StageAudiosPage />
            </RoleGuard>
          }
        />

        {/* Central Access Registry & Org Feature Toggles Page */}
        <Route
          path="roles"
          element={
            <RoleGuard
              permission={getProtectedMeta("roles")?.permission}
              roles={getProtectedMeta("roles")?.roles || []}
              features={getProtectedMeta("roles")?.features || []}
            >
              <AccessRegistryPage />
            </RoleGuard>
          }
        />

        {/* Other Protected Route Boundaries */}
        {PROTECTED_ROUTES_METADATA.filter(
          (routeMeta) =>
            routeMeta.path !== "organizations" &&
            routeMeta.path !== "regions" &&
            routeMeta.path !== "depots" &&
            routeMeta.path !== "buses" &&
            routeMeta.path !== "routes" &&
            routeMeta.path !== "regular-routes" &&
            routeMeta.path !== "users" &&
            routeMeta.path !== "regular-customers" &&
            routeMeta.path !== "stops" &&
            routeMeta.path !== "premade-audios" &&
            routeMeta.path !== "stage-audios" &&
            routeMeta.path !== "roles"
        ).map((routeMeta) => (
          <Route
            key={routeMeta.path}
            path={routeMeta.path}
            element={
              <RoleGuard
                permission={routeMeta.permission}
                extraPermissions={routeMeta.extraPermissions}
                roles={routeMeta.roles}
                features={routeMeta.features}
              >
                <RoutePlaceholder
                  title={routeMeta.title}
                  path={`/home/${routeMeta.path}`}
                  description={routeMeta.description}
                  roles={routeMeta.roles}
                />
              </RoleGuard>
            }
          />
        ))}
      </Route>

      {/* Catch-all Not Found */}
      <Route
        path="*"
        element={
          <div className="flex min-h-screen items-center justify-center bg-background p-6">
            <Empty className="max-w-md border border-dashed bg-muted/15 py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FileQuestion className="size-5 text-muted-foreground" />
                </EmptyMedia>
                <EmptyTitle className="text-xl">404 - Page Not Found</EmptyTitle>
                <EmptyDescription>
                  The requested route does not exist.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button render={<Link to={ROUTES.HOME} />} nativeButton={false}>
                  Return Home
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        }
      />
    </Routes>
  );
}

export default AppRouter;
