import {
  DEFAULT_THEME_ID,
  THEME_ATTRIBUTE,
} from "./theme.constants";
import { THEME_MAP } from "./theme.registry";
import type {
  ThemeCategory,
  ThemeDefinition,
  ThemeId,
  ThemeMode,
} from "./theme.types";

export function getThemeDefinition(themeId: ThemeId): ThemeDefinition {
  return THEME_MAP[themeId] ?? THEME_MAP[DEFAULT_THEME_ID];
}

export interface ThemeFilterCriteria {
  query?: string;
  mode?: "all" | ThemeMode;
  category?: "all" | ThemeCategory;
}

/**
 * Pure helper to search and filter theme presets by keyword, appearance mode, and category.
 */
export function filterThemes(
  themes: readonly ThemeDefinition[],
  criteria: ThemeFilterCriteria
): ThemeDefinition[] {
  const normalizedQuery = criteria.query?.trim().toLowerCase() || "";
  const mode = criteria.mode || "all";
  const category = criteria.category || "all";

  return themes.filter((theme) => {
    if (mode !== "all" && theme.mode !== mode) {
      return false;
    }
    if (category !== "all" && theme.category !== category) {
      return false;
    }
    if (!normalizedQuery) {
      return true;
    }

    const searchable = [
      theme.name,
      theme.id,
      theme.description,
      theme.category,
      theme.collection,
      ...theme.characteristics,
      ...theme.tags,
    ]
      .join(" ")
      .toLowerCase();

    return searchable.includes(normalizedQuery);
  });
}

function disableTransitionsTemporarily(): () => void {
  if (typeof document === "undefined" || !document.head) {
    return () => {};
  }

  const style = document.createElement("style");
  style.appendChild(
    document.createTextNode(
      "*,*::before,*::after{-webkit-transition:none!important;transition:none!important}"
    )
  );
  document.head.appendChild(style);

  return () => {
    try {
      if (document.body && typeof window !== "undefined") {
        window.getComputedStyle(document.body);
      }
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            style.remove();
          });
        });
      } else {
        style.remove();
      }
    } catch {
      style.remove();
    }
  };
}

export function applyThemeToDocument(
  themeId: ThemeId,
  options?: {
    disableTransitionOnChange?: boolean;
    root?: HTMLElement | null;
  }
): ThemeDefinition {
  const definition = getThemeDefinition(themeId);
  const root =
    options?.root ??
    (typeof document !== "undefined" ? document.documentElement : null);

  if (!root) return definition;

  const restoreTransitions = options?.disableTransitionOnChange
    ? disableTransitionsTemporarily()
    : null;

  root.setAttribute(THEME_ATTRIBUTE, definition.id);
  root.classList.remove("light", "dark");
  root.classList.add(definition.mode);
  root.style.colorScheme = definition.mode;

  if (restoreTransitions) {
    restoreTransitions();
  }

  return definition;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === "undefined" || !(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  return Boolean(
    target.closest("input, textarea, select, [contenteditable='true']")
  );
}
