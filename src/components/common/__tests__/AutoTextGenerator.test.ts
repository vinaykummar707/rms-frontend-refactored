import { describe, it, expect } from "vitest";
import {
  buildSuggestionsForLanguage,
  generateCombinations,
  generateZoneCombinations,
} from "../AutoTextGenerator";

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

  it("returns only Current Text when currentTextOnly is true (hides route combinations)", () => {
    const combos = generateCombinations(
      {
        route_number: "335-E",
        source: "A",
        destination: "B",
        via: "C",
      },
      false,
      undefined,
      "Welcome aboard",
      true
    );
    expect(combos).toEqual([{ value: "Welcome aboard", category: "Current Text" }]);

    expect(
      generateCombinations({ route_number: "335-E" }, false, undefined, "   ", true)
    ).toEqual([]);
  });
});

describe("generateZoneCombinations", () => {
  const route = {
    route_number: "335-E",
    source: "Majestic",
    destination: "Kadugodi",
    via: "Marathahalli",
    separation: "TO",
  };
  const splitRoute = {
    ...route,
    is_split_route: true,
    route_number_1: "335-E",
    route_number_2: "335-F",
  };

  it.each([
    ["single", "text", [
      "335-E - Majestic TO Kadugodi - VIA Marathahalli",
      "335-E - Kadugodi",
    ]],
    ["two", "sideText", ["335-E"]],
    ["two", "text", ["Majestic TO Kadugodi - VIA Marathahalli", "Kadugodi"]],
    ["three", "routeNumber", ["335-E"]],
    ["three", "upperHalfText", ["Majestic TO Kadugodi", "Kadugodi"]],
    ["three", "lowerHalfText", ["VIA Marathahalli"]],
  ] as const)("offers only relevant suggestions for %s / %s", (format, zone, expected) => {
    expect(generateZoneCombinations(route, format, zone, "").map(({ value }) => value)).toEqual(expected);
  });

  it("combines split numbers only for the single-line layout", () => {
    expect(generateZoneCombinations(splitRoute, "single", "text", "").map(({ value }) => value)).toEqual([
      "335-E/335-F - Majestic TO Kadugodi - VIA Marathahalli",
      "335-E/335-F - Kadugodi",
    ]);
    expect(generateZoneCombinations(splitRoute, "two", "routeNumber1", "").map(({ value }) => value))
      .toEqual(["335-E"]);
    expect(generateZoneCombinations(splitRoute, "three", "routeNumber2", "").map(({ value }) => value))
      .toEqual(["335-F"]);
  });

  it.each([
    ["single", "text"],
    ["two", "text"],
    ["three", "upperHalfText"],
    ["three", "lowerHalfText"],
  ] as const)("adds individual translation choices for %s / %s", (format, zone) => {
    const detailedRoute = { ...splitRoute, via: "VIA Sector-1 - Silk Board; Domlur" };
    const choices = generateZoneCombinations(detailedRoute, format, zone, "", "route", true);
    expect(choices.slice(0, 7)).toEqual([
      { value: "335-E", category: "Route Number" },
      { value: "335-F", category: "Route Number" },
      { value: "Majestic", category: "Source" },
      { value: "Kadugodi", category: "Destination" },
      { value: "Sector-1", category: "Via Waypoints" },
      { value: "Silk Board", category: "Via Waypoints" },
      { value: "Domlur", category: "Via Waypoints" },
    ]);
    expect(choices.filter(({ value }) => value === "Kadugodi")).toHaveLength(1);
  });

  it("offers the non-split number in a text zone and keeps number zones focused", () => {
    expect(generateZoneCombinations(route, "three", "lowerHalfText", "", "route", true))
      .toContainEqual({ value: "335-E", category: "Route Number" });
    expect(generateZoneCombinations(splitRoute, "two", "routeNumber1", "", "route", true))
      .toEqual([{ value: "335-E", category: "Route Number" }]);
  });

  it("includes distinct current text and omits duplicates and initial presets", () => {
    expect(generateZoneCombinations(route, "two", "text", "Limited stops").at(-1))
      .toEqual({ value: "Limited stops", category: "Current Text" });
    expect(generateZoneCombinations(route, "two", "text", "Kadugodi"))
      .not.toContainEqual({ value: "Kadugodi", category: "Current Text" });
    expect(generateZoneCombinations(route, "three", "lowerHalfText", "Marathahalli"))
      .toEqual([{ value: "VIA Marathahalli", category: "Via" }]);
  });

  it("uses the active route direction and skips the via choice when there are no via stops", () => {
    const returnRoute = { ...route, source: route.destination, destination: route.source, via: "" };
    expect(generateZoneCombinations(returnRoute, "two", "text", "").map(({ value }) => value))
      .toEqual(["Kadugodi TO Majestic", "Majestic"]);
    expect(generateZoneCombinations(returnRoute, "three", "lowerHalfText", "")).toEqual([]);
  });

  it.each(["slogan", "special message", "stop"] as const)("offers only Current Text for %s simulations", (type) => {
    expect(generateZoneCombinations(route, "single", "text", "  Welcome aboard  ", type))
      .toEqual([{ value: "Welcome aboard", category: "Current Text" }]);
    expect(generateZoneCombinations(route, "single", "text", "   ", type)).toEqual([]);
  });
});

describe("buildSuggestionsForLanguage", () => {
  it.each([
    [{ route_number: "0335-E" }, "0335-E", "೦೩೩೫-ಇ"],
    [{ is_split_route: true, route_number_1: "0335-E", route_number_2: "12" }, "0335-E/12", "೦೩೩೫-ಇ/೧೨"],
  ] as const)("adds one fully transliterated single-text format for %j", async (numbers, original, localized) => {
    const route = { ...numbers, source: "Majestic", destination: "Kadugodi", via: "Domlur" };
    const combos = generateZoneCombinations(route, "single", "text", "", "route", true);
    const result = await buildSuggestionsForLanguage(combos, route, "kn", async (word) => [
      word.replace("0335-E", "0335-ಇ")
        .replace("Majestic", "ಮೆಜೆಸ್ಟಿಕ್")
        .replace("Kadugodi", "ಕಾಡುಗೋಡಿ")
        .replace("VIA Domlur", "ಡೊಮ್ಲೂರು ಮೂಲಕ"),
    ]);

    const text = " - ಮೆಜೆಸ್ಟಿಕ್ - ಕಾಡುಗೋಡಿ - ಡೊಮ್ಲೂರು ಮೂಲಕ";
    expect(result.filter(({ category }) => category === "Combined Format").map(({ value }) => value))
      .toEqual([original + text, localized + text]);
  });

  it("adds no duplicate combined choice when the route number stays the same", async () => {
    const route = { route_number: "EXP", source: "Majestic", destination: "Kadugodi" };
    const combos = generateZoneCombinations(route, "single", "text", "", "route", true);
    const result = await buildSuggestionsForLanguage(combos, route, "kn", async (word) => [word]);
    expect(result.filter(({ category }) => category === "Combined Format")).toHaveLength(1);
  });

  it("transliterates each stop independently even when its name contains the route number", async () => {
    const route = { route_number: "1", source: "Majestic", destination: "Kadugodi", via: "Sector-1 - Silk Board" };
    const combos = generateZoneCombinations(route, "two", "text", "", "route", true);
    const translated = await buildSuggestionsForLanguage(combos, route, "kn2", async (word, lang) => [`${lang}:${word}`]);

    expect(translated).toEqual(expect.arrayContaining([
      { value: "1", category: "Route Number" },
      { value: "kn:1", category: "Route Number" },
      { value: "kn:Majestic", category: "Source" },
      { value: "kn:Kadugodi", category: "Destination" },
      { value: "kn:Sector-1", category: "Via Waypoints" },
      { value: "kn:Silk Board", category: "Via Waypoints" },
    ]));
  });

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
