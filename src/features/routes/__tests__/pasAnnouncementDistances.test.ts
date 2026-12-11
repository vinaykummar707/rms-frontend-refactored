import { describe, expect, it, vi, beforeEach } from "vitest";
import axios from "axios";
import {
  DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
  hasValidPasAnnouncementDistances,
  normalizePasAnnouncementDistances,
  resolvePasBucketForLegMeters,
} from "../utils/pasAnnouncementDistances";
import { exportRoutes } from "../services/routeService";
import type { IRoute } from "@/shared/types/route";

vi.mock("axios");
vi.mock("@/integrations/supabase/client", () => ({
  supabase: {},
}));
vi.mock("@/features/wifiTransfer/services/wifiExportStorage", () => ({
  savePendingExport: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/core/access/accessService", () => ({
  fetchPasAnnouncementDistancesConfig: vi.fn().mockResolvedValue({
    migrated: true,
    config: {
      version: 1,
      unit: "meters",
      buckets: [
        {
          id: "lte_500m",
          label: "<= 500 m",
          min_distance_m: 0,
          max_distance_m: 500,
          current_m: 15,
          next_m: 80,
          arriving_m: 140,
        },
      ],
    },
  }),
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
    side: "[]",
    rear: "[]",
    internal: "[]",
    stops: "[]",
    created_at: "2026-12-11T00:00:00Z",
    organization_id: "org-1",
    depot_id: "depot-1",
    version: "2.0",
    return: false,
    created_by: "user-1",
    ...overrides,
  };
}

describe("PAS announcement distance rules", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("maps inter-stop distances across all contiguous buckets without gaps", () => {
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 0).id).toBe("lte_500m");
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 500).id).toBe("lte_500m");
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 501).id).toBe("501m_to_1km");
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 1000).id).toBe("501m_to_1km");
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 1500).id).toBe("1km_to_2km");
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 3500).id).toBe("2km_to_5km");
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 8000).id).toBe("5km_to_10km");
    expect(resolvePasBucketForLegMeters(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, 15000).id).toBe("gt_10km");
  });

  it("validates and normalizes raw or stringified distance configs", () => {
    expect(hasValidPasAnnouncementDistances(null)).toBe(false);
    expect(hasValidPasAnnouncementDistances("{}")).toBe(false);
    expect(hasValidPasAnnouncementDistances(JSON.stringify(DEFAULT_PAS_ANNOUNCEMENT_DISTANCES))).toBe(true);
    expect(normalizePasAnnouncementDistances("invalid").buckets).toHaveLength(6);
  });

  it("backfills missing announcement_distances on legacy V2 routes during V2/PAS export when PAS is enabled", async () => {
    const legacyRoute = makeRoute({ id: "r-old", route_number: "101A" });
    const configuredRoute = makeRoute({
      id: "r-new",
      route_number: "102B",
      announcement_distances: {
        version: 1,
        unit: "meters",
        buckets: [
          {
            id: "custom",
            label: "Custom",
            min_distance_m: 0,
            max_distance_m: null,
            current_m: 0,
            next_m: 120,
            arriving_m: 250,
          },
        ],
      },
    });

    const mockedPost = vi.mocked(axios.post).mockResolvedValueOnce({
      data: new Uint8Array([80, 75, 3, 4]),
      headers: {},
    } as never);

    await exportRoutes([legacyRoute, configuredRoute], "v2", {
      depotId: "depot-1",
      pasEnabled: true,
      saveToIndexedDb: false,
    });

    const [, payload] = mockedPost.mock.calls[0];
    const exported = payload as Array<{ announcement_distances?: { buckets: Array<{ id: string; next_m: number }> } }>;
    expect(exported[0].announcement_distances?.buckets[0].next_m).toBe(80);
    expect(exported[1].announcement_distances?.buckets[0].id).toBe("custom");
  });

  it("does not inject PAS announcement_distances on V2 export when PAS is disabled", async () => {
    const legacyRoute = makeRoute({ id: "r-pis", route_number: "200A" });
    const mockedPost = vi.mocked(axios.post).mockResolvedValueOnce({
      data: new Uint8Array([80, 75, 3, 4]),
      headers: {},
    } as never);

    await exportRoutes([legacyRoute], "v2", {
      depotId: "depot-1",
      pasEnabled: false,
      saveToIndexedDb: false,
    });

    const [, payload] = mockedPost.mock.calls[0];
    const exported = payload as Array<{ announcement_distances?: unknown }>;
    expect(exported[0].announcement_distances).toBeUndefined();
  });
});
