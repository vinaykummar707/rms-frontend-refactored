import { useNavigate } from "react-router-dom";
import { useAgencyBranding } from "@/components/branding/AgencyBrandingSync";
import { useAuth } from "@/core/auth/useAuth";
import { ThemeSwitcher } from "@/components/theme/theme-switcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { MaintenanceRecord, MaintenanceScope } from "@/core/maintenance/types";
import { ROUTES } from "@/navigation/routes";
import {
  ArrowLeft,
  CalendarClock,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import { cn } from "cn";

interface MaintenanceScreenProps {
  mode: MaintenanceScope;
  record?: MaintenanceRecord | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  showBackButton?: boolean;
}

function formatEstimatedEnd(value?: string | null): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function MaintenanceScreen({
  mode,
  record,
  onRefresh,
  isRefreshing = false,
  showBackButton = false,
}: MaintenanceScreenProps) {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const agencyBranding = useAgencyBranding();

  const isGlobal = mode === "global";
  const targetLabel = record?.label || "This section";
  const heading =
    record?.title?.trim() ||
    (isGlobal
      ? "Scheduled Platform Maintenance"
      : `${targetLabel} is Temporarily Under Maintenance`);

  const description =
    record?.message?.trim() ||
    (isGlobal
      ? `${agencyBranding?.display_name || "Navitronix RMS"} is currently undergoing scheduled system maintenance. Normal portal access will resume shortly.`
      : `The ${targetLabel} module is temporarily paused while our engineering team completes updates. Other enabled sections remain available.`);

  const etaLabel = formatEstimatedEnd(record?.estimated_end_at);

  const card = (
    <Card variant="elevated" className="w-full max-w-lg pt-0">
      <div aria-hidden="true" className="h-1.5 w-full bg-warning" />
      <CardHeader className="gap-3 pt-5">
        <div className="flex items-start justify-between gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-warning/30 bg-warning-subtle text-warning shadow-2xs [&_svg]:size-5">
            <Wrench />
          </span>
          <Badge variant="warning" className="gap-1.5">
            <ShieldAlert className="size-3" />
            {isGlobal ? "System Maintenance" : "Module Maintenance"}
          </Badge>
        </div>
        <div className="space-y-1">
          <CardTitle className="text-xl font-bold tracking-tight">
            {heading}
          </CardTitle>
          <CardDescription className="text-sm leading-relaxed">
            {description}
          </CardDescription>
        </div>
      </CardHeader>

      <CardContent className="space-y-3">
        {etaLabel && (
          <div className="flex items-center gap-2.5 rounded-xl border border-warning/30 bg-warning-subtle/50 px-3.5 py-2.5 text-xs">
            <CalendarClock className="size-4 shrink-0 text-warning" />
            <div>
              <span className="block font-semibold text-foreground">
                Estimated Completion
              </span>
              <span className="tabular-nums text-muted-foreground">
                {etaLabel}
              </span>
            </div>
          </div>
        )}

        <div className="rounded-xl border border-border/80 bg-surface-sunken/70 px-3.5 py-2.5 text-xs text-muted-foreground">
          Status refreshes automatically in real time as soon as maintenance completes.
          {!isGlobal && " You can switch to other active modules using navigation."}
        </div>
      </CardContent>

      <CardFooter className="flex flex-wrap items-center justify-between gap-2 py-3">
        <div className="flex flex-wrap items-center gap-2">
          {onRefresh && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={onRefresh}
              disabled={isRefreshing}
            >
              <RefreshCw
                data-icon="inline-start"
                className={cn(isRefreshing && "animate-spin")}
              />
              Check Status
            </Button>
          )}
          {!isGlobal && showBackButton && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => navigate(ROUTES.HOME)}
            >
              <ArrowLeft data-icon="inline-start" />
              Return Home
            </Button>
          )}
        </div>

        {isGlobal && (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            onClick={() => void signOut()}
          >
            <LogOut data-icon="inline-start" />
            Sign out
          </Button>
        )}
      </CardFooter>
    </Card>
  );

  if (isGlobal) {
    return (
      <div className="relative flex min-h-screen w-full items-center justify-center bg-surface-sunken bg-[radial-gradient(ellipse_at_top,var(--warning-subtle)_0%,transparent_58%)] p-4 sm:p-6">
        <div className="absolute top-4 right-4 z-10">
          <ThemeSwitcher compact />
        </div>
        {card}
      </div>
    );
  }

  return (
    <div className="flex min-h-[380px] w-full flex-1 items-center justify-center p-4 sm:p-8">
      {card}
    </div>
  );
}

export default MaintenanceScreen;
