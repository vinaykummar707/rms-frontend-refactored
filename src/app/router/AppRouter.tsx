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
import { MaintenanceGuard } from "@/components/maintenance/MaintenanceGuard";
import { MasterMaintenanceBanner } from "@/components/maintenance/MasterMaintenanceBanner";
import { ROUTE_EDITOR_MAINTENANCE_KEY } from "@/core/maintenance/maintenanceRegistry";
import { LoginPage } from "@/pages/auth/LoginPage";
import { AppShell } from "@/components/layout/AppShell";
import { OrganizationsPage } from "@/pages/organizations/OrganizationsPage";
import { RegionsPage } from "@/pages/regions/RegionsPage";
import { DepotsPage } from "@/pages/depots/DepotsPage";
import { BusRegistryPage } from "@/pages/buses/BusRegistryPage";
import { BusLiveTelemetryPage } from "@/pages/buses/BusLiveTelemetryPage";
import { WifiDevicePage } from "@/pages/wifiDevice/WifiDevicePage";
import { RoutesPage } from "@/pages/routes/RoutesPage";
import { RegularRoutesPage } from "@/pages/regularRoutes/RegularRoutesPage";
import { RouteAssignmentsPage } from "@/pages/routeAssignments/RouteAssignmentsPage";
import { UsersPage } from "@/pages/users/UsersPage";
import { RegularCustomersPage } from "@/pages/regularCustomers/RegularCustomersPage";
import { StopsPage } from "@/pages/stops";
import { BusKioskPage } from "@/pages/busKiosk/BusKioskPage";
import { DashboardPage } from "@/pages/dashboard/DashboardPage";
import { PremadeAudiosPage } from "@/pages/premadeAudios/PremadeAudiosPage";
import { StageAudiosPage } from "@/pages/stageAudios/StageAudiosPage";
import { AccessRegistryPage } from "@/pages/roles/AccessRegistryPage";
import { FontConfigurationPage } from "@/pages/fonts";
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
                  <MaintenanceGuard pageKey={ROUTE_EDITOR_MAINTENANCE_KEY} showBackButton>
                    <>
                      <MasterMaintenanceBanner currentPageKey={ROUTE_EDITOR_MAINTENANCE_KEY} />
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
                    </>
                  </MaintenanceGuard>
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

        {/* Executive Command Center Dashboard */}
        <Route
          path="dashboard"
          element={
            <RoleGuard
              permission={getProtectedMeta("dashboard")?.permission}
              roles={getProtectedMeta("dashboard")?.roles || []}
              features={getProtectedMeta("dashboard")?.features || []}
            >
              <MaintenanceGuard pageKey="dashboard">
                <DashboardPage />
              </MaintenanceGuard>
            </RoleGuard>
          }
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
              <MaintenanceGuard pageKey="organizations">
                <OrganizationsPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="regions">
                <RegionsPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="depots">
                <DepotsPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="buses">
                <BusRegistryPage />
              </MaintenanceGuard>
            </RoleGuard>
          }
        />

        {/* PAS Wi-Fi Device, Firmware & OTA Page */}
        <Route
          path="wifi-device"
          element={
            <RoleGuard
              permission={getProtectedMeta("wifi-device")?.permission}
              roles={getProtectedMeta("wifi-device")?.roles || []}
              features={getProtectedMeta("wifi-device")?.features || []}
            >
              <MaintenanceGuard pageKey="wifi-device">
                <WifiDevicePage />
              </MaintenanceGuard>
            </RoleGuard>
          }
        />

        {/* Bus Live CAN Telemetry & Stream Console */}
        <Route
          path="buses/telemetry"
          element={
            <RoleGuard
              permission={getProtectedMeta("buses")?.permission}
              roles={getProtectedMeta("buses")?.roles || []}
              features={getProtectedMeta("buses")?.features || []}
            >
              <MaintenanceGuard pageKey="buses">
                <BusLiveTelemetryPage />
              </MaintenanceGuard>
            </RoleGuard>
          }
        />
        <Route
          path="buses/:busId/telemetry"
          element={
            <RoleGuard
              permission={getProtectedMeta("buses")?.permission}
              roles={getProtectedMeta("buses")?.roles || []}
              features={getProtectedMeta("buses")?.features || []}
            >
              <MaintenanceGuard pageKey="buses">
                <BusLiveTelemetryPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="routes">
                <RoutesPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="regular-routes">
                <RegularRoutesPage />
              </MaintenanceGuard>
            </RoleGuard>
          }
        />

        {/* Route Assignments Page */}
        <Route
          path="route-assignments"
          element={
            <RoleGuard
              permission={getProtectedMeta("route-assignments")?.permission}
              roles={getProtectedMeta("route-assignments")?.roles || []}
              features={getProtectedMeta("route-assignments")?.features || []}
            >
              <MaintenanceGuard pageKey="route-assignments">
                <RouteAssignmentsPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="users">
                <UsersPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="regular-customers">
                <RegularCustomersPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="stops">
                <StopsPage />
              </MaintenanceGuard>
            </RoleGuard>
          }
        />

        {/* Bus Kiosk Simulation Page */}
        <Route
          path="bus-kiosk"
          element={
            <RoleGuard
              permission={getProtectedMeta("bus-kiosk")?.permission}
              roles={getProtectedMeta("bus-kiosk")?.roles || []}
              features={getProtectedMeta("bus-kiosk")?.features || []}
            >
              <MaintenanceGuard pageKey="bus-kiosk">
                <BusKioskPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="premade-audios">
                <PremadeAudiosPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="stage-audios">
                <StageAudiosPage />
              </MaintenanceGuard>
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
              <MaintenanceGuard pageKey="roles">
                <AccessRegistryPage />
              </MaintenanceGuard>
            </RoleGuard>
          }
        />

        {/* Global Display Font Configuration Page */}
        <Route
          path="fonts"
          element={
            <RoleGuard
              permission={getProtectedMeta("fonts")?.permission}
              roles={getProtectedMeta("fonts")?.roles || []}
              features={getProtectedMeta("fonts")?.features || []}
            >
              <MaintenanceGuard pageKey="fonts">
                <FontConfigurationPage />
              </MaintenanceGuard>
            </RoleGuard>
          }
        />

        {/* Other Protected Route Boundaries */}
        {PROTECTED_ROUTES_METADATA.filter(
          (routeMeta) =>
            routeMeta.path !== "dashboard" &&
            routeMeta.path !== "organizations" &&
            routeMeta.path !== "regions" &&
            routeMeta.path !== "depots" &&
            routeMeta.path !== "buses" &&
            routeMeta.path !== "wifi-device" &&
            routeMeta.path !== "routes" &&
            routeMeta.path !== "regular-routes" &&
            routeMeta.path !== "route-assignments" &&
            routeMeta.path !== "users" &&
            routeMeta.path !== "regular-customers" &&
            routeMeta.path !== "stops" &&
            routeMeta.path !== "premade-audios" &&
            routeMeta.path !== "stage-audios" &&
            routeMeta.path !== "roles" &&
            routeMeta.path !== "fonts"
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
                <MaintenanceGuard pageKey={routeMeta.path}>
                  <RoutePlaceholder
                    title={routeMeta.title}
                    path={`/home/${routeMeta.path}`}
                    description={routeMeta.description}
                    roles={routeMeta.roles}
                  />
                </MaintenanceGuard>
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
