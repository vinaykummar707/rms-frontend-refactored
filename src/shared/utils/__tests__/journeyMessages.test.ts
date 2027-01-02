import { describe, it, expect } from "vitest";
import { getDoorMessagePosition, withDoorMessagePosition } from "../journeyMessages";
import { sanitizeRouteBoards } from "../simulationUtils";
import type { Simulation } from "@/shared/types/routeConfigV2";

function makeSlide(type: Simulation["type"], language = "en"): Simulation {
  return {
    format: "single",
    type,
    height: 16,
    width: 160,
    texts: { text: { text: "Sample", language } } as Simulation["texts"],
  };
}

describe("door side message position", () => {
  it("plays after the current stop until the user picks before", () => {
    expect(getDoorMessagePosition([])).toBe("after");
    expect(getDoorMessagePosition([makeSlide("door side")])).toBe("after");
  });

  it("sets every language of the door side message and keeps it on save", () => {
    const slides = [makeSlide("welcome"), makeSlide("door side"), makeSlide("door side", "hi")];
    const moved = withDoorMessagePosition(slides, "before");

    expect(moved.map((s) => s.doorMessagePosition)).toEqual([undefined, "before", "before"]);
    const saved = sanitizeRouteBoards({ internal: moved }).internal;
    expect(getDoorMessagePosition(saved)).toBe("before");
  });
});
