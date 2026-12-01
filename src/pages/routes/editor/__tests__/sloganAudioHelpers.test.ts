import { describe, it, expect } from "vitest";
import {
  resolveOnDemandAudioStoragePath,
  resolveTtsLocaleFromRouteLang,
  slugifyAudioText,
} from "@/shared/utils/ttsOptions";
import { sanitizeRouteBoards } from "@/shared/utils/simulationUtils";
import { getDefaultSingleSimulation } from "@/config/constants/defaultRouteValues";

describe("slogan on-demand TTS options and storage path helpers", () => {
  it("maps short route languages cleanly to Indian Edge-TTS locales", () => {
    expect(resolveTtsLocaleFromRouteLang("en")).toBe("en-IN");
    expect(resolveTtsLocaleFromRouteLang("kn")).toBe("kn-IN");
    expect(resolveTtsLocaleFromRouteLang("hi")).toBe("hi-IN");
    expect(resolveTtsLocaleFromRouteLang("te")).toBe("te-IN");
    expect(resolveTtsLocaleFromRouteLang("kn-IN")).toBe("kn-IN");
    expect(resolveTtsLocaleFromRouteLang("unknown")).toBe("en-IN");
    expect(resolveTtsLocaleFromRouteLang(null)).toBe("en-IN");
  });

  it("slugifies slogan text cleanly for file names", () => {
    expect(slugifyAudioText("Please Wear Seat Belt!")).toBe("please-wear-seat-belt");
    expect(slugifyAudioText("  Hello   World  ")).toBe("hello-world");
  });

  it("resolves storage paths strictly for on-demand slogan audio and ignores premade assets", () => {
    expect(
      resolveOnDemandAudioStoragePath(
        "slogans/123-seatbelt.mp3",
        "https://example.supabase.co/storage/v1/object/public/audios/slogans/123-seatbelt.mp3",
        "on_demand"
      )
    ).toBe("slogans/123-seatbelt.mp3");

    // Fallback parsing from public URL for saved routes without explicit audioStoragePath
    expect(
      resolveOnDemandAudioStoragePath(
        null,
        "https://example.supabase.co/storage/v1/object/public/audios/slogans/456-safety%20msg.mp3",
        null
      )
    ).toBe("slogans/456-safety msg.mp3");

    // Never deletes premade audio files from storage
    expect(
      resolveOnDemandAudioStoragePath(
        "premade/123-shared.mp3",
        "https://example.supabase.co/storage/v1/object/public/audios/premade/123-shared.mp3",
        "premade"
      )
    ).toBeNull();
    expect(
      resolveOnDemandAudioStoragePath(
        null,
        "https://example.supabase.co/storage/v1/object/public/audios/premade/123-shared.mp3",
        null
      )
    ).toBeNull();
  });

  it("preserves slogan audio metadata through sanitizeRouteBoards", () => {
    const sloganSlide = getDefaultSingleSimulation("Please hold the handrail", "slogan");
    sloganSlide.audioFileUrl =
      "https://example.supabase.co/storage/v1/object/public/audios/slogans/789-handrail.mp3";
    sloganSlide.audioFileName = "please-hold-the-handrail.mp3";
    sloganSlide.audioStoragePath = "slogans/789-handrail.mp3";
    sloganSlide.audioSource = "on_demand";

    const sanitized = sanitizeRouteBoards({
      is_split_route: false,
      front: [],
      side: [],
      rear: [],
      internal: [sloganSlide],
    });

    expect(sanitized.internal[0].audioFileUrl).toBe(sloganSlide.audioFileUrl);
    expect(sanitized.internal[0].audioFileName).toBe(sloganSlide.audioFileName);
    expect(sanitized.internal[0].audioStoragePath).toBe("slogans/789-handrail.mp3");
    expect(sanitized.internal[0].audioSource).toBe("on_demand");
  });
});
