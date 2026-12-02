import * as React from "react";
import type { ThemeContextValue } from "@/lib/theme/theme.types";

export const ThemeProviderContext = React.createContext<
  ThemeContextValue | undefined
>(undefined);

/**
 * Access the active theme preset, available theme registry, and switcher actions.
 */
export function useTheme(): ThemeContextValue {
  const context = React.useContext(ThemeProviderContext);

  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }

  return context;
}
