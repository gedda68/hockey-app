import { describe, expect, it } from "vitest";
import { rosterOwner, rosterScope } from "@/lib/rep/rosterScope";

describe("rosterScope", () => {
  it("limits an association's staff to their own rosters", () => {
    expect(rosterScope({ associationId: "gha" })).toEqual({ associationId: "gha" });
  });
  it("lets a platform administrator see every roster", () => {
    expect(rosterScope({ associationId: null })).toEqual({});
    expect(rosterScope(undefined)).toEqual({});
  });
  it("stamps new rosters with the author's own association, ignoring what the request claims", () => {
    expect(rosterOwner({ associationId: "gha" }, "bha")).toBe("gha");
  });
  it("lets a platform administrator choose the owner", () => {
    expect(rosterOwner({ associationId: null }, " bha ")).toBe("bha");
    expect(rosterOwner({ associationId: null }, undefined)).toBeNull();
  });
});
