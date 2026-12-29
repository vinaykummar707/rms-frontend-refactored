import type { Simulation } from "@/shared/types/routeConfigV2";
import { getJourneyMessageType } from "@/shared/utils/journeyMessages";

export type InternalSubTab =
  | "route"
  | "stops"
  | "journey_messages"
  | "announcements"
  | "special_messages";

const ANNOUNCEMENT_TYPES = new Set(["slogan", "slogans", "announcement", "announcements"]);
const SPECIAL_MESSAGE_TYPES = new Set([
  "special message",
  "special messages",
  "special_message",
  "special_messages",
]);

/**
 * Matches a slide against an IN BUS sub-tab, normalizing casing/underscores
 * so legacy or imported slide types remain visible in the editor.
 */
export function matchesInternalSubTab(sim: Simulation, subTab: InternalSubTab): boolean {
  const normalizedType = (sim?.type || "route").trim().toLowerCase();
  if (subTab === "route") return normalizedType === "route";
  if (subTab === "journey_messages") return getJourneyMessageType(sim) !== null;
  if (subTab === "announcements") return ANNOUNCEMENT_TYPES.has(normalizedType);
  if (subTab === "special_messages") return SPECIAL_MESSAGE_TYPES.has(normalizedType);
  return false;
}

/**
 * Counts how many IN BUS slides belong to each slide-backed sub-tab.
 */
export function getInternalSubTabCounts(
  slides: Simulation[]
): Record<Exclude<InternalSubTab, "stops">, number> {
  const counts = { route: 0, journey_messages: 0, announcements: 0, special_messages: 0 };
  if (!Array.isArray(slides)) return counts;

  for (const sim of slides) {
    if (matchesInternalSubTab(sim, "route")) counts.route++;
    else if (matchesInternalSubTab(sim, "journey_messages")) counts.journey_messages++;
    else if (matchesInternalSubTab(sim, "announcements")) counts.announcements++;
    else if (matchesInternalSubTab(sim, "special_messages")) counts.special_messages++;
  }
  return counts;
}

/**
 * Picks the initial IN BUS sub-tab when entering Tab.INTERNAL:
 * prefers "route" if present, otherwise falls back to the first non-empty
 * slogans or special messages sub-tab so saved slides are immediately visible.
 */
export function getDefaultInternalSubTab(slides: Simulation[]): InternalSubTab {
  if (!Array.isArray(slides) || slides.length === 0) return "route";
  const counts = getInternalSubTabCounts(slides);
  if (counts.route > 0) return "route";
  if (counts.announcements > 0) return "announcements";
  if (counts.special_messages > 0) return "special_messages";
  return "route";
}
