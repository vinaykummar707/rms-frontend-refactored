import { describe, it, expect } from "vitest";
import { buildSuggestionsForLanguage, generateCombinations } from "../AutoTextGenerator";

describe("generateCombinations", () => {
  it("includes combined formats with VIA at the end when via is provided", () => {
    const combos = generateCombinations({
      route_number: "335-E",
      source: "KEMPEGOWDA BS",
      destination: "KADUGODI BS",
      via: "MARATHAHALLI",
      separation: "-",
    });

    const combined = combos
      .filter((c) => c.category === "Combined Format")
      .map((c) => c.value);

    expect(combined).toEqual([
      "335-E - KEMPEGOWDA BS - KADUGODI BS",
      "335-E KEMPEGOWDA BS - KADUGODI BS",
      "335-E - KEMPEGOWDA BS - KADUGODI BS VIA MARATHAHALLI",
      "335-E KEMPEGOWDA BS - KADUGODI BS VIA MARATHAHALLI",
    ]);
  });

  it("does not duplicate VIA prefix when via already starts with VIA", () => {
    const combos = generateCombinations({
      route_number: "101",
      source: "A",
      destination: "B",
      via: "VIA C",
      separation: "-",
    });

    const combined = combos
      .filter((c) => c.category === "Combined Format")
      .map((c) => c.value);

    expect(combined).toContain("101 - A - B VIA C");
    expect(combined).toContain("101 A - B VIA C");
  });

  it("includes routeNumber for non-split routes and routeNumber1/routeNumber2 for split routes", () => {
    const singleRouteCombos = generateCombinations({
      route_number: "335-E",
      source: "A",
      destination: "B",
    });
    expect(
      singleRouteCombos.filter((c) => c.category === "Route Number").map((c) => c.value)
    ).toEqual(["335-E"]);

    const splitRouteCombos = generateCombinations({
      is_split_route: true,
      route_number_1: "101-A",
      route_number_2: "102-B",
      source: "A",
      destination: "B",
    });
    expect(
      splitRouteCombos.filter((c) => c.category === "Route Number").map((c) => c.value)
    ).toEqual(["101-A/102-B", "101-A", "102-B"]);
  });
});

describe("buildSuggestionsForLanguage", () => {
  it("includes both English and chosen language variants for route numbers", async () => {
    const route = {
      is_split_route: true,
      route_number_1: "101-A",
      route_number_2: "102-B",
      source: "A",
      destination: "B",
    };
    const englishCombos = generateCombinations(route);

    const fakeTransliterate = async (word: string) => {
      const map: Record<string, string> = {
        "101-A/102-B": "೧೦೧-ಎ/೧೦೨-ಬಿ",
        "101-A": "೧೦೧-ಎ",
        "102-B": "೧೦೨-ಬಿ",
      };
      return [map[word] || word];
    };

    const result = await buildSuggestionsForLanguage(englishCombos, route, "kn", fakeTransliterate);
    const routeNums = result.filter((c) => c.category === "Route Number").map((c) => c.value);

    expect(routeNums).toEqual([
      "101-A/102-B",
      "೧೦೧-ಎ/೧೦೨-ಬಿ",
      "101-A",
      "೧೦೧-ಎ",
      "102-B",
      "೧೦೨-ಬಿ",
    ]);
  });

  it("deduplicates route numbers when transliteration matches English", async () => {
    const route = { route_number: "335", source: "A", destination: "B" };
    const englishCombos = generateCombinations(route);

    const result = await buildSuggestionsForLanguage(englishCombos, route, "kn", async (w) => [w]);
    const routeNums = result.filter((c) => c.category === "Route Number").map((c) => c.value);

    expect(routeNums).toEqual(["335"]);
  });
});
