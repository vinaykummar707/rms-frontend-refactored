import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmAlertDialog } from "@/components/common/ConfirmAlertDialog";
import { AccessRestrictedState } from "@/components/common/StateFeedback";
import {
  DetailFieldGrid,
  DetailFieldRow,
  DetailMetricGrid,
  DetailSection,
  DetailWorkspacePanel,
  MasterDetailLayout,
  MasterListItem,
  MasterListPanel,
} from "@/components/master-detail";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { PERMISSIONS } from "@/core/access/registry";
import { useAccess } from "@/core/access/useAccess";
import { notify } from "@/core/notifications/notificationService";
import {
  bootHoldStm32,
  cancelStmFlash,
  formatHardwareBytes,
  getStmFlashStatus,
  getStmImageInfo,
  getWifiSettings,
  isAuthRequiredError,
  pingHardware,
  probeStm32,
  resetStm32App,
  restartEspModule,
  restoreDefaultWifiSettings,
  saveWifiApSettings,
  startStmFlash,
  uploadEspOta,
  uploadStmImage,
  useWifiTransferStore,
  type IStmFlashStatusResponse,
  type IStmImageSummary,
  type IStmProbeResponse,
  type IWifiSettingsResponse,
} from "@/features/wifiTransfer";
import { cn } from "cn";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Cpu,
  FileUp,
  FolderOpen,
  HardDrive,
  KeyRound,
  LogOut,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  UploadCloud,
  Wifi,
  Wrench,
  X,
  Zap,
} from "lucide-react";

type WifiDeviceSectionKey = "overview" | "stm32" | "esp" | "wifi" | "sd-routes";

const FLASH_STEPS = [
  { key: "upload", label: "Upload to ESP" },
  { key: "bootloader", label: "Bootloader" },
  { key: "erase", label: "Erase" },
  { key: "write", label: "Write" },
  { key: "verify", label: "Verify" },
  { key: "start", label: "Start STM32" },
  { key: "done", label: "Done" },
] as const;

interface LogLine {
  id: string;
  time: string;
  text: string;
  level: "info" | "ok" | "warn" | "bad";
}

function makeLog(text: string, level: LogLine["level"] = "info"): LogLine {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    time: new Date().toLocaleTimeString(),
    text,
    level,
  };
}

function isPrintableAscii(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) return false;
  }
  return true;
}

export const WifiDevicePage: React.FC = () => {
  const { can } = useAccess();
  const canWifiView = can(PERMISSIONS.WIFI_DEVICE_VIEW);
  const canWifiManage = can(PERMISSIONS.WIFI_DEVICE_MANAGE);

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
    routesOnDevice,
    isLoadingRoutes,
    routesError,
    checkStatus,
    loadRoutesOnDevice,
    clearAuthSession,
  } = useWifiTransferStore();

  // ---- Split-panel Navigation & Connection Inputs ----
  const [activeSection, setActiveSection] = useState<WifiDeviceSectionKey>("overview");
  const [sectionSearch, setSectionSearch] = useState("");
  const [inputIp, setInputIp] = useState(hardwareIp);
  const [prevHardwareIp, setPrevHardwareIp] = useState(hardwareIp);
  const [pinInput, setPinInput] = useState("");

  if (hardwareIp !== prevHardwareIp) {
    setPrevHardwareIp(hardwareIp);
    setInputIp(hardwareIp);
  }

  // ---- Staged STM32 Image & Flash State ----
  const [stmImageInfo, setStmImageInfo] = useState<IStmImageSummary | null>(null);
  const [stmFile, setStmFile] = useState<File | null>(null);
  const [stmForceVector, setStmForceVector] = useState(false);
  const [stmVerify, setStmVerify] = useState(true);
  const [isStmBusy, setIsStmBusy] = useState(false);
  const [stmUploadPct, setStmUploadPct] = useState(0);
  const [stmPhase, setStmPhase] = useState<string>("upload");
  const [stmFailed, setStmFailed] = useState(false);
  const [stmStatusText, setStmStatusText] = useState("");
  const [stmFlashStatus, setStmFlashStatus] = useState<IStmFlashStatusResponse | null>(null);
  const [stmCanCancel, setStmCanCancel] = useState(false);
  const [stmLogs, setStmLogs] = useState<LogLine[]>([]);
  const [probeResult, setProbeResult] = useState<IStmProbeResponse | null>(null);
  const [isProbing, setIsProbing] = useState(false);
  const stmFileInputRef = useRef<HTMLInputElement>(null);
  const stmUploadAbortRef = useRef<AbortController | null>(null);
  const flashPollCancelledRef = useRef(false);

  // ---- ESP OTA & Restart State ----
  const [otaFile, setOtaFile] = useState<File | null>(null);
  const [isOtaBusy, setIsOtaBusy] = useState(false);
  const [isOtaUploading, setIsOtaUploading] = useState(false);
  const [otaPct, setOtaPct] = useState(0);
  const [otaStatusText, setOtaStatusText] = useState("");
  const [otaStatusTone, setOtaStatusTone] = useState<"info" | "ok" | "warn" | "bad">("info");
  const otaFileInputRef = useRef<HTMLInputElement>(null);
  const otaAbortRef = useRef<AbortController | null>(null);

  // ---- Wi-Fi AP Settings State ----
  const [wifiSettings, setWifiSettings] = useState<IWifiSettingsResponse | null>(null);
  const [isLoadingWifi, setIsLoadingWifi] = useState(false);
  const [newSsid, setNewSsid] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isSavingWifi, setIsSavingWifi] = useState(false);
  const [wifiMsg, setWifiMsg] = useState<{ text: string; tone: "ok" | "bad" } | null>(null);

  // ---- SD Route List Filter ----
  const [routeSearch, setRouteSearch] = useState("");

  // ---- Confirmation Dialogs ----
  const [confirmAction, setConfirmAction] = useState<
    null | "flash-stm" | "esp-ota" | "esp-restart" | "wifi-default"
  >(null);

  const appendStmLog = useCallback((text: string, level: LogLine["level"] = "info") => {
    setStmLogs((prev) => [...prev.slice(-299), makeLog(text, level)]);
  }, []);

  const loadDeviceDetails = useCallback(async () => {
    if (!hardwareIp || authRequired) return;
    try {
      const [img, wifi] = await Promise.all([
        getStmImageInfo(hardwareIp, authToken).catch(() => null),
        getWifiSettings(hardwareIp, authToken).catch(() => null),
      ]);
      if (img) setStmImageInfo(img);
      if (wifi) setWifiSettings(wifi);
    } catch (err) {
      if (isAuthRequiredError(err)) {
        clearAuthSession();
      }
    }
  }, [hardwareIp, authToken, authRequired, clearAuthSession]);

  useEffect(() => {
    if (!canWifiView) return;
    let cancelled = false;
    void checkStatus().then((ok) => {
      if (ok && !cancelled) void loadDeviceDetails();
    });
    return () => {
      cancelled = true;
    };
  }, [canWifiView, checkStatus, loadDeviceDetails]);

  const handleConnect = async () => {
    if (inputIp.trim() && inputIp.trim() !== hardwareIp) {
      setHardwareIp(inputIp);
    }
    const ok = await checkStatus();
    if (ok) {
      void loadDeviceDetails();
      void loadRoutesOnDevice();
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (inputIp.trim() && inputIp.trim() !== hardwareIp) {
      setHardwareIp(inputIp);
    }
    const ok = await loginWithPin(pinInput);
    if (ok) {
      setPinInput("");
      void loadDeviceDetails();
      void loadRoutesOnDevice();
    }
  };

  // ============================================================================
  // STM32 Flash & Bootloader Actions
  // ============================================================================

  const pollStmFlashJob = useCallback(async () => {
    let errs = 0;
    let idle = 0;
    let lastPhase = "";
    let started = false;
    flashPollCancelledRef.current = false;

    const finishStartedFallback = (reason: string) => {
      setStmPhase("done");
      setStmFailed(false);
      setStmUploadPct(100);
      setStmStatusText(`STM32 flashed, verified, and restarted (${reason}).`);
      appendStmLog(`Flashed, verified, and restarted; ${reason}`, "warn");
    };

    while (!flashPollCancelledRef.current) {
      await new Promise((r) => setTimeout(r, 500));
      let j: IStmFlashStatusResponse;
      try {
        j = await getStmFlashStatus(hardwareIp, authToken);
        errs = 0;
      } catch (err) {
        if (isAuthRequiredError(err)) {
          clearAuthSession();
          throw err;
        }
        errs++;
        if (errs >= (started ? 10 : 40)) {
          if (started) {
            finishStartedFallback("ESP did not confirm final start");
            return;
          }
          const msg = err instanceof Error ? err.message : "Lost contact with ESP";
          throw new Error(`Lost contact with ESP for 20s during flash: ${msg}`, {
            cause: err,
          });
        }
        setStmStatusText(`Waiting for ESP response... (${errs})`);
        continue;
      }

      setStmFlashStatus(j);
      const ph = !j.phase || j.phase === "queued" ? "bootloader" : j.phase;
      const state = j.state;

      if (state === "IDLE") {
        if (started) {
          finishStartedFallback("ESP restarted before final check");
          return;
        }
        idle++;
        if (idle > 10) {
          throw new Error("ESP restarted during flash; press Flash STM32 again.");
        }
        continue;
      }

      if (ph === "start" || ph === "done") {
        started = true;
      }

      if (state === "FLASHING" && ph === "countdown") {
        const rem = Math.max(1, (j.total || 5) - (j.done || 0));
        setStmCanCancel(true);
        setStmStatusText(`Starting flash in ${rem}s — press Cancel to abort.`);
        continue;
      }

      if (["erase", "write", "verify", "start", "done"].includes(ph)) {
        setStmCanCancel(false);
      }

      setStmPhase(state === "DONE" ? "done" : ph);
      setStmFailed(state === "FAILED");
      setStmUploadPct(state === "DONE" ? 100 : j.percent || 0);

      const part =
        ph === "erase"
          ? `sector ${j.done} of ${j.total}`
          : ph === "write" || ph === "verify"
            ? `${formatHardwareBytes(j.done)} of ${formatHardwareBytes(j.total)}`
            : "";

      const line = [
        state === "FLASHING" ? ph : state,
        part,
        j.pid && j.pid !== "0x000" ? `chip ${j.pid}, BL ${j.bootloader}` : "",
        `${((j.elapsed_ms || 0) / 1000).toFixed(1)}s`,
        j.message || "",
      ]
        .filter(Boolean)
        .join(" · ");

      setStmStatusText(line);

      if (ph !== lastPhase && state === "FLASHING") {
        appendStmLog(`${ph}...`);
        lastPhase = ph;
      }

      if (state !== "FLASHING" && state !== "IDLE") {
        appendStmLog(`${state}: ${j.message}`, state === "DONE" ? "ok" : "bad");
        if (state === "DONE") {
          appendStmLog(
            j.app_answered
              ? `STM32 restarted and answers: ${j.app_firmware}`
              : "STM32 restarted (firmware did not answer transfer protocol)",
            j.app_answered ? "ok" : "warn"
          );
          notify.success("STM32 firmware flashed and verified.");
          return;
        }
        throw new Error(j.message || "STM32 flash failed.");
      }
    }
  }, [hardwareIp, authToken, appendStmLog, clearAuthSession]);

  const executeFlashStm = async () => {
    if (isStmBusy) return;
    setConfirmAction(null);
    setIsStmBusy(true);
    setStmFailed(false);
    setStmCanCancel(true);
    setStmLogs([]);
    setStmFlashStatus(null);
    let currentPhase = "upload";

    try {
      if (stmFile) {
        currentPhase = "upload";
        setStmPhase("upload");
        setStmUploadPct(0);
        appendStmLog(`Uploading ${stmFile.name} (${formatHardwareBytes(stmFile.size)}) to ESP...`);
        const ac = new AbortController();
        stmUploadAbortRef.current = ac;

        const imgRes = await uploadStmImage(hardwareIp, stmFile, {
          token: authToken,
          force: stmForceVector,
          signal: ac.signal,
          onProgress: (loaded, total) => {
            const pct = total > 0 ? Math.round((loaded * 100) / total) : 0;
            setStmUploadPct(pct);
            setStmStatusText(
              `Uploading ${stmFile.name}: ${formatHardwareBytes(loaded)} / ${formatHardwareBytes(total)}`
            );
          },
        });
        stmUploadAbortRef.current = null;
        setStmImageInfo(imgRes);
        appendStmLog(
          `Stored on ESP: ${imgRes.name} (${formatHardwareBytes(imgRes.size)}, CRC ${imgRes.crc32})`,
          "ok"
        );
        setStmFile(null);
        if (stmFileInputRef.current) stmFileInputRef.current.value = "";
      }

      currentPhase = "bootloader";
      setStmPhase("bootloader");
      setStmUploadPct(0);
      setStmStatusText("BOOT0 high + reset: entering STM32 ROM bootloader...");
      await startStmFlash(hardwareIp, {
        token: authToken,
        verify: stmVerify,
        baud: 115200,
      });
      appendStmLog("STM32 flash job started.");
      await pollStmFlashJob();
    } catch (err: unknown) {
      stmUploadAbortRef.current = null;
      if (isAuthRequiredError(err)) {
        clearAuthSession();
      }
      const msg = err instanceof Error ? err.message : "STM32 flash failed.";
      const isCancelled = msg.toLowerCase().includes("cancel");
      setStmPhase(currentPhase);
      setStmFailed(!isCancelled);
      setStmStatusText(msg);
      appendStmLog(msg, isCancelled ? "warn" : "bad");
      if (!isCancelled) {
        notify.error(msg);
      } else {
        notify.info(msg);
      }
    } finally {
      setIsStmBusy(false);
      setStmCanCancel(false);
      void checkStatus();
    }
  };

  const handleCancelStmFlash = async () => {
    if (stmUploadAbortRef.current) {
      stmUploadAbortRef.current.abort();
      stmUploadAbortRef.current = null;
      return;
    }
    try {
      const res = await cancelStmFlash(hardwareIp, authToken);
      appendStmLog(res.message || "Flash cancel requested.", "warn");
      notify.info(res.message || "Flash cancelled.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Cancel failed.";
      appendStmLog(msg, "bad");
      notify.error(msg);
    }
  };

  const handleProbeStm = async (holdInBootloader: boolean) => {
    setIsProbing(true);
    try {
      const res = holdInBootloader
        ? await bootHoldStm32(hardwareIp, authToken)
        : await probeStm32(hardwareIp, authToken);
      setProbeResult(res);
      notify.success(
        holdInBootloader
          ? `STM32 held in bootloader (${res.chip}, BL ${res.bootloader})`
          : `STM32 probed (${res.chip}, BL ${res.bootloader})`
      );
      void checkStatus();
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) clearAuthSession();
      notify.error(err instanceof Error ? err.message : "STM32 probe failed.");
    } finally {
      setIsProbing(false);
    }
  };

  const handleResetStmApp = async () => {
    setIsProbing(true);
    try {
      const res = await resetStm32App(hardwareIp, authToken);
      notify.success(res.message || "STM32 reset into app firmware.");
      void checkStatus();
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) clearAuthSession();
      notify.error(err instanceof Error ? err.message : "Reset STM32 failed.");
    } finally {
      setIsProbing(false);
    }
  };

  // ============================================================================
  // ESP OTA & Restart Actions
  // ============================================================================

  const executeEspOta = async () => {
    if (!otaFile || isOtaBusy) return;
    setConfirmAction(null);
    setIsOtaBusy(true);
    setOtaPct(0);
    setOtaStatusTone("info");
    setOtaStatusText(`Uploading ${otaFile.name}...`);

    const ac = new AbortController();
    otaAbortRef.current = ac;
    setIsOtaUploading(true);

    try {
      await uploadEspOta(hardwareIp, otaFile, {
        token: authToken,
        signal: ac.signal,
        onProgress: (loaded, total) => {
          const pct = total > 0 ? Math.round((loaded * 100) / total) : 0;
          setOtaPct(pct);
          setOtaStatusText(
            `Uploading ${otaFile.name}: ${formatHardwareBytes(loaded)} / ${formatHardwareBytes(total)}`
          );
        },
      });
      otaAbortRef.current = null;
      setIsOtaUploading(false);
      setOtaPct(100);
      setOtaStatusTone("ok");
      setOtaStatusText("ESP firmware written and verified. Waiting for ESP restart...");
      notify.info("ESP OTA written. Waiting for module reboot...");

      await new Promise((r) => setTimeout(r, 4000));
      for (let i = 0; i < 30; i++) {
        try {
          const ping = await pingHardware(hardwareIp, authToken);
          if (ping.login_required) {
            clearAuthSession("ESP updated and restarted. Log in again with the PAS admin PIN.");
            setOtaStatusTone("ok");
            setOtaStatusText("ESP updated and restarted. Log in again above.");
            setIsOtaBusy(false);
            return;
          }
          setOtaStatusTone("ok");
          setOtaStatusText(`ESP is back online (${ping.firmware || "updated"}).`);
          setIsOtaBusy(false);
          void checkStatus();
          return;
        } catch {
          setOtaStatusText(
            `Waiting for ESP to come back online... (${4 + 2 * i}s). Rejoin the bus Wi-Fi if disconnected.`
          );
          await new Promise((r) => setTimeout(r, 2000));
        }
      }
      setOtaStatusTone("warn");
      setOtaStatusText(
        "No answer yet after reboot. Rejoin the NAVITRONIX-PAS Wi-Fi and click Connect."
      );
    } catch (err: unknown) {
      otaAbortRef.current = null;
      setIsOtaUploading(false);
      if (isAuthRequiredError(err)) clearAuthSession();
      const msg = err instanceof Error ? err.message : "ESP OTA failed.";
      const isCancelled = msg.toLowerCase().includes("cancel");
      setOtaStatusTone(isCancelled ? "warn" : "bad");
      setOtaStatusText(
        isCancelled ? "Cancelled: ESP keeps its current firmware." : msg
      );
      if (!isCancelled) notify.error(msg);
    } finally {
      setIsOtaBusy(false);
    }
  };

  const executeEspRestart = async () => {
    setConfirmAction(null);
    try {
      const res = await restartEspModule(hardwareIp, authToken);
      notify.success(res.message || "ESP Wi-Fi module restarting (~5s).");
      clearAuthSession("ESP restarted. Rejoin Wi-Fi if needed and log in again.");
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) clearAuthSession();
      notify.error(err instanceof Error ? err.message : "Restart failed.");
    }
  };

  // ============================================================================
  // Wi-Fi AP Settings Actions
  // ============================================================================

  const refreshWifiSettings = async () => {
    setIsLoadingWifi(true);
    try {
      const res = await getWifiSettings(hardwareIp, authToken);
      setWifiSettings(res);
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) clearAuthSession();
      notify.error(err instanceof Error ? err.message : "Failed to load Wi-Fi settings.");
    } finally {
      setIsLoadingWifi(false);
    }
  };

  const handleSaveWifi = async (e: React.FormEvent) => {
    e.preventDefault();
    const ssid = newSsid.trim();
    const pass = newPassword;

    if (!ssid && !pass) {
      setWifiMsg({ text: "Enter a new Wi-Fi name and/or password.", tone: "bad" });
      return;
    }
    if (ssid && (ssid.length > 32 || !isPrintableAscii(ssid))) {
      setWifiMsg({
        text: "Wi-Fi name must be 1–32 printable ASCII characters.",
        tone: "bad",
      });
      return;
    }
    if (pass && (pass.length < 8 || pass.length > 63 || !isPrintableAscii(pass))) {
      setWifiMsg({
        text: "Password must be 8–63 printable ASCII characters.",
        tone: "bad",
      });
      return;
    }

    setIsSavingWifi(true);
    setWifiMsg(null);
    try {
      const res = await saveWifiApSettings(
        hardwareIp,
        {
          ...(ssid ? { ssid } : {}),
          ...(pass ? { password: pass } : {}),
        },
        authToken
      );
      setNewPassword("");
      setWifiMsg({
        text: res.message || "Wi-Fi settings saved; rejoin with the new credentials.",
        tone: "ok",
      });
      notify.success("Wi-Fi AP settings updated.");
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) clearAuthSession();
      setWifiMsg({
        text: err instanceof Error ? err.message : "Failed to save Wi-Fi settings.",
        tone: "bad",
      });
    } finally {
      setIsSavingWifi(false);
    }
  };

  const executeWifiDefault = async () => {
    setConfirmAction(null);
    setIsSavingWifi(true);
    try {
      const res = await restoreDefaultWifiSettings(hardwareIp, authToken);
      setWifiMsg({
        text: res.message || "Default Wi-Fi restored; rejoin the default SSID.",
        tone: "ok",
      });
      notify.success("Default Wi-Fi AP settings restored.");
    } catch (err: unknown) {
      if (isAuthRequiredError(err)) clearAuthSession();
      notify.error(err instanceof Error ? err.message : "Failed to restore defaults.");
    } finally {
      setIsSavingWifi(false);
    }
  };

  const filteredRoutes = useMemo(() => {
    const q = routeSearch.trim().toLowerCase();
    if (!q) return routesOnDevice;
    return routesOnDevice.filter((r) => String(r).toLowerCase().includes(q));
  }, [routesOnDevice, routeSearch]);

  const activeStmStepIdx = FLASH_STEPS.findIndex((s) => s.key === stmPhase);
  const currentStagedImage = stmImageInfo || hardwareStatus?.stm32_image || null;
  const deviceReady = Boolean(hardwareStatus && !authRequired);
  const isBusyAny = isStmBusy || isOtaBusy;

  const sectionsMeta = useMemo(
    () => [
      {
        key: "overview" as const,
        title: "Device Telemetry & Status",
        subtitle: hardwareStatus
          ? `${hardwareStatus.device_id} · ${hardwareStatus.esp_firmware || "ESP"}`
          : "ESP-12F & STM32 health, UART link, and SD storage",
        icon: Activity,
        toneClass: "border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground",
        badge: hardwareStatus ? (
          <Badge variant="success" className="text-[10px]">
            Online
          </Badge>
        ) : authRequired ? (
          <Badge variant="info" className="text-[10px]">
            PIN
          </Badge>
        ) : (
          <Badge variant="warning" className="text-[10px]">
            Offline
          </Badge>
        ),
      },
      {
        key: "stm32" as const,
        title: "STM32 (PAS) Firmware",
        subtitle: currentStagedImage?.valid
          ? `Staged: ${currentStagedImage.name}`
          : "Flash signed PAS firmware & bootloader tools",
        icon: Zap,
        toneClass: "border-warning/35 bg-warning-subtle text-warning-subtle-foreground",
        badge: isStmBusy ? (
          <Badge variant="info" className="text-[10px]">
            Flashing
          </Badge>
        ) : currentStagedImage?.valid ? (
          <Badge variant="success" className="text-[10px]">
            Staged
          </Badge>
        ) : null,
      },
      {
        key: "esp" as const,
        title: "ESP-12F OTA & Control",
        subtitle: "Upload signed ESP OTA firmware & reboot Wi-Fi bridge",
        icon: UploadCloud,
        toneClass: "border-info/35 bg-info-subtle text-info-subtle-foreground",
        badge: isOtaBusy ? (
          <Badge variant="info" className="text-[10px]">
            Updating
          </Badge>
        ) : null,
      },
      {
        key: "wifi" as const,
        title: "Wi-Fi Access Point",
        subtitle: wifiSettings?.ssid
          ? `SSID: ${wifiSettings.ssid}`
          : "Configure hotspot SSID, WPA2 password & defaults",
        icon: Wifi,
        toneClass: "border-brand-border/70 bg-brand-subtle text-brand-subtle-foreground",
        badge: wifiSettings ? (
          <Badge variant={wifiSettings.default ? "secondary" : "info"} className="text-[10px]">
            {wifiSettings.default ? "Default" : "Custom"}
          </Badge>
        ) : null,
      },
      {
        key: "sd-routes" as const,
        title: "SD Card Routes",
        subtitle: "Inspect route IDs stored on PAS SD card",
        icon: HardDrive,
        toneClass: "border-success/35 bg-success-subtle text-success-subtle-foreground",
        badge: (
          <Badge variant="secondary" className="tabular-nums text-[10px]">
            {routesOnDevice.length}
          </Badge>
        ),
      },
    ],
    [
      hardwareStatus,
      authRequired,
      currentStagedImage,
      isStmBusy,
      isOtaBusy,
      wifiSettings,
      routesOnDevice.length,
    ]
  );

  const visibleSections = useMemo(() => {
    const q = sectionSearch.trim().toLowerCase();
    if (!q) return sectionsMeta;
    return sectionsMeta.filter(
      (s) =>
        s.title.toLowerCase().includes(q) || s.subtitle.toLowerCase().includes(q)
    );
  }, [sectionsMeta, sectionSearch]);

  const currentSectionMeta =
    sectionsMeta.find((s) => s.key === activeSection) || sectionsMeta[0];
  const CurrentSectionIcon = currentSectionMeta.icon;

  if (!canWifiView) {
    return (
      <AccessRestrictedState
        title="Wi-Fi Device Access Restricted"
        description="Your role or organization does not have the Wi-Fi Device & OTA permission enabled."
      />
    );
  }

  const masterPanel = (
    <MasterListPanel
      title="Wi-Fi Device & OTA"
      icon={<Cpu />}
      count={sectionsMeta.length}
      searchValue={sectionSearch}
      onSearchChange={setSectionSearch}
      searchPlaceholder="Search device tools..."
      headerActions={
        <Button
          variant="secondary"
          size="icon-sm"
          onClick={() => void handleConnect()}
          disabled={isCheckingStatus || isBusyAny}
          aria-label="Refresh device status"
          title="Connect / Refresh"
        >
          <RefreshCw className={cn(isCheckingStatus && "animate-spin")} />
        </Button>
      }
      filters={
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <Input
              value={inputIp}
              onChange={(e) => setInputIp(e.target.value)}
              onBlur={() => {
                if (inputIp.trim() && inputIp.trim() !== hardwareIp) {
                  setHardwareIp(inputIp);
                }
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleConnect();
                }
              }}
              placeholder="192.168.4.1"
              className="h-8 font-mono text-xs"
              disabled={isBusyAny}
              aria-label="Bus Wi-Fi Hotspot IP Address"
            />
            <Button
              type="button"
              variant="neutral"
              size="sm"
              className="h-8 shrink-0"
              onClick={() => void handleConnect()}
              disabled={isCheckingStatus || isBusyAny}
            >
              {hardwareStatus ? "Refresh" : "Connect"}
            </Button>
          </div>
          <div className="flex items-center justify-between text-[11px] text-muted-foreground">
            <span>
              {hardwareStatus
                ? `Connected · ${hardwareStatus.device_id}`
                : authRequired
                  ? "Locked · Enter PAS Admin PIN"
                  : "Disconnected"}
            </span>
            {authToken && hardwareStatus && (
              <button
                type="button"
                onClick={() => void logoutDevice()}
                disabled={isBusyAny}
                className="inline-flex items-center gap-1 font-medium text-foreground hover:underline disabled:opacity-50"
              >
                <LogOut className="size-3" />
                Log out
              </button>
            )}
          </div>
        </div>
      }
      isEmpty={visibleSections.length === 0}
      emptyIcon={<Cpu className="size-5 text-muted-foreground" />}
      emptyTitle="No matching sections"
      emptyDescription="Clear the search filter to view all Wi-Fi device operations."
      footer={
        <div className="flex items-center justify-between text-[11px] text-muted-foreground">
          <span className="truncate font-mono">{hardwareIp}</span>
          <span className="truncate">
            {hardwareStatus?.esp_firmware || "ESP-12F Bridge"}
          </span>
        </div>
      }
    >
      {visibleSections.map((sec) => {
        const SecIcon = sec.icon;
        return (
          <MasterListItem
            key={sec.key}
            selected={activeSection === sec.key}
            onSelect={() => setActiveSection(sec.key)}
            leading={
              <span
                className={cn(
                  "flex size-8 shrink-0 items-center justify-center rounded-lg border",
                  sec.toneClass
                )}
              >
                <SecIcon className="size-4" />
              </span>
            }
            title={sec.title}
            subtitle={sec.subtitle}
            trailing={sec.badge}
          />
        );
      })}
    </MasterListPanel>
  );

  const detailPanel = (
    <DetailWorkspacePanel
      mode="view"
      icon={<CurrentSectionIcon />}
      title={currentSectionMeta.title}
      subtitle={
        hardwareStatus
          ? `${hardwareStatus.device_id} · Wi-Fi ${hardwareStatus.wifi_ssid || "-"} (${hardwareStatus.wifi_clients ?? 0} client(s))`
          : `Target IP: ${hardwareIp}`
      }
      badges={
        <>
          {hardwareStatus ? (
            <Badge variant="success">Online</Badge>
          ) : authRequired ? (
            <Badge variant="info">PIN Required</Badge>
          ) : (
            <Badge variant="warning">Offline</Badge>
          )}
          {hardwareStatus?.stm32_status && (
            <Badge
              variant={
                hardwareStatus.stm32_status === "ready" ? "success" : "warning"
              }
              className="capitalize"
            >
              STM32: {hardwareStatus.stm32_status}
            </Badge>
          )}
          {hardwareStatus?.pas_journey && (
            <Badge variant="destructive">Journey Active</Badge>
          )}
        </>
      }
      actions={
        <>
          <Button
            type="button"
            variant="neutral"
            size="sm"
            onClick={() => void handleConnect()}
            disabled={isCheckingStatus || isBusyAny}
          >
            <RefreshCw
              data-icon="inline-start"
              className={cn(isCheckingStatus && "animate-spin")}
            />
            {hardwareStatus ? "Refresh" : "Connect"}
          </Button>
          {authToken && hardwareStatus && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void logoutDevice()}
              disabled={isBusyAny}
            >
              <LogOut data-icon="inline-start" />
              Log out
            </Button>
          )}
        </>
      }
    >
      {/* Hidden file inputs */}
      <input
        ref={stmFileInputRef}
        type="file"
        accept=".bin"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0] || null;
          setStmFile(f);
        }}
      />
      <input
        ref={otaFileInputRef}
        type="file"
        accept=".bin"
        className="hidden"
        onChange={(e) => setOtaFile(e.target.files?.[0] || null)}
      />

      {/* Auth Gate Banner (PAS Admin PIN) */}
      {authRequired && (
        <DetailSection
          title="Unlock ESP Device (PAS Admin PIN)"
          description="The ESP device requires the PAS admin PIN (1–8 characters; factory default 1234 when offline)."
          icon={<KeyRound />}
          tone="warning"
        >
          <form onSubmit={handleLoginSubmit} className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                type="password"
                inputMode="numeric"
                maxLength={8}
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Enter PAS Admin PIN"
                disabled={isLoggingIn || isBusyAny}
                className="max-w-xs font-mono"
                aria-label="PAS Admin PIN"
              />
              <Button
                type="submit"
                size="sm"
                disabled={isLoggingIn || isBusyAny || !pinInput.trim()}
              >
                <ShieldCheck data-icon="inline-start" />
                {isLoggingIn ? "Verifying..." : "Unlock Device"}
              </Button>
            </div>
            {authError && (
              <p className="text-xs font-medium text-destructive">{authError}</p>
            )}
          </form>
        </DetailSection>
      )}

      {/* Offline PIN fallback or Unreachable Alerts */}
      {hardwareStatus && authCheckedBy && authCheckedBy !== "PAS" && (
        <Alert>
          <AlertCircle />
          <AlertTitle>Verified via {authCheckedBy}</AlertTitle>
          <AlertDescription>
            The PAS did not answer the auth check; PIN was verified locally by the ESP.
          </AlertDescription>
        </Alert>
      )}

      {hardwareStatus?.pas_journey && (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Journey Active on PAS</AlertTitle>
          <AlertDescription>
            STM32 firmware flashing &amp; resets are blocked while a journey runs on the PAS
            (end it on PAS: MENU &gt; OTA &gt; Start Update). ESP OTA and route inspection remain available.
          </AlertDescription>
        </Alert>
      )}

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

      {!canWifiManage && (
        <Alert>
          <AlertCircle />
          <AlertTitle>Read-only Device Inspection</AlertTitle>
          <AlertDescription>
            Your role has <code className="font-mono">wifi_device.view</code> without{" "}
            <code className="font-mono">wifi_device.manage</code>. Firmware flashing and AP edits are disabled.
          </AlertDescription>
        </Alert>
      )}

      {/* ================================================================== */}
      {/* SECTION 1: Device Telemetry & Status                               */}
      {/* ================================================================== */}
      {activeSection === "overview" && (
        <>
          <DetailMetricGrid
            items={[
              {
                label: "ESP Firmware",
                value: hardwareStatus?.esp_firmware || "—",
                caption: hardwareStatus?.esp_build_date || "Not connected",
                icon: <Cpu />,
                tone: "brand",
              },
              {
                label: "STM32 PAS",
                value: hardwareStatus?.stm32_status || "—",
                caption: hardwareStatus?.stm32_firmware || "No app string",
                icon: <Zap />,
                tone: hardwareStatus?.stm32_status === "ready" ? "success" : "warning",
              },
              {
                label: "SD Storage Free",
                value:
                  hardwareStatus?.storage_status === "not_mounted"
                    ? "Not mounted"
                    : hardwareStatus?.free_bytes !== undefined
                      ? formatHardwareBytes(hardwareStatus.free_bytes)
                      : "—",
                caption: hardwareStatus?.storage_type || "SD card (STM32)",
                icon: <HardDrive />,
                tone:
                  hardwareStatus?.storage_status === "ready"
                    ? "success"
                    : hardwareStatus?.storage_status === "not_mounted"
                      ? "destructive"
                      : "neutral",
              },
              {
                label: "ESP Free Heap",
                value:
                  hardwareStatus?.free_heap !== undefined
                    ? formatHardwareBytes(hardwareStatus.free_heap)
                    : "—",
                caption: `${routesOnDevice.length} SD route(s) indexed`,
                icon: <Activity />,
                tone: "info",
              },
            ]}
          />

          <DetailSection
            title="Hardware Link & Runtime Details"
            description="Live diagnostics reported by GET /api/status"
            icon={<Cpu />}
            tone="brand"
          >
            <DetailFieldGrid columns={3}>
              <DetailFieldRow
                label="Device ID"
                value={hardwareStatus?.device_id}
                mono
              />
              <DetailFieldRow
                label="Wi-Fi Hotspot"
                value={
                  hardwareStatus
                    ? `${hardwareStatus.wifi_ssid || "—"} (${hardwareStatus.wifi_clients ?? 0} clients)`
                    : null
                }
              />
              <DetailFieldRow
                label="UART Bridge"
                value={hardwareStatus?.uart}
                mono
              />
              <DetailFieldRow
                label="Link Note"
                value={hardwareStatus?.link_note || "—"}
              />
              <DetailFieldRow
                label="Last Route Copy"
                value={hardwareStatus?.last_upload_status || "—"}
                mono
              />
              <DetailFieldRow
                label="Max Stream Frame"
                value={
                  hardwareStatus?.max_chunk_bytes
                    ? `${hardwareStatus.max_chunk_bytes} B`
                    : null
                }
                mono
              />
            </DetailFieldGrid>
          </DetailSection>

          <DetailSection
            title="Staged STM32 Image on ESP"
            description="Binary staged in ESP stmimg flash partition"
            icon={<Zap />}
            tone="info"
            actions={
              <Button
                type="button"
                variant="neutral"
                size="xs"
                onClick={() => setActiveSection("stm32")}
              >
                Open STM32 Flasher
              </Button>
            }
          >
            <DetailFieldGrid columns={3}>
              <DetailFieldRow
                label="Image Status"
                value={currentStagedImage?.valid ? "Valid & Staged" : "None staged"}
              />
              <DetailFieldRow
                label="File Name"
                value={currentStagedImage?.name || "—"}
                mono
              />
              <DetailFieldRow
                label="Size / CRC-32"
                value={
                  currentStagedImage?.valid
                    ? `${formatHardwareBytes(currentStagedImage.size)} · ${currentStagedImage.crc32}`
                    : "—"
                }
                mono
              />
            </DetailFieldGrid>
          </DetailSection>
        </>
      )}

      {/* ================================================================== */}
      {/* SECTION 2: STM32 (PAS) Firmware Flashing & Bootloader              */}
      {/* ================================================================== */}
      {activeSection === "stm32" && (
        <>
          <DetailSection
            title="PAS (STM32F405) Firmware Flasher"
            description="Only signed pas_firmware_ota.bin builds are accepted. Blocked while a journey runs."
            icon={<Zap />}
            tone="warning"
            actions={
              currentStagedImage?.valid ? (
                <Badge variant="success">Staged: {currentStagedImage.name}</Badge>
              ) : (
                <Badge variant="secondary">No staged image</Badge>
              )
            }
          >
            <div className="space-y-4">
              {currentStagedImage?.valid && (
                <DetailFieldGrid columns={3}>
                  <DetailFieldRow
                    label="Stored Image"
                    value={currentStagedImage.name || "—"}
                    mono
                  />
                  <DetailFieldRow
                    label="Size"
                    value={formatHardwareBytes(currentStagedImage.size)}
                    mono
                  />
                  <DetailFieldRow
                    label="CRC-32 / Reset"
                    value={`${currentStagedImage.crc32} · ${currentStagedImage.reset || "—"}`}
                    mono
                  />
                </DetailFieldGrid>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="neutral"
                  size="sm"
                  onClick={() => stmFileInputRef.current?.click()}
                  disabled={!canWifiManage || isStmBusy}
                >
                  <FileUp data-icon="inline-start" />
                  Choose .bin
                </Button>
                <span className="text-xs text-muted-foreground">
                  {stmFile
                    ? `Selected: ${stmFile.name} (${formatHardwareBytes(stmFile.size)})`
                    : "No new file selected — Flash STM32 will use the image staged on the ESP."}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs">
                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox
                    checked={stmVerify}
                    onCheckedChange={(v) => setStmVerify(Boolean(v))}
                    disabled={!canWifiManage || isStmBusy}
                  />
                  <span>Verify flash contents after writing</span>
                </label>

                <label className="flex cursor-pointer items-center gap-2">
                  <Checkbox
                    checked={stmForceVector}
                    onCheckedChange={(v) => setStmForceVector(Boolean(v))}
                    disabled={!canWifiManage || isStmBusy}
                  />
                  <span>Force upload (skip vector table check)</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    !canWifiManage ||
                    !deviceReady ||
                    isStmBusy ||
                    Boolean(hardwareStatus?.pas_journey) ||
                    (!stmFile && !currentStagedImage?.valid)
                  }
                  onClick={() => setConfirmAction("flash-stm")}
                >
                  <Zap data-icon="inline-start" />
                  {isStmBusy ? "Flashing STM32..." : "Flash STM32"}
                </Button>

                {isStmBusy && stmCanCancel && (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => void handleCancelStmFlash()}
                  >
                    <X data-icon="inline-start" />
                    Cancel Flash
                  </Button>
                )}
              </div>

              {(isStmBusy || stmStatusText || stmFlashStatus) && (
                <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
                  <div className="flex flex-wrap gap-1.5">
                    {FLASH_STEPS.map((step, idx) => {
                      const isDone =
                        stmPhase === "done" || (!stmFailed && activeStmStepIdx > idx);
                      const isCurrent = stmPhase === step.key && stmPhase !== "done";
                      return (
                        <Badge
                          key={step.key}
                          variant={
                            isCurrent && stmFailed
                              ? "destructive"
                              : isDone
                                ? "success"
                                : isCurrent
                                  ? "info"
                                  : "secondary"
                          }
                        >
                          {step.label}
                        </Badge>
                      );
                    })}
                  </div>

                  <Progress
                    value={stmUploadPct}
                    className={cn(
                      "h-2",
                      stmPhase === "done" &&
                        !stmFailed &&
                        "[&_[data-slot=progress-indicator]]:bg-success",
                      stmFailed && "[&_[data-slot=progress-indicator]]:bg-destructive"
                    )}
                  />

                  <p
                    className={cn(
                      "text-xs",
                      stmFailed
                        ? "font-medium text-destructive"
                        : stmPhase === "done"
                          ? "font-medium text-success"
                          : "text-muted-foreground"
                    )}
                  >
                    {stmStatusText}
                  </p>
                </div>
              )}
            </div>
          </DetailSection>

          <DetailSection
            title="Bootloader & Hardware Reset Controls"
            description="Control STM32 BOOT0 and NRST lines directly over the ESP link"
            icon={<Wrench />}
            tone="neutral"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  variant="neutral"
                  size="sm"
                  disabled={
                    !canWifiManage ||
                    !deviceReady ||
                    isStmBusy ||
                    isProbing ||
                    Boolean(hardwareStatus?.pas_journey)
                  }
                  onClick={() => void handleResetStmApp()}
                >
                  <Play data-icon="inline-start" />
                  Reset STM32 (Run App)
                </Button>

                <Button
                  type="button"
                  variant="neutral"
                  size="sm"
                  disabled={
                    !canWifiManage ||
                    !deviceReady ||
                    isStmBusy ||
                    isProbing ||
                    Boolean(hardwareStatus?.pas_journey)
                  }
                  onClick={() => void handleProbeStm(false)}
                >
                  <Wrench data-icon="inline-start" />
                  Probe Bootloader
                </Button>

                <Button
                  type="button"
                  variant="neutral"
                  size="sm"
                  disabled={
                    !canWifiManage ||
                    !deviceReady ||
                    isStmBusy ||
                    isProbing ||
                    Boolean(hardwareStatus?.pas_journey)
                  }
                  onClick={() => void handleProbeStm(true)}
                >
                  <ShieldAlert data-icon="inline-start" />
                  Hold in Bootloader
                </Button>
              </div>

              {probeResult && (
                <DetailFieldGrid columns={2}>
                  <DetailFieldRow
                    label="Status / Chip"
                    value={`${probeResult.status} · ${probeResult.chip} (${probeResult.pid})`}
                  />
                  <DetailFieldRow
                    label="ROM Bootloader"
                    value={`v${probeResult.bootloader} (sync tries: ${probeResult.sync_tries})`}
                    mono
                  />
                  <DetailFieldRow
                    label="Vectors (SP / Reset)"
                    value={`${probeResult.sp} / ${probeResult.reset}`}
                    mono
                  />
                  <DetailFieldRow
                    label="Read Protection"
                    value={probeResult.read_protected ? "Enabled" : "None"}
                  />
                </DetailFieldGrid>
              )}
            </div>
          </DetailSection>

          {stmLogs.length > 0 && (
            <DetailSection
              title={`STM32 Flash Log (${stmLogs.length})`}
              icon={<Terminal />}
              tone="neutral"
            >
              <div className="max-h-56 overflow-y-auto rounded-lg bg-zinc-950 p-3 font-mono text-[11px] leading-relaxed text-zinc-200">
                {stmLogs.map((l) => (
                  <div
                    key={l.id}
                    className={cn(
                      l.level === "ok" && "text-emerald-400",
                      l.level === "warn" && "text-amber-300",
                      l.level === "bad" && "text-rose-400"
                    )}
                  >
                    <span className="text-zinc-500">[{l.time}] </span>
                    {l.text}
                  </div>
                ))}
              </div>
            </DetailSection>
          )}
        </>
      )}

      {/* ================================================================== */}
      {/* SECTION 3: ESP-12F OTA & Module Restart                            */}
      {/* ================================================================== */}
      {activeSection === "esp" && (
        <DetailSection
          title="ESP-12F Wi-Fi Bridge OTA Update"
          description="Upload a signed esp_firmware_ota.bin build. The ESP restarts automatically after verification."
          icon={<UploadCloud />}
          tone="info"
        >
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                variant="neutral"
                size="sm"
                onClick={() => otaFileInputRef.current?.click()}
                disabled={!canWifiManage || isOtaBusy}
              >
                <FileUp data-icon="inline-start" />
                Choose OTA .bin
              </Button>
              <span className="text-xs text-muted-foreground">
                {otaFile
                  ? `Selected: ${otaFile.name} (${formatHardwareBytes(otaFile.size)})`
                  : "No ESP OTA firmware file chosen."}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={!canWifiManage || !deviceReady || !otaFile || isOtaBusy}
                onClick={() => setConfirmAction("esp-ota")}
              >
                <UploadCloud data-icon="inline-start" />
                {isOtaBusy ? "Updating ESP..." : "Update ESP Firmware"}
              </Button>

              {isOtaBusy && isOtaUploading && (
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => otaAbortRef.current?.abort()}
                >
                  <X data-icon="inline-start" />
                  Cancel Upload
                </Button>
              )}

              <Button
                type="button"
                variant="neutral"
                size="sm"
                disabled={!canWifiManage || !deviceReady || isOtaBusy || isStmBusy}
                onClick={() => setConfirmAction("esp-restart")}
              >
                <RotateCcw data-icon="inline-start" />
                Restart Wi-Fi Module
              </Button>
            </div>

            {(isOtaBusy || otaStatusText) && (
              <div className="space-y-2 rounded-xl border border-border bg-muted/20 p-3.5">
                <Progress
                  value={otaPct}
                  className={cn(
                    "h-2",
                    otaStatusTone === "ok" && "[&_[data-slot=progress-indicator]]:bg-success",
                    otaStatusTone === "bad" && "[&_[data-slot=progress-indicator]]:bg-destructive"
                  )}
                />
                <p
                  className={cn(
                    "text-xs",
                    otaStatusTone === "ok" && "font-medium text-success",
                    otaStatusTone === "warn" && "font-medium text-warning",
                    otaStatusTone === "bad" && "font-medium text-destructive",
                    otaStatusTone === "info" && "text-muted-foreground"
                  )}
                >
                  {otaStatusText}
                </p>
              </div>
            )}
          </div>
        </DetailSection>
      )}

      {/* ================================================================== */}
      {/* SECTION 4: Wi-Fi Access Point Settings                             */}
      {/* ================================================================== */}
      {activeSection === "wifi" && (
        <DetailSection
          title="ESP Access Point Configuration"
          description="Leave a field blank to keep its current value. Changing credentials disconnects active clients."
          icon={<Wifi />}
          tone="brand"
          actions={
            <Button
              type="button"
              variant="neutral"
              size="xs"
              disabled={!deviceReady || isLoadingWifi}
              onClick={() => void refreshWifiSettings()}
            >
              <RefreshCw
                data-icon="inline-start"
                className={cn(isLoadingWifi && "animate-spin")}
              />
              Refresh
            </Button>
          }
        >
          <div className="space-y-4">
            {wifiSettings && (
              <DetailFieldGrid columns={3}>
                <DetailFieldRow
                  label="Current SSID"
                  value={wifiSettings.ssid}
                  mono
                />
                <DetailFieldRow
                  label="Current Password"
                  value={wifiSettings.password}
                  mono
                />
                <DetailFieldRow
                  label="Mode / Clients"
                  value={`${
                    wifiSettings.default
                      ? "Factory default"
                      : `Custom (default: ${wifiSettings.default_ssid})`
                  } · ${wifiSettings.clients} client(s)`}
                />
              </DetailFieldGrid>
            )}

            {wifiSettings?.last_restart && (
              <Alert>
                <AlertCircle />
                <AlertTitle>Last Self-Restart Note</AlertTitle>
                <AlertDescription>{wifiSettings.last_restart}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSaveWifi} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ap-ssid">New Wi-Fi Name (SSID)</Label>
                  <Input
                    id="ap-ssid"
                    maxLength={32}
                    value={newSsid}
                    onChange={(e) => setNewSsid(e.target.value)}
                    placeholder={wifiSettings?.ssid || "Bus number or custom SSID"}
                    disabled={!canWifiManage || !deviceReady || isSavingWifi}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ap-pass">New Password (8–63 chars)</Label>
                  <Input
                    id="ap-pass"
                    type="password"
                    maxLength={63}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Leave empty to keep current password"
                    disabled={!canWifiManage || !deviceReady || isSavingWifi}
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="submit"
                  size="sm"
                  disabled={!canWifiManage || !deviceReady || isSavingWifi}
                >
                  <Save data-icon="inline-start" />
                  {isSavingWifi ? "Saving..." : "Save Wi-Fi Settings"}
                </Button>

                <Button
                  type="button"
                  variant="neutral"
                  size="sm"
                  disabled={!canWifiManage || !deviceReady || isSavingWifi}
                  onClick={() => setConfirmAction("wifi-default")}
                >
                  <Settings2 data-icon="inline-start" />
                  Restore Default
                </Button>
              </div>

              {wifiMsg && (
                <p
                  className={cn(
                    "flex items-center gap-1.5 text-xs font-medium",
                    wifiMsg.tone === "ok" ? "text-success" : "text-destructive"
                  )}
                >
                  {wifiMsg.tone === "ok" ? (
                    <CheckCircle2 className="size-3.5" />
                  ) : (
                    <AlertCircle className="size-3.5" />
                  )}
                  {wifiMsg.text}
                </p>
              )}
            </form>
          </div>
        </DetailSection>
      )}

      {/* ================================================================== */}
      {/* SECTION 5: SD Card Routes                                          */}
      {/* ================================================================== */}
      {activeSection === "sd-routes" && (
        <DetailSection
          title="Routes Stored on PAS SD Card"
          description="Live route IDs reported by the STM32 PAS firmware via GET /api/routes"
          icon={<HardDrive />}
          tone="success"
          actions={
            <Button
              type="button"
              variant="neutral"
              size="xs"
              disabled={!deviceReady || isLoadingRoutes}
              onClick={() => void loadRoutesOnDevice()}
            >
              <RefreshCw
                data-icon="inline-start"
                className={cn(isLoadingRoutes && "animate-spin")}
              />
              Refresh List
            </Button>
          }
        >
          <div className="space-y-3">
            {routesError && (
              <Alert variant="destructive">
                <AlertCircle />
                <AlertTitle>Could not load routes</AlertTitle>
                <AlertDescription>{routesError}</AlertDescription>
              </Alert>
            )}

            <div className="relative max-w-xs">
              <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
              <Input
                value={routeSearch}
                onChange={(e) => setRouteSearch(e.target.value)}
                placeholder="Filter route IDs..."
                className="pl-8 text-xs"
              />
            </div>

            {filteredRoutes.length === 0 ? (
              <div className="flex items-center gap-2 rounded-lg border border-dashed border-border p-6 text-xs text-muted-foreground">
                <FolderOpen className="size-4" />
                <span>
                  {deviceReady
                    ? "No routes found on PAS SD card (or none match the filter)."
                    : "Connect and unlock the device to list routes on its SD card."}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {filteredRoutes.map((routeId) => (
                  <Badge
                    key={routeId}
                    variant="secondary"
                    className="px-2.5 py-1 font-mono text-xs"
                  >
                    {routeId}
                  </Badge>
                ))}
              </div>
            )}
          </div>
        </DetailSection>
      )}
    </DetailWorkspacePanel>
  );

  return (
    <>
      <MasterDetailLayout
        master={masterPanel}
        detail={detailPanel}
        masterDefaultSize="30%"
        masterMinSize={300}
        masterMaxSize="42%"
      />

      {/* Confirmation Dialogs */}
      <ConfirmAlertDialog
        open={confirmAction === "flash-stm"}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title="Flash PAS (STM32) Firmware?"
        description={`The PAS stops and restarts with ${
          stmFile ? stmFile.name : currentStagedImage?.name || "the staged image"
        }. Do not power off the bus unit until flashing completes.`}
        confirmLabel="Flash STM32"
        onConfirm={() => void executeFlashStm()}
      />

      <ConfirmAlertDialog
        open={confirmAction === "esp-ota"}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title="Update ESP Wi-Fi Module Firmware?"
        description={`Upload and apply ${otaFile?.name || "firmware"} to the ESP-12F. Wi-Fi drops briefly while it restarts; rejoin the bus hotspot afterwards.`}
        confirmLabel="Update ESP"
        onConfirm={() => void executeEspOta()}
      />

      <ConfirmAlertDialog
        open={confirmAction === "esp-restart"}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title="Restart ESP Wi-Fi Module?"
        description="The Wi-Fi link restarts for ~5 seconds while the PAS continues running normally."
        confirmLabel="Restart ESP"
        onConfirm={() => void executeEspRestart()}
      />

      <ConfirmAlertDialog
        open={confirmAction === "wifi-default"}
        onOpenChange={(open) => !open && setConfirmAction(null)}
        title="Restore Default Wi-Fi Settings?"
        description={`Reset SSID and password back to factory defaults (${
          wifiSettings?.default_ssid || "NAVITRONIX-PAS-XXXX"
        }). Active Wi-Fi clients will disconnect.`}
        confirmLabel="Restore Default"
        tone="destructive"
        onConfirm={() => void executeWifiDefault()}
      />
    </>
  );
};

export default WifiDevicePage;
