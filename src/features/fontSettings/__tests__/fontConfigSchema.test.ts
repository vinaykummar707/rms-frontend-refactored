import { describe, expect, it } from "vitest";
import {
  createEmptyTextConfigStructure,
  fontConfigFormSchema,
  hasDuplicateLanguageCode,
  normalizeFontHeightList,
  parseFontConfigStructure,
} from "../schemas/fontConfig.schema";

describe("fontConfig.schema & helpers", () => {
  it("safely parses object, JSON string, partial JSON, and malformed strings", () => {
    const validObj = createEmptyTextConfigStructure();
    validObj.text.fontHeight = "8,16";
    validObj.text.fontFamily16 = "Noto Sans Devanagari";

    expect(parseFontConfigStructure(validObj).text).toEqual({
      fontHeight: "8,16",
      fontFamily8: "",
      fontFamily16: "Noto Sans Devanagari",
      fontFamily32: "",
    });

    const jsonString = JSON.stringify({
      sideText: { fontHeight: "7,10", fontFamily8: "Custom8" },
    });
    const fromString = parseFontConfigStructure(jsonString);
    expect(fromString.sideText).toEqual({
      fontHeight: "7,10",
      fontFamily8: "Custom8",
      fontFamily16: "",
      fontFamily32: "",
    });
    expect(fromString.routeNumber1).toEqual({
      fontHeight: "",
      fontFamily8: "",
      fontFamily16: "",
      fontFamily32: "",
    });

    const malformed = parseFontConfigStructure("{bad-json:");
    expect(malformed).toEqual(createEmptyTextConfigStructure());
  });

  it("validates required code/name and comma-separated positive font heights", () => {
    const base = createEmptyTextConfigStructure();
    base.text.fontHeight = " 7, 8, 16 ";

    const ok = fontConfigFormSchema.safeParse({
      code: "hi",
      name: "Hindi",
      config: base,
    });
    expect(ok.success).toBe(true);
    expect(normalizeFontHeightList(" 7, 8, 16 ")).toBe("7,8,16");

    const invalidBlank = fontConfigFormSchema.safeParse({
      code: "   ",
      name: "",
      config: base,
    });
    expect(invalidBlank.success).toBe(false);

    const invalidZeroHeight = createEmptyTextConfigStructure();
    invalidZeroHeight.sideText.fontHeight = "0,8";
    expect(
      fontConfigFormSchema.safeParse({
        code: "en",
        name: "English",
        config: invalidZeroHeight,
      }).success
    ).toBe(false);

    const invalidAlphaHeight = createEmptyTextConfigStructure();
    invalidAlphaHeight.routeNumber1.fontHeight = "8,abc";
    expect(
      fontConfigFormSchema.safeParse({
        code: "en",
        name: "English",
        config: invalidAlphaHeight,
      }).success
    ).toBe(false);
  });

  it("detects duplicate language codes case-insensitively while excluding active edit record", () => {
    const configs = [
      { id: "1", code: "en" },
      { id: "2", code: "hi" },
    ];

    expect(hasDuplicateLanguageCode(" HI ", configs)).toBe(true);
    expect(hasDuplicateLanguageCode("hi", configs, "2")).toBe(false);
    expect(hasDuplicateLanguageCode("te", configs)).toBe(false);
  });
});
