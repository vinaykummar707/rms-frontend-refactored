import { describe, expect, it } from "vitest";
import { DEFAULT_PAS_ANNOUNCEMENT_DISTANCES } from "@/features/routes/utils/pasAnnouncementDistances";
import { buildAnnouncementMarkerGroups } from "@/features/routes/utils/announcementMapMarkers";
import { getDefaultSingleSimulation } from "@/config/constants/defaultRouteValues";
import { buildTripPlan, getChainedSlidesForStage, groupInternalSlides, initialTripState, internalRotation, STOP_DWELL_MS, tripReducer, type TripState } from "../utils/routeSimulation";
import { prepareSimulationStops, type RouteSimulationSnapshot } from "../utils/routeSimulationMedia";

const start = () => tripReducer(initialTripState, { type: "start", mode: "trip" });
const plan = buildTripPlan([380, 900], DEFAULT_PAS_ANNOUNCEMENT_DISTANCES);
const tick = (state: TripState, ms: number, speed = 72, scale = 1) =>
  tripReducer(state, { type: "tick", ms, speed, scale, plan });
const complete = (state: TripState, event: "audio" | "led") =>
  tripReducer(state, { type: event, id: state.active!.key });
const finish = (state: TripState) => complete(complete(state, "audio"), "led");

describe("route simulator playback", () => {
  it("uses the leg distance bucket and correct travel direction for each trigger", () => {
    expect(plan[0].cues.map(({ stage, at }) => [stage, at])).toEqual([
      ["next", 100], ["arriving", 230], ["current", 380],
    ]);
    expect(plan[1].cues.map(({ stage, at }) => [stage, at])).toEqual([
      ["next", 200], ["arriving", 600], ["current", 900],
    ]);
    const custom = {
      ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
      buckets: [{ ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES.buckets[0], current_m: 50 }],
    };
    expect(buildTripPlan([380], custom)[0].cues.at(-1)?.at).toBe(330);
  });

  it("plays Arriving before Current when their configured distances overlap", () => {
    const bucket = { ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES.buckets[0], current_m: 190 };
    const overlap = buildTripPlan([380], { ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES, buckets: [bucket] });
    expect(overlap[0].cues.slice(-2)).toMatchObject([
      { stage: "arriving", at: 230, redundant: false },
      { stage: "current", at: 230, redundant: false },
    ]);
    const departed = tick(finish(start()), STOP_DWELL_MS);
    const arrived = tripReducer(departed, { type: "tick", ms: 19000, speed: 72, scale: 1, plan: overlap });
    expect(arrived.active?.cue.stage).toBe("arriving");
    expect(finish(arrived).active?.cue.stage).toBe("current");
  });

  it.each(["audio", "led"] as const)("holds an announcement after only its %s has finished", (first) => {
    const state = start();
    const held = complete(state, first);
    expect(held.active?.key).toBe(state.active?.key);
    expect(held.log.every(({ kind }) => kind !== "Finished")).toBe(true);
    expect(complete(held, first === "audio" ? "led" : "audio").active).toBeNull();
  });

  it("dwells for ten real seconds at a stop and waits for current stop playback to finish before departing", () => {
    const origin = start();
    expect(tick(origin, STOP_DWELL_MS - 1, 72, 20).atStop).toBe(true);
    const heldAtStop = tick(origin, STOP_DWELL_MS, 72, 20);
    expect(heldAtStop.atStop).toBe(true);
    expect(heldAtStop.active?.key).toBe(origin.active?.key);
    const departure = tick(finish(heldAtStop), 1, 72, 20);
    expect(departure.atStop).toBe(false);

    let state = tick(finish(origin), STOP_DWELL_MS);
    state = tick(state, 6000);
    expect(state.active?.cue.stage).toBe("next");
    state = tick(state, 13000);
    expect(state.active?.cue.stage).toBe("next");
    expect(state.queue.map(({ stage }) => stage)).toEqual(["arriving", "current"]);
    expect(tick(state, 5000)).toMatchObject({ stop: 1, atStop: true });
    expect(tick(state, STOP_DWELL_MS)).toMatchObject({ stop: 1, atStop: true });
    expect(finish(state).active?.cue.stage).toBe("arriving");
  });

  it("logs superseded Next cues when a fast tick crosses multiple thresholds together", () => {
    const state = tick(tick(finish(start()), STOP_DWELL_MS), 19000);
    expect(state.active?.cue.stage).toBe("arriving");
    expect(state.queue.map(({ stage }) => stage)).toEqual(["current"]);
    expect(state.log).toContainEqual(expect.objectContaining({ kind: "Skipped", cue: expect.objectContaining({ stage: "next" }) }));
  });

  it("jumps immediately and queues the new stop behind active playback", () => {
    const state = start();
    const pending = tripReducer(state, { type: "command", command: { kind: "jump", stop: 2 } });
    const audioEnded = complete(pending, "audio");
    expect(pending.stop).toBe(2);
    expect(audioEnded.active?.cue.stop).toBe(0);
    const jumped = complete(audioEnded, "led");
    expect(jumped.stop).toBe(2);
    expect(jumped.active?.cue.stop).toBe(2);
    expect(tripReducer(jumped, { type: "led", id: state.active!.key })).toBe(jumped);
    expect(tick(finish(jumped), STOP_DWELL_MS).phase).toBe("finished");
  });

  it("restarts immediately and lets the active cue finish before playing the new run", () => {
    const state = start();
    const moved = tick(state, STOP_DWELL_MS);
    const restarted = tripReducer(moved, { type: "command", command: { kind: "restart" } });
    expect(restarted).toMatchObject({ atStop: true, dwellMs: 0, run: 2, active: state.active });
    expect(finish(restarted).active?.key).not.toBe(state.active?.key);
  });

  it("waits for the last stop current announcement media to finish before finishing the trip clock", () => {
    const arriving = tripReducer(finish(start()), { type: "command", command: { kind: "jump", stop: 2 } });
    const heldAtTerminal = tick(arriving, STOP_DWELL_MS);
    expect(heldAtTerminal).toMatchObject({ phase: "playing", active: arriving.active });
    const finished = tick(finish(heldAtTerminal), 1);
    expect(finished).toMatchObject({ phase: "finished", active: null });
  });

  it("holds text fallback for 2.5 seconds if rendering the bitmap fails", () => {
    const state = start();
    const fallback = complete(tripReducer(state, { type: "missing-led", id: state.active!.key }), "audio");
    expect(tick(fallback, 2499).active).not.toBeNull();
    expect(tick(fallback, 2500).active).toBeNull();
    const paused = tripReducer(fallback, { type: "pause" });
    expect(tick(paused, 3000)).toMatchObject({ active: null, dwellMs: 0, phase: "paused" });
  });

  it("keeps background time frozen through stop playback and advances it in board-only mode", () => {
    expect(tick(start(), 1000).backgroundMs).toBe(0);
    const boards = tripReducer(initialTripState, { type: "start", mode: "boards" });
    expect(tick(boards, 3000)).toMatchObject({ backgroundMs: 3000, active: null, stop: 0 });
  });

  it("shows each configured Internal slide in the order it will next play", () => {
    const groups = groupInternalSlides([
      getDefaultSingleSimulation("Route A", "route"),
      getDefaultSingleSimulation("Route B", "route"),
      getDefaultSingleSimulation("Message", "special message"),
      getDefaultSingleSimulation("Slogan", "slogan"),
    ]);
    expect(internalRotation(groups, 0).map(({ index }) => index)).toEqual([0, 2, 3, 1]);
    expect(internalRotation(groups, 3).map(({ index }) => index)).toEqual([1, 2, 3, 0]);
    expect(internalRotation(groups, 4).map(({ index }) => index)).toEqual([2, 3, 0, 1]);
  });

  it("keeps the Internal queue in sync by rejecting stale or preempted rotation advances", () => {
    const playing = tick(finish(start()), 3000);
    const advance = { type: "advance-internal", run: playing.run, position: 0 } as const;
    expect(tripReducer(start(), advance).internalPosition).toBe(0);
    const rotated = tripReducer(playing, advance);
    expect(rotated).toMatchObject({ internalPosition: 1, internalStartedAt: 3000 });
    expect(tripReducer(rotated, advance)).toBe(rotated);
  });
});

describe("announcement map markers", () => {
  const makeStop = (name: string, lat: number, lng: number) => ({
    name,
    coordinates: { latitude: lat, longitude: lng },
    stages: {
      current: { text: `Current stop: ${name}`, clips: [`/${name}-current.mp3`] },
      next: { text: `Next stop: ${name}`, clips: [`/${name}-next.mp3`] },
      arriving: { text: `Arriving at ${name}`, clips: [`/${name}-arriving.mp3`] },
    },
  });

  const stops = [
    makeStop("Origin", 12.9716, 77.5946),
    makeStop("Midtown", 12.975, 77.5946),
    makeStop("Terminal", 12.983, 77.5946),
  ];

  const legLines: [number, number][][][] = [
    [],
    [[[77.5946, 12.9716], [77.5946, 12.975]]],
    [[[77.5946, 12.975], [77.5946, 12.983]]],
  ];

  it("places markers for every playable announcement at its configured leg distance", () => {
    const groups = buildAnnouncementMarkerGroups({ stops, plan, legLines });
    const items = groups.flatMap((group) => group.items);
    expect(items.map((item) => item.id)).toEqual([
      "0:current",
      "1:next",
      "1:arriving",
      "1:current",
      "2:next",
      "2:arriving",
      "2:current",
    ]);
    expect(items.find((item) => item.id === "1:next")).toMatchObject({
      text: "Next stop: Midtown",
      ruleLabel: "100 m after Origin",
      hasAudio: true,
    });
    expect(items.find((item) => item.id === "1:arriving")).toMatchObject({
      text: "Arriving at Midtown",
      ruleLabel: "150 m before Midtown",
    });
  });

  it("omits redundant next cues on short legs and groups overlapping cues at the same spot", () => {
    const overlapPlan = buildTripPlan([200], {
      ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
      buckets: [{ ...DEFAULT_PAS_ANNOUNCEMENT_DISTANCES.buckets[0], next_m: 100, arriving_m: 150, current_m: 160 }],
    });
    const groups = buildAnnouncementMarkerGroups({
      stops: stops.slice(0, 2),
      plan: overlapPlan,
      legLines: legLines.slice(0, 2),
    });
    const ids = groups.flatMap((g) => g.items.map((i) => i.id));
    expect(ids).toEqual(["0:current", "1:arriving", "1:current"]);
    expect(groups[1]?.items.map((i) => i.stage)).toEqual(["arriving", "current"]);
  });

  it("maps live trip progress to marker statuses", () => {
    const groups = buildAnnouncementMarkerGroups({
      stops,
      plan,
      legLines,
      trip: {
        mode: "trip",
        phase: "playing",
        activeId: "1:next",
        queuedIds: new Set(["1:arriving"]),
        seenIds: new Set(["0:current", "1:next", "1:arriving"]),
      },
    });
    const byId = Object.fromEntries(groups.flatMap((g) => g.items.map((i) => [i.id, i.status])));
    expect(byId["0:current"]).toBe("played");
    expect(byId["1:next"]).toBe("playing");
    expect(byId["1:arriving"]).toBe("queued");
    expect(byId["2:next"]).toBe("upcoming");
  });
});

describe("simulation media resolution", () => {
  it("resolves endpoints by ID, retains stage prefix audio without stop audio, and supports language overrides", () => {
    const snapshot: RouteSimulationSnapshot = {
      routeNumber: "500D",
      source: "Market",
      sourceId: "stop-src-2",
      destination: "Terminal",
      destinationId: "stop-dst-1",
      waypoints: [],
      catalog: [
        {
          id: "stop-src-1",
          name: "Market",
          organization_id: "org",
          depot_id: "depot",
          up_latitude: "12.90",
          up_longitude: "77.50",
          down_latitude: null,
          down_longitude: null,
          created_at: "",
          active: true,
          stop_audios: { url: "/wrong-market.mp3" } as never,
        },
        {
          id: "stop-src-2",
          name: "Market",
          organization_id: "org",
          depot_id: "depot",
          up_latitude: "12.95",
          up_longitude: "77.60",
          down_latitude: null,
          down_longitude: null,
          created_at: "",
          active: true,
          stop_audios: { url: "/right-market.mp3" } as never,
        },
        {
          id: "stop-dst-1",
          name: "Terminal",
          organization_id: "org",
          depot_id: "depot",
          up_latitude: "12.99",
          up_longitude: "77.65",
          down_latitude: null,
          down_longitude: null,
          created_at: "",
          active: true,
        },
      ],
      canUsePAS: true,
      splitRoute: false,
      boards: { front: [], rear: [], side: [], side_b: [], internal: [] },
      pathScope: "scope",
      pathEdits: {},
      language: "en",
      languages: ["en", "kn"],
      stopRecords: [
        {
          stopId: "stop-src-2",
          stopName: "Market",
          audioFileUrl: "/right-market.mp3",
          audioFileName: "right-market.mp3",
          latitude: 12.95,
          longitude: 77.6,
          languages: [
            { language: "en", translitaratedtext: "Market", bitmap: "" },
            { language: "kn", translitaratedtext: "ಮಾರುಕಟ್ಟೆ", bitmap: "" },
          ],
        },
        {
          stopId: "stop-dst-1",
          stopName: "Terminal",
          audioFileUrl: null,
          audioFileName: null,
          latitude: 12.99,
          longitude: 77.65,
          languages: [
            { language: "en", translitaratedtext: "Terminal", bitmap: "" },
            { language: "kn", translitaratedtext: "ನಿಲ್ದಾಣ", bitmap: "" },
          ],
        },
      ],
      stageRecords: [
        {
          stage: "current",
          stageLabel: "Current",
          languages: [
            { language: "en", text: "Current stop", audioFileUrl: "/en-current.mp3", audioFileName: "en-current.mp3", bitmap: "" },
            { language: "kn", text: "ಪ್ರಸ್ತುತ ನಿಲ್ದಾಣ", audioFileUrl: "/kn-current.mp3", audioFileName: "kn-current.mp3", bitmap: "" },
          ],
        },
      ],
      stageAudios: [],
      rules: DEFAULT_PAS_ANNOUNCEMENT_DISTANCES,
      announcementDisplay: { width: 160, height: 16, fontHeight: 16, fontWeight: "Bold" },
      isReturn: false,
    };

    const prepared = prepareSimulationStops(snapshot);
    expect(prepared[0].coordinates).toEqual({ latitude: 12.95, longitude: 77.6 });
    expect(prepared[0].stages.current.entries.map((e) => [e.language, e.text])).toEqual([
      ["en", "Current stop Market"],
      ["kn", "ಪ್ರಸ್ತುತ ನಿಲ್ದಾಣ ಮಾರುಕಟ್ಟೆ"],
    ]);
    expect(prepared[0].stages.current.clips).toEqual([
      "/en-current.mp3",
      "/right-market.mp3",
      "/kn-current.mp3",
      "/right-market.mp3",
    ]);
    expect(prepared[1].hasStopAudio).toBe(false);
    expect(prepared[1].stages.current.clips).toEqual(["/en-current.mp3", "/kn-current.mp3"]);
  });

  it("excludes stop-chained slogans and special messages from rotation and resolves them per stage", () => {
    const routeSlide = getDefaultSingleSimulation("Route A", "route");
    const rotationSlogan = getDefaultSingleSimulation("Wear mask", "slogan");
    const chainedSlogan = {
      ...getDefaultSingleSimulation("Keep clean", "slogan"),
      chainAfterStopStage: "current" as const,
    };
    const chainedSpecial = {
      ...getDefaultSingleSimulation("Mind the gap", "special message"),
      chainAfterStopStage: "current" as const,
    };
    // Saved before only the current stop could be chosen: back in the rotation
    const oldArriving = {
      ...getDefaultSingleSimulation("Old arriving", "slogan"),
      chainAfterStopStage: "arriving",
    } as unknown as typeof rotationSlogan;
    const allSlides = [routeSlide, rotationSlogan, chainedSlogan, chainedSpecial, oldArriving];

    const rotation = internalRotation(groupInternalSlides(allSlides), 0);
    expect(rotation.map(({ slide }) => slide)).toEqual(
      expect.arrayContaining([routeSlide, rotationSlogan, oldArriving])
    );
    expect(rotation).toHaveLength(3);

    expect(getChainedSlidesForStage(allSlides, "current")).toEqual([chainedSlogan, chainedSpecial]);
    expect(getChainedSlidesForStage(allSlides, "arriving")).toEqual([]);
  });

  it("triggers manual stop announcements from idle and during an active trip", () => {
    const fromIdle = tripReducer(initialTripState, {
      type: "trigger-manual",
      stage: "next",
      stop: 1,
    });
    expect(fromIdle.phase).toBe("playing");
    expect(fromIdle.active?.cue.stage).toBe("next");
    expect(fromIdle.active?.cue.stop).toBe(1);
    expect(
      fromIdle.log.some((entry) => entry.kind === "Triggered" && entry.cue?.stage === "next"),
    ).toBe(true);

    const running = start();
    const duringTrip = tripReducer(running, {
      type: "trigger-manual",
      stage: "arriving",
      stop: 2,
    });
    expect(duringTrip.phase).toBe("playing");
    expect(
      duringTrip.queue.some((cue) => cue.stage === "arriving" && cue.stop === 2),
    ).toBe(true);
    expect(
      duringTrip.log.some((entry) => entry.kind === "Triggered" && entry.cue?.stage === "arriving"),
    ).toBe(true);
  });
});
