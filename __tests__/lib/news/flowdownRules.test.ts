import { describe, it, expect } from "vitest";
import { flowdownCondition, narrowForFlowdown, normaliseMode, loadFlowdownModes } from "@/lib/news/flowdownRules";

describe("news flow-down rules", () => {
  it("defaults to all for anything unknown", () => {
    expect(normaliseMode(undefined)).toBe("all");
    expect(normaliseMode("nonsense")).toBe("all");
    expect(normaliseMode("off")).toBe("off");
  });
  it("off lets nothing flow down", () => {
    expect(flowdownCondition("off")).toBeNull();
    expect(narrowForFlowdown({ scopeId: "a" }, "off")).toBeNull();
  });
  it("all leaves the filter unchanged", () => {
    expect(narrowForFlowdown({ scopeId: "a" }, "all")).toEqual({ scopeId: "a" });
  });
  it("marked keeps articles unless explicitly unmarked", () => {
    expect(narrowForFlowdown({ scopeId: "a" }, "marked")).toEqual({ $and: [{ scopeId: "a" }, { flowDown: { $ne: false } }] });
  });
  it("loads each association's mode, defaulting the rest", async () => {
    const db = { collection: () => ({ find: () => ({ toArray: async () => [{ associationId: "x", newsFlowdown: { mode: "off" } }, { associationId: "y" }] }) }) };
    const m = await loadFlowdownModes(db as never, ["x", "y", "z"]);
    expect([m.get("x"), m.get("y"), m.get("z")]).toEqual(["off", "all", "all"]);
  });
});
