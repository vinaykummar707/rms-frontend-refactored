import type { DoorMessagePosition, Simulation } from "@/shared/types/routeConfigV2";

/**
 * In Bus messages the PAS keeps one of per route: at the start, at the last stop, and the
 * door side with every current stop announcement.
 */
export const JOURNEY_MESSAGE_TYPES = ["welcome", "journey end", "door side"] as const;
export type JourneyMessageType = (typeof JOURNEY_MESSAGE_TYPES)[number];

export const JOURNEY_MESSAGE_LABELS: Record<JourneyMessageType, string> = {
  welcome: "Welcome",
  "journey end": "Journey End",
  "door side": "Door Side",
};

/** A route may do without the door side message, not without the other two. */
export function isJourneyMessageRequired(type: JourneyMessageType): boolean {
  return type !== "door side";
}

/** Where the door side message of a route plays. All its languages share one position. */
export function getDoorMessagePosition(slides: readonly Simulation[]): DoorMessagePosition {
  const slide = slides.find((s) => getJourneyMessageType(s) === "door side");
  return slide?.doorMessagePosition === "before" ? "before" : "after";
}

/** Sets the position on the door side slides, other slides stay as they are. */
export function withDoorMessagePosition(
  slides: readonly Simulation[],
  position: DoorMessagePosition
): Simulation[] {
  return slides.map((slide) =>
    getJourneyMessageType(slide) === "door side"
      ? { ...slide, doorMessagePosition: position }
      : slide
  );
}

/**
 * Returns the journey message type of a slide, or null for any other slide.
 */
export function getJourneyMessageType(
  slide: Pick<Simulation, "type"> | null | undefined
): JourneyMessageType | null {
  const normalizedType = String(slide?.type || "")
    .trim()
    .toLowerCase()
    .replace(/[_-]/g, " ");
  return JOURNEY_MESSAGE_TYPES.find((type) => type === normalizedType) ?? null;
}

function getMessageText(slide: Simulation): { text: string; language: string } {
  const zone = (slide.texts as { text?: { text?: string; language?: string } } | undefined)?.text;
  return {
    text: (zone?.text || "").trim(),
    language: (zone?.language || "en").trim().toLowerCase(),
  };
}

/** Languages that already have a slide for this message, in slide order. */
export function getJourneyMessageLanguages(
  slides: readonly Simulation[],
  type: JourneyMessageType
): string[] {
  return slides
    .filter((slide) => getJourneyMessageType(slide) === type)
    .map((slide) => getMessageText(slide).language);
}

/** True when the message has text in at least one language. */
export function hasJourneyMessage(
  slides: readonly Simulation[],
  type: JourneyMessageType
): boolean {
  return slides.some(
    (slide) => getJourneyMessageType(slide) === type && getMessageText(slide).text !== ""
  );
}

/**
 * Checks the journey messages of a route. There is no default text, so a missing
 * required message or an empty one is an error. Returns an empty list when valid.
 */
export function getJourneyMessageErrors(slides: readonly Simulation[]): string[] {
  const errors: string[] = [];
  for (const type of JOURNEY_MESSAGE_TYPES) {
    const label = JOURNEY_MESSAGE_LABELS[type];
    const languages = getJourneyMessageLanguages(slides, type);
    if (!isJourneyMessageRequired(type) && languages.length === 0) continue;
    if (!hasJourneyMessage(slides, type)) {
      errors.push(`has no ${label} message.`);
      continue;
    }
    const repeated = new Set(languages.filter((lang, idx) => languages.indexOf(lang) !== idx));
    repeated.forEach((lang) => {
      errors.push(`has more than one ${label} message in language "${lang}".`);
    });
    if (slides.some((s) => getJourneyMessageType(s) === type && !getMessageText(s).text)) {
      errors.push(`has a ${label} message without text.`);
    }
  }
  return errors;
}

/** Drops the journey messages: only the PAS package knows them. */
export function withoutJourneyMessages(slides: unknown): unknown {
  return Array.isArray(slides)
    ? slides.filter((slide) => getJourneyMessageType(slide) === null)
    : slides;
}
