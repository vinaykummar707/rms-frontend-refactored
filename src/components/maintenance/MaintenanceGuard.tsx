import type { ReactNode } from "react";
import { useMaintenance } from "@/core/maintenance/useMaintenance";
import type { MaintenancePageKey } from "@/core/maintenance/types";
import { MaintenanceScreen } from "./MaintenanceScreen";

interface MaintenanceGuardProps {
  scope?: "global" | "page";
  pageKey?: MaintenancePageKey | string;
  showBackButton?: boolean;
  children: ReactNode;
}

/**
 * Blocks non-master users with a friendly maintenance screen when global or page-level
 * maintenance is enabled. Master / Super Admin always bypasses.
 */
export function MaintenanceGuard({
  scope = "page",
  pageKey,
  showBackButton = false,
  children,
}: MaintenanceGuardProps) {
  const { isGlobalMaintenance, globalRecord, evaluatePage, refetch, isFetching } =
    useMaintenance();

  if (scope === "global") {
    const state = evaluatePage(undefined);
    if (state.blocked && isGlobalMaintenance) {
      return (
        <MaintenanceScreen
          mode="global"
          record={globalRecord}
          onRefresh={() => void refetch()}
          isRefreshing={isFetching}
        />
      );
    }
    return <>{children}</>;
  }

  const state = evaluatePage(pageKey);
  if (state.blocked) {
    return (
      <MaintenanceScreen
        mode={state.activeScope ?? "page"}
        record={state.activeRecord}
        onRefresh={() => void refetch()}
        isRefreshing={isFetching}
        showBackButton={showBackButton}
      />
    );
  }

  return <>{children}</>;
}

export default MaintenanceGuard;
