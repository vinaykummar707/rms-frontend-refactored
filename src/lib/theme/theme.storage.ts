import {
  COLOR_SCHEME_QUERY,
  DARK_DEFAULT_THEME_ID,
  DEFAULT_THEME_ID,
  LEGACY_THEME_STORAGE_KEY,
  LIGHT_DEFAULT_THEME_ID,
  THEME_STORAGE_KEY,
  VALID_THEME_IDS,
} from "./theme.constants";
import type { ThemeId } from "./theme.types";

export function isValidThemeId(value: unknown): value is ThemeId {
  return (
    typeof value === "string" &&
    (VALID_THEME_IDS as readonly string[]).includes(value)
  );
}

function getSafeStorage(storage?: Storage): Storage | null {
  try {
    if (storage) return storage;
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function prefersDarkColorScheme(): boolean {
  try {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia(COLOR_SCHEME_QUERY).matches;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Maps legacy "light" / "dark" / "system" theme values into the new preset IDs.
 */
export function migrateLegacyThemeValue(legacyValue: string | null): ThemeId | null {
  if (!legacyValue) return null;
  if (legacyValue === "dark") return DARK_DEFAULT_THEME_ID;
  if (legacyValue === "light") return LIGHT_DEFAULT_THEME_ID;
  if (legacyValue === "system") {
    return prefersDarkColorScheme() ? DARK_DEFAULT_THEME_ID : LIGHT_DEFAULT_THEME_ID;
  }
  return null;
}

export function readStoredTheme(storage?: Storage): ThemeId {
  const store = getSafeStorage(storage);
  if (!store) return DEFAULT_THEME_ID;

  try {
    const saved = store.getItem(THEME_STORAGE_KEY);
    if (isValidThemeId(saved)) {
      return saved;
    }

    const legacy = store.getItem(LEGACY_THEME_STORAGE_KEY);
    const migrated = migrateLegacyThemeValue(legacy);
    if (migrated) {
      return migrated;
    }
  } catch {
    return DEFAULT_THEME_ID;
  }

  return DEFAULT_THEME_ID;
}

export function writeStoredTheme(themeId: ThemeId, storage?: Storage): boolean {
  if (!isValidThemeId(themeId)) return false;
  const store = getSafeStorage(storage);
  if (!store) return false;

  try {
    store.setItem(THEME_STORAGE_KEY, themeId);
    return true;
  } catch {
    return false;
  }
}

export function clearStoredTheme(storage?: Storage): boolean {
  const store = getSafeStorage(storage);
  if (!store) return false;

  try {
    store.removeItem(THEME_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
