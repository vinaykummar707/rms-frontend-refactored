import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  getStopRoleLabel,
  InternalStopsTimeline,
} from "../components/InternalStopsTimeline";
import type { IRouteStopRecord } from "@/shared/types/routeConfigV2";

const makeStop = (
  stopId: string,
  stopName: string,
  audioFileUrl: string | null = `https://example.com/${stopId}.mp3`
): IRouteStopRecord => ({
  stopId,
  stopName,
  audioFileUrl,
  audioFileName: audioFileUrl ? `${stopId}.mp3` : null,
  latitude: 17.4,
  longitude: 78.5,
  languages: [
    { language: "en", translitaratedtext: stopName, bitmap: "###" },
    { language: "hi", translitaratedtext: `${stopName}_HI`, bitmap: "###" },
  ],
});

describe("getStopRoleLabel", () => {
  it("assigns Source, Via #N, and Destination roles accurately", () => {
    expect(getStopRoleLabel(0, 4)).toEqual({ label: "Source", variant: "success" });
    expect(getStopRoleLabel(1, 4)).toEqual({ label: "Via #1", variant: "secondary" });
    expect(getStopRoleLabel(2, 4)).toEqual({ label: "Via #2", variant: "secondary" });
    expect(getStopRoleLabel(3, 4)).toEqual({ label: "Destination", variant: "destructive" });
  });
});

describe("InternalStopsTimeline", () => {
  it("renders JourneyFlow-style timeline with Source/Via/Dest badges and audio play buttons", () => {
    const stops = [
      makeStop("s1", "KUSHAIGUDA"),
      makeStop("s2", "MEDIPALLI"),
      makeStop("s3", "UPPAL", null),
    ];

    const html = renderToStaticMarkup(
      createElement(InternalStopsTimeline, {
        stopsRecords: stops,
        activeStopId: "s2",
        activeLanguage: "hi",
        playbackPhase: "playing_stage",
        playingStopAnnouncementKey: "s2:hi:current",
        playingSlideAudioUrl: "https://example.com/s1.mp3",
        simStage: "current",
        onToggleStopAudio: vi.fn(),
        onPreviewStopLanguage: vi.fn(),
      })
    );

    expect(html).toContain("Stop track timeline");
    expect(html).toContain("3 stops");
    expect(html).toContain("Source");
    expect(html).toContain("Via #1");
    expect(html).toContain("Destination");
    expect(html).toContain("Stop audio for KUSHAIGUDA");
    expect(html).toContain("Play stop audio for MEDIPALLI");
    expect(html).toContain("No Stop Audio");
    expect(html).toContain("Stop Hindi announcement for MEDIPALLI");
    expect(html).toContain("Play English announcement for KUSHAIGUDA");
    expect(html).toContain("Stage");
  });

  it("renders the direct trip indicator when there are only 2 stops", () => {
    const stops = [makeStop("s1", "KUSHAIGUDA"), makeStop("s2", "UPPAL")];

    const html = renderToStaticMarkup(
      createElement(InternalStopsTimeline, {
        stopsRecords: stops,
        activeStopId: "s1",
        activeLanguage: "en",
        playbackPhase: "idle",
        playingStopAnnouncementKey: null,
        playingSlideAudioUrl: null,
        simStage: "none",
        onToggleStopAudio: vi.fn(),
        onPreviewStopLanguage: vi.fn(),
      })
    );

    expect(html).toContain("Non-stop direct trip");
    expect(html).toContain("2 stops");
  });
});
