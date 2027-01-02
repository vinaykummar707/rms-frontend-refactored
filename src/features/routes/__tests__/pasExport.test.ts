import { afterEach, describe, it, expect, vi, beforeEach } from "vitest";
import axios from "axios";
import { saveAs } from "file-saver";
import {
  exportRoutes,
  validateRoutesForPasExport,
} from "../services/routeService";
import { getExportErrorMessage, isSaveCancelled } from "@/shared/utils/fileSystemExport";
import type { IRoute } from "@/shared/types/route";

vi.mock("axios");
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {},
}));
vi.mock("@/features/wifiTransfer/services/wifiExportStorage", () => ({
  savePendingExport: vi.fn().mockResolvedValue(undefined),
}));

function makeRoute(overrides: Partial<IRoute> = {}): IRoute {
  return {
    id: "r1",
    route_number: "500CA",
    source: "Silk Board",
    destination: "Hebbal",
    separation: "TO",
    via: "Marathahalli",
    route_number_1: "",
    route_number_2: "",
    is_split_route: false,
    front: "[]",
    rear: "[]",
    side: "[]",
    side_b: "[]",
    internal: "[]",
    stops: "[]",
    created_at: "2026-12-09T00:00:00Z",
    organization_id: "org-1",
    depot_id: "depot-1",
    version: "2.0",
    return: false,
    created_by: "user-1",
    ...overrides,
  };
}

function makeMessage(type: string, text: string, language = "en") {
  return { type, format: "single", height: 16, width: 160, texts: { text: { text, language } } };
}

const JOURNEY_MESSAGES = [
  makeMessage("welcome", "Welcome to route 500CB"),
  makeMessage("welcome", "\u0938\u094d\u0935\u093e\u0917\u0924", "hi"),
  makeMessage("journey end", "Last stop of route 500CB"),
];

describe("validateRoutesForPasExport", () => {
  it("accepts PIS-only and PIS+PAS V2 routes together", () => {
    const pisOnly = makeRoute({ id: "r1", route_number: "500CA", stops: "[]" });
    const pisPlusPas = makeRoute({
      id: "r2",
      route_number: "500CB",
      stops: JSON.stringify([
        { stopId: "s1", stopName: "A" },
        { stopId: "s2", stopName: "B" },
      ]),
      internal: JSON.stringify(JOURNEY_MESSAGES),
    });

    expect(validateRoutesForPasExport([pisOnly, pisPlusPas])).toEqual([]);
  });

  it("requires one welcome and one journey end text per language on routes with stops", () => {
    const stops = JSON.stringify([
      { stopId: "s1", stopName: "A" },
      { stopId: "s2", stopName: "B" },
    ]);
    const check = (internal: unknown[]) =>
      validateRoutesForPasExport([
        makeRoute({ route_number: "500CB", stops, internal: JSON.stringify(internal) }),
      ]);

    expect(check([])).toEqual([
      'Route "500CB" has no Welcome message.',
      'Route "500CB" has no Journey End message.',
    ]);
    expect(check([...JOURNEY_MESSAGES, makeMessage("welcome", "Hello")])).toEqual([
      'Route "500CB" has more than one Welcome message in language "en".',
    ]);
    expect(check([...JOURNEY_MESSAGES, makeMessage("journey end", "  ", "te")])).toEqual([
      'Route "500CB" has a Journey End message without text.',
    ]);
  });

  it("does without a door side message, but refuses an empty or repeated one", () => {
    const stops = JSON.stringify([
      { stopId: "s1", stopName: "A" },
      { stopId: "s2", stopName: "B" },
    ]);
    const check = (...door: unknown[]) =>
      validateRoutesForPasExport([
        makeRoute({
          route_number: "500CB",
          stops,
          internal: JSON.stringify([...JOURNEY_MESSAGES, ...door]),
        }),
      ]);
    const door = makeMessage("door side", "Doors open on the left");

    expect(check()).toEqual([]);
    expect(check(door)).toEqual([]);
    expect(check(makeMessage("door side", " "))).toEqual([
      'Route "500CB" has no Door Side message.',
    ]);
    expect(check(door, door)).toEqual([
      'Route "500CB" has more than one Door Side message in language "en".',
    ]);
  });

  it("rejects V1 routes, invalid route IDs, duplicate route IDs, and 1-stop routes", () => {
    const v1Route = makeRoute({ id: "r1", route_number: "100", version: "1.0" });
    const badId = makeRoute({ id: "r2", route_number: "500CA-R" });
    const dupA = makeRoute({ id: "r3", route_number: "200A" });
    const dupB = makeRoute({ id: "r4", route_number: "200a" });
    const oneStop = makeRoute({
      id: "r5",
      route_number: "300A",
      stops: JSON.stringify([{ stopId: "s1", stopName: "Only One" }]),
      internal: JSON.stringify(JOURNEY_MESSAGES),
    });

    const errors = validateRoutesForPasExport([
      v1Route,
      badId,
      dupA,
      dupB,
      oneStop,
    ]);

    expect(errors).toHaveLength(4);
    expect(errors[0]).toContain("V1");
    expect(errors[1]).toContain("1-8 alphanumeric/underscore");
    expect(errors[2]).toContain("Duplicate PAS route ID");
    expect(errors[3]).toContain("2-75 stops");
  });
});

describe("validateRoutesForPasExport (split route number)", () => {
  const split = (upper: string, lower: string) =>
    validateRoutesForPasExport([
      makeRoute({ is_split_route: true, route_number_1: upper, route_number_2: lower }),
    ]);

  it("accepts 6 characters on each half", () => {
    expect(split("KUSHAI", "SECUND")).toEqual([]);
    expect(split("16A", "281")).toEqual([]);
  });

  it("rejects a half that is empty or longer than 6", () => {
    expect(split("KUSHAIG", "281")[0]).toContain("1-6");
    expect(split("16A", "SECUNDE")[0]).toContain("1-6");
    expect(split("16A", "")[0]).toContain("1-6");
  });
});

describe("exportRoutes (pas)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("posts all routes in a single request to /routes/export-pas and reads X-PAS-Warnings", async () => {
    const routes = Array.from({ length: 12 }, (_, idx) =>
      makeRoute({ id: `r-${idx}`, route_number: `R${idx}` })
    );

    const mockedPost = vi.mocked(axios.post).mockResolvedValueOnce({
      data: new Uint8Array([80, 75, 3, 4]),
      headers: { "x-pas-warnings": "3" },
    } as never);

    const result = await exportRoutes(routes, "pas", {
      depotId: "depot-42",
      manualStop: 2,
      saveToIndexedDb: false,
    });

    expect(mockedPost).toHaveBeenCalledTimes(1);
    const [url, payload] = mockedPost.mock.calls[0];
    expect(url).toContain("/routes/export-pas");
    expect(url).toContain("depotId=depot-42");
    expect(url).toContain("manualStop=2");
    expect(Array.isArray(payload)).toBe(true);
    const exportedRoutes = payload as Array<Record<string, unknown>>;
    expect(exportedRoutes).toHaveLength(12);
    expect(exportedRoutes[0].side).toEqual([]);
    expect(exportedRoutes[0].side_b).toEqual([]);
    expect(result.filename).toContain("_export_pas_");
    expect(result.warningCount).toBe(3);
  });

  it("sends the welcome, journey end and door side slides only in the PAS package", async () => {
    const slogan = makeMessage("slogan", "Keep the bus clean");
    const door = {
      ...makeMessage("door side", "Doors open on the left"),
      doorMessagePosition: "before",
    };
    const route = makeRoute({ internal: JSON.stringify([...JOURNEY_MESSAGES, door, slogan]) });
    const mockedPost = vi.mocked(axios.post).mockResolvedValue({
      data: new Uint8Array([80, 75, 3, 4]),
      headers: {},
    } as never);
    const sentInternal = async (format: "pas" | "v2") => {
      mockedPost.mockClear();
      await exportRoutes([route], format, { depotId: "depot-42", saveToIndexedDb: false });
      return (mockedPost.mock.calls[0][1] as Array<Record<string, unknown>>)[0].internal;
    };

    expect(await sentInternal("pas")).toEqual([...JOURNEY_MESSAGES, door, slogan]);
    expect(await sentInternal("v2")).toEqual([slogan]);
  });

  it("saves the ZIP to the computer only when downloadToComputer is set", async () => {
    vi.mocked(saveAs).mockClear();
    vi.mocked(axios.post).mockResolvedValue({
      data: new Blob(["zip"], { type: "application/zip" }),
      headers: {},
    } as never);

    await exportRoutes([makeRoute()], "pas", { depotId: "depot-42", downloadToComputer: false });
    expect(saveAs).not.toHaveBeenCalled();

    const { blob, filename } = await exportRoutes([makeRoute()], "pas", {
      depotId: "depot-42",
      downloadToComputer: true,
    });
    expect(saveAs).toHaveBeenCalledTimes(1);
    expect(saveAs).toHaveBeenCalledWith(blob, filename);
    expect(filename).toMatch(/\.zip$/);
  });

  describe("save window", () => {
    const picker = vi.fn();
    beforeEach(() => {
      picker.mockReset();
      vi.mocked(saveAs).mockClear();
      vi.mocked(axios.post).mockReset();
      vi.stubGlobal("showSaveFilePicker", picker);
    });
    afterEach(() => vi.unstubAllGlobals());

    const run = () =>
      exportRoutes([makeRoute()], "pas", { depotId: "depot-42", downloadToComputer: true });

    it("asks for the file before the request and writes the ZIP there", async () => {
      const file = { write: vi.fn(), close: vi.fn() };
      picker.mockResolvedValue({ createWritable: async () => file });
      vi.mocked(axios.post).mockResolvedValue({ data: new Blob(["zip"]), headers: {} } as never);

      const { blob, filename } = await run();

      expect(picker).toHaveBeenCalledWith(expect.objectContaining({ suggestedName: filename }));
      expect(picker.mock.invocationCallOrder[0]).toBeLessThan(
        vi.mocked(axios.post).mock.invocationCallOrder[0]
      );
      expect(file.write).toHaveBeenCalledWith(blob);
      expect(file.close).toHaveBeenCalledTimes(1);
      expect(saveAs).not.toHaveBeenCalled();
    });

    it("sends no request when the user cancels", async () => {
      picker.mockRejectedValue(new DOMException("cancelled", "AbortError"));

      const error = await run().catch((e) => e);

      expect(isSaveCancelled(error)).toBe(true);
      expect(axios.post).not.toHaveBeenCalled();
    });

    it("removes the empty file when the export fails", async () => {
      const remove = vi.fn();
      picker.mockResolvedValue({ createWritable: vi.fn(), remove });
      vi.mocked(axios.post).mockRejectedValue(new Error("server down"));

      await expect(run()).rejects.toThrow("server down");
      expect(remove).toHaveBeenCalledTimes(1);
    });
  });

  it("parses independent side (Side A) and side_b (Side B) arrays in exported JSON", async () => {
    const route = makeRoute({
      side: JSON.stringify([{ format: "single", height: 16, width: 160, type: "route", texts: {} }]),
      side_b: JSON.stringify([{ format: "two", height: 32, width: 192, type: "route", texts: {} }]),
    });

    const mockedPost = vi.mocked(axios.post).mockResolvedValueOnce({
      data: new Uint8Array([80, 75, 3, 4]),
      headers: {},
    } as never);

    await exportRoutes([route], "pas", {
      depotId: "depot-42",
      saveToIndexedDb: false,
    });

    const [, payload] = mockedPost.mock.calls[0];
    const exportedRoutes = payload as Array<Record<string, unknown>>;
    expect(exportedRoutes[0].side).toEqual([
      { format: "single", height: 16, width: 160, type: "route", texts: {} },
    ]);
    expect(exportedRoutes[0].side_b).toEqual([
      { format: "two", height: 32, width: 192, type: "route", texts: {} },
    ]);
  });
});

describe("getExportErrorMessage (422 PAS errors)", () => {
  it("extracts errors array from 422 response", async () => {
    const blob = new Blob(
      [
        JSON.stringify({
          errors: ["route 500CA: no front board text", "route 500CB: 1 stops (2-75)"],
          warnings: [],
        }),
      ],
      { type: "application/json" }
    );

    const msg = await getExportErrorMessage({
      isAxiosError: true,
      response: { status: 422, data: blob },
    });

    expect(msg).toContain("PAS validation failed");
    expect(msg).toContain("route 500CA: no front board text");
    expect(msg).toContain("route 500CB: 1 stops (2-75)");
  });
});
