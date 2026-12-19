import { Navigate, useParams } from "react-router-dom";
import { ROUTES } from "@/navigation/routes";

/**
 * Legacy telemetry route wrapper that redirects straight into the consolidated
 * Bus Registry split-panel workspace on the Live Telemetry tab.
 */
export function BusLiveTelemetryPage() {
  const { busId } = useParams<{ busId?: string }>();
  const params = new URLSearchParams({ tab: "powertrain" });
  if (busId) {
    params.set("busId", busId);
  }
  return <Navigate to={`${ROUTES.BUSES}?${params.toString()}`} replace />;
}

export default BusLiveTelemetryPage;
