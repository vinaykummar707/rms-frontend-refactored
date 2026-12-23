import { describe, expect, it } from "vitest";
import { computeBulkAssignmentImpact } from "../utils/assignmentImpact";

describe("computeBulkAssignmentImpact", () => {
  const existing = new Map<string, Set<string>>([
    ["bus-1", new Set(["r1", "r2"])],
    ["bus-2", new Set(["r2"])],
    ["bus-3", new Set()],
  ]);

  it("computes add mode additions and skips already-assigned duplicates", () => {
    const impact = computeBulkAssignmentImpact(
      ["bus-1", "bus-2", "bus-3"],
      ["r2", "r3"],
      "add",
      existing
    );

    expect(impact).toEqual({
      mode: "add",
      busesAffected: 3,
      routesTargeted: 2,
      toAdd: 4, // bus-1: r3; bus-2: r3; bus-3: r2, r3
      toRemove: 0,
      alreadyAssigned: 2, // bus-1: r2; bus-2: r2
      unchanged: 3, // existing 2 + 1 + 0
    });
  });

  it("computes replace mode additions, removals, and supports clearing to 0 routes", () => {
    const replaceImpact = computeBulkAssignmentImpact(
      ["bus-1", "bus-2"],
      ["r2", "r3"],
      "replace",
      existing
    );

    expect(replaceImpact).toEqual({
      mode: "replace",
      busesAffected: 2,
      routesTargeted: 2,
      toAdd: 2, // r3 on bus-1 and bus-2
      toRemove: 1, // r1 removed from bus-1
      alreadyAssigned: 2,
      unchanged: 2,
    });

    const clearImpact = computeBulkAssignmentImpact(
      ["bus-1", "bus-2", "bus-3"],
      [],
      "replace",
      existing
    );

    expect(clearImpact.toAdd).toBe(0);
    expect(clearImpact.toRemove).toBe(3);
  });

  it("computes remove mode only for currently assigned pairs and deduplicates inputs", () => {
    const removeImpact = computeBulkAssignmentImpact(
      ["bus-1", "bus-1", "bus-3"],
      ["r1", "r1", "r9"],
      "remove",
      existing
    );

    expect(removeImpact).toEqual({
      mode: "remove",
      busesAffected: 2,
      routesTargeted: 2,
      toAdd: 0,
      toRemove: 1, // only bus-1 has r1
      alreadyAssigned: 0,
      unchanged: 1, // bus-1 still keeps r2
    });
  });
});
