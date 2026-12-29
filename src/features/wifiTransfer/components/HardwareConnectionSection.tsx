import React, { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertCircle,
  Cpu,
  KeyRound,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { cn } from "cn";
import { useWifiTransferStore } from "../stores/useWifiTransferStore";

export function formatHardwareBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(1024));
  return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
}

interface HardwareConnectionSectionProps {
  disabled?: boolean;
  onStatusRefreshed?: () => void;
  showExtendedMeta?: boolean;
}

export const HardwareConnectionSection: React.FC<HardwareConnectionSectionProps> = ({
  disabled = false,
  onStatusRefreshed,
  showExtendedMeta = false,
}) => {
  const {
    hardwareIp,
    setHardwareIp,
    authToken,
    authRequired,
    authCheckedBy,
    isLoggingIn,
    authError,
    loginWithPin,
    logoutDevice,
    hardwareStatus,
    isCheckingStatus,
    statusError,
    checkStatus,
  } = useWifiTransferStore();

  const [inputIp, setInputIp] = useState<string>(hardwareIp);
  const [prevHardwareIp, setPrevHardwareIp] = useState<string>(hardwareIp);
  const [pinInput, setPinInput] = useState<string>("");

  if (hardwareIp !== prevHardwareIp) {
    setPrevHardwareIp(hardwareIp);
    setInputIp(hardwareIp);
  }

  const handleIpBlur = () => {
    if (inputIp.trim() && inputIp.trim() !== hardwareIp) {
      setHardwareIp(inputIp);
    }
  };

  const handleConnect = async () => {
    if (inputIp.trim() !== hardwareIp) {
      setHardwareIp(inputIp);
    }
    const ok = await checkStatus();
    if (ok) {
      onStatusRefreshed?.();
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputIp.trim() !== hardwareIp) {
      setHardwareIp(inputIp);
    }
    const ok = await loginWithPin(pinInput);
    if (ok) {
      setPinInput("");
      onStatusRefreshed?.();
    }
  };

  const stmReady =
    hardwareStatus?.stm32_status === "ready" ||
    hardwareStatus?.stm32_status === "connected";

  const sdReady =
    !hardwareStatus?.storage_status || hardwareStatus.storage_status === "ready";

  return (
    <div className="space-y-3 rounded-xl border border-border bg-card p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="size-4 text-brand-text" />
          <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            Bus Wi-Fi Hotspot Address
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hardwareStatus ? (
            <Badge variant="success" className="gap-1.5">
              <span className="relative flex size-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-current" />
              </span>
              Online ({hardwareStatus.device_id})
            </Badge>
          ) : authRequired ? (
            <Badge variant="info" className="gap-1">
              <KeyRound className="size-3" />
              PIN Required
            </Badge>
          ) : (
            <Badge variant="warning">Offline</Badge>
          )}

          {authToken && hardwareStatus && (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => logoutDevice()}
              disabled={disabled}
              title="Log out from ESP device session"
            >
              <LogOut data-icon="inline-start" />
              Log out
            </Button>
          )}
        </div>
      </div>

      {/* IP Input & Connect */}
      <div className="flex items-center gap-2">
        <div className="flex-1">
          <Input
            value={inputIp}
            onChange={(e) => setInputIp(e.target.value)}
            onBlur={handleIpBlur}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleConnect();
              }
            }}
            placeholder="192.168.4.1"
            className="font-mono"
            disabled={disabled}
            aria-label="Bus Wi-Fi Hotspot IP Address"
          />
        </div>
        <Button
          type="button"
          variant="neutral"
          size="sm"
          onClick={() => void handleConnect()}
          disabled={isCheckingStatus || disabled}
          className="shrink-0"
        >
          <RefreshCw
            data-icon="inline-start"
            className={cn(isCheckingStatus && "animate-spin")}
          />
          {hardwareStatus ? "Refresh" : "Connect"}
        </Button>
      </div>

      {/* PAS Admin PIN Login Box */}
      {authRequired && (
        <form
          onSubmit={handleLoginSubmit}
          className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3"
        >
          <div className="flex items-start gap-2">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-brand-text" />
            <div className="space-y-0.5 text-xs">
              <p className="font-semibold text-foreground">
                PAS Admin PIN Required
              </p>
              <p className="text-muted-foreground">
                The ESP device requires the PAS admin PIN (1–8 characters; factory default is{" "}
                <code className="font-mono text-foreground">1234</code> when offline).
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Input
              type="password"
              inputMode="numeric"
              maxLength={8}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="Enter PAS Admin PIN"
              disabled={isLoggingIn || disabled}
              className="font-mono"
              aria-label="PAS Admin PIN"
            />
            <Button
              type="submit"
              size="sm"
              disabled={isLoggingIn || disabled || !pinInput.trim()}
              className="shrink-0"
            >
              <ShieldCheck data-icon="inline-start" />
              {isLoggingIn ? "Verifying..." : "Unlock Device"}
            </Button>
          </div>

          {authError && (
            <p className="text-xs font-medium text-destructive">{authError}</p>
          )}
        </form>
      )}

      {/* Offline PIN fallback notice */}
      {hardwareStatus && authCheckedBy && authCheckedBy !== "PAS" && (
        <div className="rounded-md border border-warning/30 bg-warning/10 px-2.5 py-1.5 text-xs text-warning">
          PAS did not answer auth check; PIN was verified locally via{" "}
          <span className="font-semibold">{authCheckedBy}</span>.
        </div>
      )}

      {/* Active journey warning */}
      {hardwareStatus?.pas_journey && (
        <Alert>
          <AlertCircle />
          <AlertTitle>Journey Active on PAS</AlertTitle>
          <AlertDescription>
            A journey is running on the PAS. STM32 firmware flashing &amp; resets are blocked until
            you end it on the PAS (MENU &gt; OTA &gt; Start Update). Route copy and ESP OTA still work.
          </AlertDescription>
        </Alert>
      )}

      {/* Hardware Status Details Grid */}
      {hardwareStatus && (
        <div
          className={cn(
            "grid grid-cols-2 gap-2 pt-0.5 text-xs",
            showExtendedMeta ? "sm:grid-cols-3 lg:grid-cols-6" : "sm:grid-cols-4"
          )}
        >
          <div className="rounded-md border border-border/60 bg-muted/40 p-2">
            <span className="block text-xs text-muted-foreground">Device / Wi-Fi</span>
            <span
              className="block truncate font-semibold text-foreground"
              title={hardwareStatus.wifi_ssid || hardwareStatus.device_id}
            >
              {hardwareStatus.device_id}
              {hardwareStatus.wifi_clients !== undefined
                ? ` · ${hardwareStatus.wifi_clients} client(s)`
                : ""}
            </span>
          </div>

          <div className="rounded-md border border-border/60 bg-muted/40 p-2">
            <span className="block text-xs text-muted-foreground">ESP Firmware</span>
            <span
              className="block truncate font-mono font-semibold text-foreground"
              title={hardwareStatus.esp_build_date || hardwareStatus.esp_firmware}
            >
              {hardwareStatus.esp_firmware || "Unknown"}
            </span>
          </div>

          <div className="rounded-md border border-border/60 bg-muted/40 p-2">
            <span className="block text-xs text-muted-foreground">STM32 PAS</span>
            <span
              className={cn(
                "block truncate font-semibold capitalize",
                stmReady ? "text-success" : "text-warning"
              )}
              title={hardwareStatus.stm32_firmware || hardwareStatus.stm32_status}
            >
              {hardwareStatus.stm32_status}
              {hardwareStatus.stm32_firmware ? ` (${hardwareStatus.stm32_firmware})` : ""}
            </span>
          </div>

          <div className="rounded-md border border-border/60 bg-muted/40 p-2">
            <span className="block text-xs text-muted-foreground">SD Card Free</span>
            <span
              className={cn(
                "block truncate font-semibold tabular-nums",
                sdReady ? "text-foreground" : "text-destructive"
              )}
            >
              {hardwareStatus.storage_status === "not_mounted"
                ? "Not mounted"
                : hardwareStatus.free_bytes !== undefined
                  ? formatHardwareBytes(hardwareStatus.free_bytes)
                  : "Ready"}
            </span>
          </div>

          {showExtendedMeta && (
            <>
              <div className="rounded-md border border-border/60 bg-muted/40 p-2">
                <span className="block text-xs text-muted-foreground">UART Link</span>
                <span
                  className="block truncate font-mono font-semibold text-foreground"
                  title={hardwareStatus.link_note || hardwareStatus.uart}
                >
                  {hardwareStatus.uart || "UART0"}
                </span>
              </div>

              <div className="rounded-md border border-border/60 bg-muted/40 p-2">
                <span className="block text-xs text-muted-foreground">ESP Free Heap</span>
                <span className="block truncate font-mono font-semibold tabular-nums text-foreground">
                  {hardwareStatus.free_heap !== undefined
                    ? formatHardwareBytes(hardwareStatus.free_heap)
                    : "-"}
                </span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Status Error Notice */}
      {statusError && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Device unreachable ({statusError})</AlertTitle>
          <AlertDescription>
            Connect your computer to the Device&apos;s Wi-Fi hotspot (e.g.{" "}
            <code className="font-mono">NAVITRONIX-PAS-XXXX</code>), then click Connect.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
};
