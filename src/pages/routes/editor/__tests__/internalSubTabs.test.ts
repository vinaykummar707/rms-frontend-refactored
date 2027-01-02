import { describe, it, expect } from "vitest";
import {
  getDefaultInternalSubTab,
  getInternalSubTabCounts,
  matchesInternalSubTab,
} from "../utils/internalSubTabs";
import type { Simulation } from "@/shared/types/routeConfigV2";

function makeSlide(type: unknown): Simulation {
  return {
    format: "single",
    type: type as Simulation["type"],
    height: 16,
    width: 160,
    texts: {
      text: {
        text: "Sample",
        scrollType: "Fixed",
        position: "Center",
        scrollSpeed: 4,
        fontWeight: "Bold",
        language: "en",
      },
    },
  };
}

describe("internalSubTabs helpers", () => {
  it("matches standard and variant type strings case-insensitively", () => {
    expect(matchesInternalSubTab(makeSlide("route"), "route")).toBe(true);
    expect(matchesInternalSubTab(makeSlide(undefined), "route")).toBe(true);
    expect(matchesInternalSubTab(makeSlide("slogan"), "announcements")).toBe(true);
    expect(matchesInternalSubTab(makeSlide("Announcement"), "announcements")).toBe(true);
    expect(matchesInternalSubTab(makeSlide("special message"), "special_messages")).toBe(true);
    expect(matchesInternalSubTab(makeSlide("Special_Message"), "special_messages")).toBe(true);
    expect(matchesInternalSubTab(makeSlide("Special Messages"), "special_messages")).toBe(true);
  });

  it("matches the welcome, journey end and door side slides only on their own sub-tab", () => {
    for (const type of ["welcome", "Journey End", "journey_end", "door side"]) {
      expect(matchesInternalSubTab(makeSlide(type), "journey_messages")).toBe(true);
      expect(matchesInternalSubTab(makeSlide(type), "route")).toBe(false);
      expect(matchesInternalSubTab(makeSlide(type), "announcements")).toBe(false);
    }
    expect(matchesInternalSubTab(makeSlide("slogan"), "journey_messages")).toBe(false);
  });

  it("counts slides per IN BUS sub-tab", () => {
    const slides = [
      makeSlide("route"),
      makeSlide("slogan"),
      makeSlide("slogan"),
      makeSlide("special message"),
      makeSlide("welcome"),
      makeSlide("journey end"),
      makeSlide("door side"),
    ];
    expect(getInternalSubTabCounts(slides)).toEqual({
      route: 1,
      journey_messages: 3,
      announcements: 2,
      special_messages: 1,
    });
  });

  it("selects first non-empty sub-tab when no route slides exist on IN BUS", () => {
    expect(getDefaultInternalSubTab([])).toBe("route");
    expect(getDefaultInternalSubTab([makeSlide("route"), makeSlide("slogan")])).toBe("route");
    expect(getDefaultInternalSubTab([makeSlide("slogan")])).toBe("announcements");
    expect(getDefaultInternalSubTab([makeSlide("special message")])).toBe("special_messages");
  });
});
