import * as React from "react";
import { ThemeProviderContext } from "@/hooks/use-theme";
import {
  DARK_DEFAULT_THEME_ID,
  DEFAULT_THEME_ID,
  LEGACY_THEME_STORAGE_KEY,
  LIGHT_DEFAULT_THEME_ID,
  THEME_STORAGE_KEY,
} from "@/lib/theme/theme.constants";
import { THEME_REGISTRY } from "@/lib/theme/theme.registry";
import {
  clearStoredTheme,
  isValidThemeId,
  migrateLegacyThemeValue,
  readStoredTheme,
  writeStoredTheme,
} from "@/lib/theme/theme.storage";
import type { ThemeContextValue, ThemeId } from "@/lib/theme/theme.types";
import {
  applyThemeToDocument,
  getThemeDefinition,
  isEditableTarget,
} from "@/lib/theme/theme.utils";

export interface ThemeProviderProps {
  children: React.ReactNode;
  defaultTheme?: ThemeId;
  disableTransitionOnChange?: boolean;
}

export function ThemeProvider({
  children,
  defaultTheme = DEFAULT_THEME_ID,
  disableTransitionOnChange = true,
}: ThemeProviderProps) {
  const [theme, setThemeState] = React.useState<ThemeId>(() => {
    const stored = readStoredTheme();
    return isValidThemeId(stored) ? stored : defaultTheme;
  });

  // Track last active light preset so keyboard toggle returns to user's chosen light theme
  const lastLightThemeRef = React.useRef<ThemeId>(
    getThemeDefinition(theme).mode === "light" ? theme : LIGHT_DEFAULT_THEME_ID
  );

  const setTheme = React.useCallback((nextTheme: ThemeId) => {
    if (!isValidThemeId(nextTheme)) return;
    if (getThemeDefinition(nextTheme).mode === "light") {
      lastLightThemeRef.current = nextTheme;
    }
    writeStoredTheme(nextTheme);
    setThemeState(nextTheme);
  }, []);

  const resetTheme = React.useCallback(() => {
    clearStoredTheme();
    try {
      window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
    if (getThemeDefinition(defaultTheme).mode === "light") {
      lastLightThemeRef.current = defaultTheme;
    }
    setThemeState(defaultTheme);
  }, [defaultTheme]);

  React.useEffect(() => {
    const def = applyThemeToDocument(theme, { disableTransitionOnChange });
    if (def.mode === "light") {
      lastLightThemeRef.current = def.id;
    }
  }, [theme, disableTransitionOnChange]);

  // Preserve convenient "d" keyboard shortcut to flip dark/light mode outside editable controls
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }
      if (event.key.toLowerCase() !== "d") {
        return;
      }

      setThemeState((currentTheme) => {
        const currentDef = getThemeDefinition(currentTheme);
        const nextTheme =
          currentDef.mode === "dark"
            ? lastLightThemeRef.current
            : DARK_DEFAULT_THEME_ID;
        writeStoredTheme(nextTheme);
        return nextTheme;
      });
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Cross-tab localStorage synchronization
  React.useEffect(() => {
    const handleStorageChange = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) {
        return;
      }

      if (event.key === THEME_STORAGE_KEY) {
        if (isValidThemeId(event.newValue)) {
          setThemeState(event.newValue);
        } else {
          setThemeState(defaultTheme);
        }
        return;
      }

      if (event.key === LEGACY_THEME_STORAGE_KEY) {
        const migrated = migrateLegacyThemeValue(event.newValue);
        if (migrated) {
          setThemeState(migrated);
        }
      }
    };

    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, [defaultTheme]);

  const activeTheme = React.useMemo(() => getThemeDefinition(theme), [theme]);

  const value = React.useMemo<ThemeContextValue>(
    () => ({
      theme,
      setTheme,
      themes: THEME_REGISTRY,
      activeTheme,
      resetTheme,
    }),
    [theme, setTheme, activeTheme, resetTheme]
  );

  return (
    <ThemeProviderContext.Provider value={value}>
      {children}
    </ThemeProviderContext.Provider>
  );
}
