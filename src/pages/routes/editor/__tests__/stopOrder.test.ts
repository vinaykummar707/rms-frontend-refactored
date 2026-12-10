import { describe, expect, it } from "vitest";
import {
  buildOrderedRouteStopOptions,
  orderStopRecordsByRoute,
} from "../utils/stopOrder";
import type { IRouteStopRecord } from "@/shared/types/routeConfigV2";

const depotStops = [
  { id: "id-src", name: "KUSHAIGUDA" },
  { id: "id-v1", name: "MEDIPALLI" },
  { id: "id-v2", name: "CHARLAPALLI" },
  { id: "id-dst", name: "UPPAL" },
];

const makeRecord = (stopId: string, stopName: string): IRouteStopRecord => ({
  stopId,
  stopName,
  audioFileUrl: null,
  audioFileName: null,
  latitude: null,
  longitude: null,
  languages: [],
});

describe("stopOrder", () => {
  it("builds route stop options in Source -> Via -> Destination order", () => {
    const ordered = buildOrderedRouteStopOptions({
      source: "KUSHAIGUDA",
      destination: "UPPAL",
      viaStops: [
        { id: "id-v1", name: "MEDIPALLI" },
        { id: "id-v2", name: "CHARLAPALLI" },
      ],
      depotStops,
    });

    expect(ordered.map((s) => s.name)).toEqual([
      "KUSHAIGUDA",
      "MEDIPALLI",
      "CHARLAPALLI",
      "UPPAL",
    ]);
    expect(ordered.map((s) => s.group)).toEqual([
      "endpoint",
      "via",
      "via",
      "endpoint",
    ]);
  });

  it("reorders legacy Via -> Source -> Destination stop records to Source -> Via -> Destination", () => {
    const orderedOptions = buildOrderedRouteStopOptions({
      source: "KUSHAIGUDA",
      destination: "UPPAL",
      viaStops: [
        { id: "id-v1", name: "MEDIPALLI" },
        { id: "id-v2", name: "CHARLAPALLI" },
      ],
      depotStops,
    });

    const legacyRecords = [
      makeRecord("id-v1", "MEDIPALLI"),
      makeRecord("id-v2", "CHARLAPALLI"),
      makeRecord("id-src", "KUSHAIGUDA"),
      makeRecord("id-dst", "UPPAL"),
    ];

    const reordered = orderStopRecordsByRoute(legacyRecords, orderedOptions);
    expect(reordered.map((r) => r.stopName)).toEqual([
      "KUSHAIGUDA",
      "MEDIPALLI",
      "CHARLAPALLI",
      "UPPAL",
    ]);
  });
});
