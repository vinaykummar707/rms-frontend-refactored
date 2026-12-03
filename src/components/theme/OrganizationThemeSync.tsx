import { useEffect, useRef } from "react";
import { useAuthStore } from "@/core/auth/authStore";
import { useTheme } from "@/hooks/use-theme";
import { isValidThemeId } from "@/lib/theme/theme.storage";
import type { ThemeId } from "@/lib/theme/theme.types";

/**
 * Resolves a valid ThemeId from an organization's assigned default_theme.
 */
export function resolveOrganizationTheme(
  orgDefaultTheme?: string | null
): ThemeId | null {
  return isValidThemeId(orgDefaultTheme) ? orgDefaultTheme : null;
}

/**
 * Automatically applies the authenticated user's organization-assigned theme
 * on login, session restore, or organization theme update.
 */
export function OrganizationThemeSync() {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const user = useAuthStore((state) => state.user);
  const { setTheme } = useTheme();
  const lastAppliedKeyRef = useRef<string | null>(null);

  const userId = user?.id || null;
  const orgId = user?.organization?.id || user?.organization_id || null;
  const orgTheme = resolveOrganizationTheme(user?.organization?.default_theme);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      lastAppliedKeyRef.current = null;
      return;
    }

    if (!orgId || !orgTheme) {
      return;
    }

    const syncKey = `${userId}:${orgId}:${orgTheme}`;
    if (lastAppliedKeyRef.current !== syncKey) {
      lastAppliedKeyRef.current = syncKey;
      setTheme(orgTheme);
    }
  }, [isAuthenticated, userId, orgId, orgTheme, setTheme]);

  return null;
}

export default OrganizationThemeSync;
