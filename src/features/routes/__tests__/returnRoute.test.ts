import { beforeEach, describe, expect, it, vi } from "vitest";
import axios from "axios";
import { createReturnRoute } from "../services/routeService";
import { reverseSlidesForReturnRoute } from "@/shared/utils/simulationUtils";
import { supabase } from "@/integrations/supabase/client";
import type { IRouteStopRecord, Simulation } from "@/shared/types/routeConfigV2";

vi.mock("axios");
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: vi.fn(),
  },
}));
vi.mock("@/features/wifiTransfer/services/wifiExportStorage", () => ({
  savePendingExport: vi.fn().mockResolvedValue(undefined),
}));

const makeZone = (text: string, overrides: Record<string, any> = {}) => ({
  text,
  bitmap: `OLD_BMP_${text}`,
  fontWidth: 42,
  scrollType: "Right To Left" as const,
  position: "Center" as const,
  scrollSpeed: 4,
  fontWeight: "Bold" as const,
  fontHeight: 14,
  language: "en",
  ...overrides,
});

describe("reverseSlidesForReturnRoute", () => {
  const prevFields = {
    routeNumber: "66778",
    source: "KUSHAIGUDA",
    destination: "UPPAL",
    via: "DELHI AIRPORT - MEDIPALLI - CHARLAPALLI",
    separation: "-",
  };
  const nextFields = {
    routeNumber: "66778R",
    source: "UPPAL",
    destination: "KUSHAIGUDA",
    via: "CHARLAPALLI - MEDIPALLI - DELHI AIRPORT",
    separation: "-",
  };

  const stops: IRouteStopRecord[] = [
    {
      stopId: "s1",
      stopName: "KUSHAIGUDA",
      audioFileUrl: null,
      audioFileName: null,
      latitude: 17.4,
      longitude: 78.5,
      languages: [
        { language: "en", translitaratedtext: "KUSHAIGUDA", bitmap: "" },
        { language: "te", translitaratedtext: "కుషాయిగూడ", bitmap: "" },
      ],
    },
    {
      stopId: "s2",
      stopName: "DELHI AIRPORT",
      audioFileUrl: null,
      audioFileName: null,
      latitude: 17.4,
      longitude: 78.5,
      languages: [
        { language: "en", translitaratedtext: "DELHI AIRPORT", bitmap: "" },
        { language: "te", translitaratedtext: "ఢిల్లీ ఎయిర్‌పోర్ట్", bitmap: "" },
      ],
    },
    {
      stopId: "s3",
      stopName: "MEDIPALLI",
      audioFileUrl: null,
      audioFileName: null,
      latitude: 17.4,
      longitude: 78.5,
      languages: [
        { language: "en", translitaratedtext: "MEDIPALLI", bitmap: "" },
        { language: "te", translitaratedtext: "మేడిపల్లి", bitmap: "" },
      ],
    },
    {
      stopId: "s4",
      stopName: "CHARLAPALLI",
      audioFileUrl: null,
      audioFileName: null,
      latitude: 17.4,
      longitude: 78.5,
      languages: [
        { language: "en", translitaratedtext: "CHARLAPALLI", bitmap: "" },
        { language: "te", translitaratedtext: "చర్లపల్లి", bitmap: "" },
      ],
    },
    {
      stopId: "s5",
      stopName: "UPPAL",
      audioFileUrl: null,
      audioFileName: null,
      latitude: 17.4,
      longitude: 78.5,
      languages: [
        { language: "en", translitaratedtext: "UPPAL", bitmap: "" },
        { language: "te", translitaratedtext: "ఉప్పల్", bitmap: "" },
      ],
    },
  ];

  it("reverses two, single, three, and localized route slides and clears bitmaps while preserving slogans/special messages", () => {
    const slides: Simulation[] = [
      {
        format: "two",
        height: 16,
        width: 192,
        type: "route",
        texts: {
          text: makeZone(
            "KUSHAIGUDA - UPPAL - DELHI AIRPORT - MEDIPALLI - CHARLAPALLI"
          ),
          sideText: makeZone("66778", { scrollType: "Fixed" }),
        },
      },
      {
        format: "single",
        height: 16,
        width: 192,
        type: "route",
        texts: {
          text: makeZone(
            "66778 - KUSHAIGUDA - UPPAL - DELHI AIRPORT - MEDIPALLI - CHARLAPALLI"
          ),
        },
      },
      {
        format: "three",
        height: 16,
        width: 192,
        type: "route",
        texts: {
          sideText: makeZone("66778", { scrollType: "Fixed" }),
          upperHalfText: makeZone("KUSHAIGUDA - UPPAL", { fontHeight: 8 }),
          lowerHalfText: makeZone("VIA DELHI AIRPORT - MEDIPALLI - CHARLAPALLI", {
            fontHeight: 8,
          }),
        },
      },
      {
        format: "two",
        height: 16,
        width: 192,
        type: "route",
        texts: {
          text: makeZone(
            "కుషాయిగూడ - ఉప్పల్ - ఢిల్లీ ఎయిర్‌పోర్ట్ - మేడిపల్లి - చర్లపల్లి",
            { language: "te" }
          ),
          sideText: makeZone("66778", { language: "te", scrollType: "Fixed" }),
        },
      },
      {
        format: "single",
        height: 16,
        width: 160,
        type: "slogan",
        texts: {
          text: makeZone("WELCOME TO KUSHAIGUDA - UPPAL BUS", {
            bitmap: "SLOGAN_BMP",
            fontWidth: 88,
          }),
        },
      },
      {
        format: "single",
        height: 16,
        width: 160,
        type: "special message",
        texts: {
          text: makeZone("FOR LOST BELONGINGS CALL 9898900909", {
            bitmap: "SPECIAL_BMP",
            fontWidth: 77,
          }),
        },
      },
    ];

    const { slides: reversed, changed } = reverseSlidesForReturnRoute(
      slides,
      prevFields,
      nextFields,
      stops
    );

    expect(changed).toBe(true);

    // 1. Two-line (prepends VIA before reversed via points)
    expect((reversed[0].texts as any).text.text).toBe(
      "UPPAL - KUSHAIGUDA - VIA CHARLAPALLI - MEDIPALLI - DELHI AIRPORT"
    );
    expect((reversed[0].texts as any).text.bitmap).toBe("");
    expect((reversed[0].texts as any).text.fontWidth).toBe(0);
    expect((reversed[0].texts as any).sideText.text).toBe("66778R");
    expect((reversed[0].texts as any).sideText.bitmap).toBe("");

    // 2. Single-line (prepends VIA before reversed via points)
    expect((reversed[1].texts as any).text.text).toBe(
      "66778R - UPPAL - KUSHAIGUDA - VIA CHARLAPALLI - MEDIPALLI - DELHI AIRPORT"
    );
    expect((reversed[1].texts as any).text.bitmap).toBe("");

    // 3. Three-line (keeps single VIA prefix)
    expect((reversed[2].texts as any).sideText.text).toBe("66778R");
    expect((reversed[2].texts as any).upperHalfText.text).toBe("UPPAL - KUSHAIGUDA");
    expect((reversed[2].texts as any).lowerHalfText.text).toBe(
      "VIA CHARLAPALLI - MEDIPALLI - DELHI AIRPORT"
    );
    expect((reversed[2].texts as any).upperHalfText.bitmap).toBe("");
    expect((reversed[2].texts as any).lowerHalfText.bitmap).toBe("");

    // 4. Localized Telugu route slide (prepends VIA before reversed localized via points)
    expect((reversed[3].texts as any).text.text).toBe(
      "ఉప్పల్ - కుషాయిగూడ - VIA చర్లపల్లి - మేడిపల్లి - ఢిల్లీ ఎయిర్‌పోర్ట్"
    );
    expect((reversed[3].texts as any).sideText.text).toBe("66778R");
    expect((reversed[3].texts as any).text.bitmap).toBe("");

    // 5 & 6. Slogan & Special Message left untouched
    expect((reversed[4].texts as any).text.text).toBe(
      "WELCOME TO KUSHAIGUDA - UPPAL BUS"
    );
    expect((reversed[4].texts as any).text.bitmap).toBe("SLOGAN_BMP");
    expect((reversed[4].texts as any).text.fontWidth).toBe(88);

    expect((reversed[5].texts as any).text.text).toBe(
      "FOR LOST BELONGINGS CALL 9898900909"
    );
    expect((reversed[5].texts as any).text.bitmap).toBe("SPECIAL_BMP");
  });

  it("does not corrupt hyphenated stop names like Sector-1 when route number is 1", () => {
    const slides: Simulation[] = [
      {
        format: "single",
        height: 16,
        width: 192,
        type: "route",
        texts: {
          text: makeZone("1 - Sector-1 - Sector-2 - Hub-1"),
        },
      },
    ];

    const { slides: reversed } = reverseSlidesForReturnRoute(
      slides,
      {
        routeNumber: "1",
        source: "Sector-1",
        destination: "Sector-2",
        via: "Hub-1",
        separation: "-",
      },
      {
        routeNumber: "1R",
        source: "Sector-2",
        destination: "Sector-1",
        via: "Hub-1",
        separation: "-",
      }
    );

    expect((reversed[0].texts as any).text.text).toBe(
      "1R - Sector-2 - Sector-1 - VIA Hub-1"
    );
  });

  it("does not duplicate VIA when localized slides already contain VIA", () => {
    const slides: Simulation[] = [
      {
        format: "three",
        height: 16,
        width: 192,
        type: "route",
        texts: {
          sideText: makeZone("66778", { language: "te", scrollType: "Fixed" }),
          upperHalfText: makeZone("కుషాయిగూడ - ఉప్పల్", { language: "te" }),
          lowerHalfText: makeZone("VIA ఢిల్లీ ఎయిర్‌పోర్ట్ - మేడిపల్లి - చర్లపల్లి", {
            language: "te",
          }),
        },
      },
    ];

    const { slides: reversed } = reverseSlidesForReturnRoute(
      slides,
      prevFields,
      nextFields,
      stops
    );

    expect((reversed[0].texts as any).lowerHalfText.text).toBe(
      "VIA చర్లపల్లి - మేడిపల్లి - ఢిల్లీ ఎయిర్‌పోర్ట్"
    );
  });
});

describe("createReturnRoute", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates all five V2 boards and regenerates bitmaps only for modified route zones", async () => {
    const originalRoute = {
      id: "route-1",
      route_number: "66778",
      source: "KUSHAIGUDA",
      destination: "UPPAL",
      separation: "-",
      via: "MEDIPALLI - CHARLAPALLI",
      route_number_1: "",
      route_number_2: "",
      is_split_route: false,
      version: "2.0",
      return: false,
      created_by: "user-1",
      stops: [
        { stopId: "1", stopName: "KUSHAIGUDA", languages: [] },
        { stopId: "2", stopName: "UPPAL", languages: [] },
      ],
      front: [
        {
          format: "two",
          height: 16,
          width: 192,
          type: "route",
          texts: {
            text: makeZone("KUSHAIGUDA - UPPAL - MEDIPALLI - CHARLAPALLI"),
            sideText: makeZone("66778", { scrollType: "Fixed" }),
          },
        },
      ],
      rear: [
        {
          format: "single",
          height: 16,
          width: 192,
          type: "route",
          texts: {
            text: makeZone("66778 - KUSHAIGUDA - UPPAL - MEDIPALLI - CHARLAPALLI"),
          },
        },
      ],
      side: [
        {
          format: "single",
          height: 16,
          width: 160,
          type: "route",
          texts: {
            text: makeZone("66778 - KUSHAIGUDA - UPPAL - MEDIPALLI - CHARLAPALLI"),
          },
        },
      ],
      side_b: [
        {
          format: "single",
          height: 32,
          width: 128,
          type: "route",
          texts: {
            text: makeZone("66778 - KUSHAIGUDA - UPPAL - MEDIPALLI - CHARLAPALLI"),
          },
        },
      ],
      internal: [
        {
          format: "single",
          height: 16,
          width: 160,
          type: "slogan",
          texts: {
            text: makeZone("PLEASE BE SEATED", {
              bitmap: "KEEP_SLOGAN_BMP",
              fontWidth: 99,
            }),
          },
        },
      ],
    };

    const insertMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockImplementation(async () => ({
          data: { id: "route-2", ...insertMock.mock.calls[0][0] },
          error: null,
        })),
      }),
    });

    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: originalRoute, error: null }),
        }),
      }),
      insert: insertMock,
    } as any);

    vi.mocked(axios.get).mockResolvedValue({
      data: "###..\n###..",
    } as any);

    const created = await createReturnRoute("route-1", "(Return)", "user-1", {
      getFontFamily: () => "Arial",
    });

    // 5 updated zones across front (2), rear (1), side (1), side_b (1); internal slogan skipped!
    expect(vi.mocked(axios.get)).toHaveBeenCalledTimes(5);

    const insertedPayload = insertMock.mock.calls[0][0];
    expect(insertedPayload.route_number).toBe("66778R");
    expect(insertedPayload.source).toBe("UPPAL");
    expect(insertedPayload.destination).toBe("KUSHAIGUDA");
    expect(insertedPayload.via).toBe("CHARLAPALLI - MEDIPALLI");
    expect(insertedPayload.return).toBe(true);

    expect(insertedPayload.front[0].texts.text.text).toBe(
      "UPPAL - KUSHAIGUDA - VIA CHARLAPALLI - MEDIPALLI"
    );
    expect(insertedPayload.front[0].texts.text.bitmap).toBe("###..\n###..");
    expect(insertedPayload.front[0].texts.text.fontWidth).toBe(5);
    expect(insertedPayload.front[0].texts.sideText.text).toBe("66778R");
    expect(insertedPayload.front[0].texts.sideText.bitmap).toBe("###..\n###..");

    expect(insertedPayload.side[0].texts.text.text).toBe(
      "66778R - UPPAL - KUSHAIGUDA - VIA CHARLAPALLI - MEDIPALLI"
    );
    expect(insertedPayload.side[0].height).toBe(16);
    expect(insertedPayload.side[0].width).toBe(160);
    expect(insertedPayload.side_b[0].texts.text.text).toBe(
      "66778R - UPPAL - KUSHAIGUDA - VIA CHARLAPALLI - MEDIPALLI"
    );
    expect(insertedPayload.side_b[0].texts.text.bitmap).toBe("###..\n###..");
    expect(insertedPayload.side_b[0].height).toBe(32);
    expect(insertedPayload.side_b[0].width).toBe(128);
    expect(insertedPayload.rear[0].texts.text.bitmap).toBe("###..\n###..");

    // Slogan on internal preserved untouched
    expect(insertedPayload.internal[0].texts.text.bitmap).toBe("KEEP_SLOGAN_BMP");
    expect(insertedPayload.internal[0].texts.text.fontWidth).toBe(99);
    expect(created.id).toBe("route-2");
  });

  it("clears stale bitmaps and triggers onBitmapWarning if Bitmap API fails", async () => {
    const originalRoute = {
      id: "route-1",
      route_number: "66778",
      source: "KUSHAIGUDA",
      destination: "UPPAL",
      separation: "-",
      via: "",
      route_number_1: "",
      route_number_2: "",
      is_split_route: false,
      version: "2.0",
      return: false,
      created_by: "user-1",
      stops: "[]",
      front: JSON.stringify([
        {
          format: "single",
          height: 16,
          width: 192,
          type: "route",
          texts: {
            text: makeZone("66778 - KUSHAIGUDA - UPPAL"),
          },
        },
      ]),
      side: "[]",
      rear: "[]",
      internal: "[]",
    };

    const insertMock = vi.fn().mockReturnValue({
      select: vi.fn().mockReturnValue({
        single: vi.fn().mockResolvedValue({ data: { id: "route-2" }, error: null }),
      }),
    });

    vi.mocked(supabase.from).mockReturnValue({
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          single: vi.fn().mockResolvedValue({ data: originalRoute, error: null }),
        }),
      }),
      insert: insertMock,
    } as any);

    vi.mocked(axios.get).mockRejectedValue(new Error("Bitmap API offline"));
    const onBitmapWarning = vi.fn();

    await createReturnRoute("route-1", "R", "user-1", { onBitmapWarning });

    expect(onBitmapWarning).toHaveBeenCalledWith(1);
    const insertedPayload = insertMock.mock.calls[0][0];
    expect(typeof insertedPayload.front).toBe("string");
    const parsedFront = JSON.parse(insertedPayload.front);
    expect(parsedFront[0].texts.text.text).toBe("66778R - UPPAL - KUSHAIGUDA");
    expect(parsedFront[0].texts.text.bitmap).toBe("");
    expect(parsedFront[0].texts.text.fontWidth).toBe(0);
  });
});
