const MAP_COLOR_TOKENS = [
  "--chart-1",
  "--chart-2",
  "--chart-3",
  "--chart-4",
  "--chart-5",
  "--primary",
  "--info",
  "--success",
  "--warning",
] as const;

/**
 * Resolves a CSS variable color from :root to an rgb/rgba string that MapLibre GL canvas
 * styles accept cleanly (handles hsl/oklch/rgb/var indirection via a temporary probe element).
 */
export function resolveCssColorForMap(tokenName: string): string {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return "";
  }
  const probe = document.createElement("span");
  probe.style.color = `var(${tokenName})`;
  probe.style.display = "none";
  document.body.appendChild(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  return computed;
}

export function getMapSeriesPalette(): string[] {
  const resolved = MAP_COLOR_TOKENS.map(resolveCssColorForMap).filter(Boolean);
  return resolved.length > 0 ? resolved : ["currentColor"];
}

export function getMapSemanticColors() {
  return {
    primary: resolveCssColorForMap("--primary") || "currentColor",
    info: resolveCssColorForMap("--info") || "currentColor",
    success: resolveCssColorForMap("--success") || "currentColor",
    warning: resolveCssColorForMap("--warning") || "currentColor",
    destructive: resolveCssColorForMap("--destructive") || "currentColor",
    mutedForeground: resolveCssColorForMap("--muted-foreground") || "currentColor",
    background: resolveCssColorForMap("--background") || "currentColor",
  };
}
