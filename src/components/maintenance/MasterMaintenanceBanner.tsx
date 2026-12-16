import { Link } from "react-router-dom";
import { useMaintenance } from "@/core/maintenance/useMaintenance";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sliders, Wrench } from "lucide-react";

interface MasterMaintenanceBannerProps {
  currentPageKey?: string;
}

/**
 * Sticky warning banner shown exclusively to Super Admin / Master users when
 * global maintenance or the currently viewed page's maintenance mode is active.
 */
export function MasterMaintenanceBanner({
  currentPageKey,
}: MasterMaintenanceBannerProps) {
  const {
    isSuperAdmin,
    isGlobalMaintenance,
    isPageInMaintenance,
    map,
    activePageCount,
  } = useMaintenance();

  if (!isSuperAdmin) return null;

  const isCurrentPageLocked = Boolean(
    currentPageKey && isPageInMaintenance(currentPageKey)
  );

  if (!isGlobalMaintenance && !isCurrentPageLocked) {
    return null;
  }

  const pageLabel = currentPageKey ? map[currentPageKey]?.label || currentPageKey : "";

  return (
    <div className="border-b border-warning/30 bg-warning-subtle/85 px-4 py-2">
      <Alert variant="warning" className="border-none bg-transparent p-0 shadow-none">
        <Wrench className="size-4" />
        <AlertTitle className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span>
            {isGlobalMaintenance
              ? "Entire Application Maintenance Mode is Active"
              : `${pageLabel} Page Maintenance Mode is Active`}
          </span>
          <Badge variant="warning">Master Bypass Active</Badge>
          {activePageCount > 0 && isGlobalMaintenance && (
            <Badge variant="secondary" className="tabular-nums">
              {activePageCount} page lock{activePageCount === 1 ? "" : "s"}
            </Badge>
          )}
        </AlertTitle>
        <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span>
            {isGlobalMaintenance
              ? "All non-master users currently see the global maintenance screen."
              : "Non-master users accessing this route currently see the page maintenance screen."}
          </span>
          <Button
            render={<Link to="/home/roles?tab=maintenance" />}
            nativeButton={false}
            variant="secondary"
            size="xs"
            className="shrink-0"
          >
            <Sliders data-icon="inline-start" />
            Manage Maintenance
          </Button>
        </AlertDescription>
      </Alert>
    </div>
  );
}

export default MasterMaintenanceBanner;
