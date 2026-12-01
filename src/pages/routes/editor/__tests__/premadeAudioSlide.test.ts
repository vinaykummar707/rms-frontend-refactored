import { describe, it, expect, vi } from "vitest";
import {
  createInternalSlideFromPremadeAudio,
  getPremadeSlideText,
  resolveRouteLanguageFromPremade,
} from "../utils/premadeAudioSlide";
import { normalizeLang } from "@/shared/utils/normalizeLang";
import { sanitizeRouteBoards } from "@/shared/utils/simulationUtils";
import type { IPremadeAudio } from "@/shared/types/premadeAudio";
import type { SingleSimulationTexts } from "@/shared/types/routeConfigV2";

const SAMPLE_AUDIO: IPremadeAudio = {
  id: "pa-1",
  reference_text: "Seat Belt Safety",
  announcement_text: "Please fasten your seat belt for a safe journey",
  file_name: "seat-belt-safety.mp3",
  file_size: 24576,
  file_format: "audio/mpeg",
  url: "https://cdn.example.com/audios/premade/seat-belt-safety.mp3",
  storage_path: "premade/123-seat-belt-safety.mp3",
  language: "en-IN",
  voice: "en-IN-NeerjaNeural",
  speed: "-4%",
  created_at: "2026-11-30T10:00:00Z",
};

describe("premadeAudioSlide helpers", () => {
  it("normalizes Edge-TTS regional locales cleanly in normalizeLang & resolveRouteLanguageFromPremade", () => {
    expect(normalizeLang("kn-IN")).toBe("kn");
    expect(normalizeLang("en-IN")).toBe("en");
    expect(normalizeLang("hi-IN")).toBe("hi");

    expect(resolveRouteLanguageFromPremade("kn-IN")).toBe("kn");
    expect(resolveRouteLanguageFromPremade("en-IN")).toBe("en");
    expect(resolveRouteLanguageFromPremade("te-IN")).toBe("te");
    expect(resolveRouteLanguageFromPremade(undefined)).toBe("en");
    expect(resolveRouteLanguageFromPremade("unknown-ZZ")).toBe("en");
  });

  it("prioritizes announcement_text over reference_text with clean fallback", () => {
    expect(getPremadeSlideText(SAMPLE_AUDIO)).toBe(
      "Please fasten your seat belt for a safe journey"
    );
    expect(
      getPremadeSlideText({
        reference_text: "Legacy Title Only",
        announcement_text: "   ",
      })
    ).toBe("Legacy Title Only");
  });

  it("creates an internal slide, calls bitmap API with normalized language & height, and attaches audio", async () => {
    const fetchBitmap = vi.fn().mockResolvedValue("111000\n000111");
    const getDefaultFontHeightForLanguage = vi.fn().mockReturnValue(16);
    const getFontFileByLanguage = vi.fn().mockReturnValue("Noto Sans Kannada");

    const { slide, bitmapFailed } = await createInternalSlideFromPremadeAudio(
      {
        ...SAMPLE_AUDIO,
        language: "kn-IN",
        announcement_text: "ದಯವಿಟ್ಟು ಸೀಟ್ ಬೆಲ್ಟ್ ಧರಿಸಿ",
      },
      {
        height: 16,
        width: 192,
        getDefaultFontHeightForLanguage,
        getFontFileByLanguage,
        fetchBitmap,
      }
    );

    expect(bitmapFailed).toBe(false);
    expect(getDefaultFontHeightForLanguage).toHaveBeenCalledWith("kn", "text");
    expect(getFontFileByLanguage).toHaveBeenCalledWith("kn", "text", 16);
    expect(fetchBitmap).toHaveBeenCalledWith(
      expect.objectContaining({
        text: "ದಯವಿಟ್ಟು ಸೀಟ್ ಬೆಲ್ಟ್ ಧರಿಸಿ",
        height: 16,
        family: "Noto Sans Kannada",
        weight: "Bold",
      })
    );

    expect(slide.format).toBe("single");
    expect(slide.type).toBe("special message");
    expect(slide.height).toBe(16);
    expect(slide.width).toBe(192);
    expect(slide.audioFileUrl).toBe(SAMPLE_AUDIO.url);
    expect(slide.audioFileName).toBe("seat-belt-safety.mp3");
    const slideTexts = slide.texts as SingleSimulationTexts;
    expect(slideTexts.text.language).toBe("kn");
    expect(slideTexts.text.bitmap).toBe("111000\n000111");
    expect(slideTexts.text.fontWidth).toBe(6);

    const sanitized = sanitizeRouteBoards({
      is_split_route: false,
      front: [],
      side: [],
      rear: [],
      internal: [slide],
    });
    expect(sanitized.internal[0].audioFileUrl).toBe(SAMPLE_AUDIO.url);
    expect(sanitized.internal[0].audioFileName).toBe("seat-belt-safety.mp3");
    expect((sanitized.internal[0].texts as SingleSimulationTexts).text.bitmap).toBe(
      "111000\n000111"
    );
  });

  it("handles bitmap API failures gracefully without dropping slide or audio fields", async () => {
    const fetchBitmap = vi.fn().mockRejectedValue(new Error("Network error"));
    const { slide, bitmapFailed } = await createInternalSlideFromPremadeAudio(
      SAMPLE_AUDIO,
      {
        height: 16,
        width: 160,
        getDefaultFontHeightForLanguage: () => 14,
        getFontFileByLanguage: () => "Arial",
        fetchBitmap,
      }
    );

    const slideTexts = slide.texts as SingleSimulationTexts;
    expect(bitmapFailed).toBe(true);
    expect(slide.audioFileUrl).toBe(SAMPLE_AUDIO.url);
    expect(slideTexts.text.bitmap).toBe("");
    expect(slideTexts.text.text).toBe(SAMPLE_AUDIO.announcement_text);
  });
});
