import { createContext, useContext, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuthStore } from "@/core/auth/authStore";
import { fetchPublicAgencyBranding } from "@/core/branding/brandingService";
import type { AgencyBrandIdentity } from "@/core/branding/types";

const FALLBACK_TITLE = "Navitronix RMS";
const CSS_PROPERTIES = [
  "--primary",
  "--primary-foreground",
  "--brand",
  "--brand-foreground",
  "--brand-emphasis",
  "--brand-emphasis-foreground",
  "--brand-border",
  "--sidebar-primary",
  "--sidebar-primary-foreground",
  "--ring",
] as const;

const AgencyBrandingContext = createContext<AgencyBrandIdentity | null>(null);

function normalizeColor(value: string | null | undefined): string | null {
  if (!value || !/^#(?:[\da-f]{3}|[\da-f]{6})$/i.test(value.trim())) return null;
  const normalized = value.trim().toLowerCase();
  if (normalized.length === 4) {
    return `#${normalized[1]}${normalized[1]}${normalized[2]}${normalized[2]}${normalized[3]}${normalized[3]}`;
  }
  return normalized;
}

function foregroundFor(hex: string): string {
  const channels = hex.slice(1).match(/.{2}/g)?.map((v) => parseInt(v, 16) / 255) ?? [0, 0, 0];
  const [r, g, b] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.42 ? "#111827" : "#ffffff";
}

function validLogoUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function AgencyBrandingSync({ children }: { children: React.ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const hostname = typeof window === "undefined" ? "" : window.location.hostname;
  const { data: publicBranding } = useQuery({
    queryKey: ["public-agency-branding", hostname],
    queryFn: () => fetchPublicAgencyBranding(hostname),
    enabled: !user && Boolean(hostname),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const authenticatedBranding = user?.agency_branding;
  const branding = authenticatedBranding?.agency_mode_enabled
    ? authenticatedBranding
    : user
      ? null
      : publicBranding;
  const fallbackName = user
    ? user.organization?.name || "Transit Portal"
    : publicBranding?.agency_mode_enabled
      ? "Transit Portal"
      : FALLBACK_TITLE;
  const displayName = branding?.display_name?.trim() || fallbackName;

  useEffect(() => {
    const root = document.documentElement;
    const color = branding?.agency_mode_enabled
      ? normalizeColor(branding.primary_color)
      : null;
    const values: Record<string, string> = {};
    if (color) {
      const foreground = foregroundFor(color);
      values["--primary"] = color;
      values["--primary-foreground"] = foreground;
      values["--brand"] = color;
      values["--brand-foreground"] = foreground;
      values["--brand-emphasis"] = color;
      values["--brand-emphasis-foreground"] = foreground;
      values["--brand-border"] = `color-mix(in srgb, ${color} 68%, var(--border))`;
      values["--sidebar-primary"] = color;
      values["--sidebar-primary-foreground"] = foreground;
      values["--ring"] = color;
    }
    for (const property of CSS_PROPERTIES) {
      if (values[property]) root.style.setProperty(property, values[property]);
      else root.style.removeProperty(property);
    }
    document.title = branding?.agency_mode_enabled ? displayName : FALLBACK_TITLE;
    return () => {
      for (const property of CSS_PROPERTIES) root.style.removeProperty(property);
      document.title = FALLBACK_TITLE;
    };
  }, [branding?.agency_mode_enabled, branding?.primary_color, displayName]);

  const activeBranding = useMemo(() => {
    if (!branding?.agency_mode_enabled) return null;
    return {
      ...branding,
      display_name: displayName,
      logo_url: validLogoUrl(branding.logo_url || user?.organization?.logo),
      primary_color: normalizeColor(branding.primary_color),
    };
  }, [branding, displayName, user?.organization?.logo]);

  return (
    <AgencyBrandingContext.Provider value={activeBranding}>
      {children}
    </AgencyBrandingContext.Provider>
  );
}

export function useAgencyBranding(): AgencyBrandIdentity | null {
  return useContext(AgencyBrandingContext);
}
