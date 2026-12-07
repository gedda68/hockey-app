import { describe, expect, it } from "vitest";
import { cleanSharing, describeSharing, legacyPropagation, sharedDownConditions, sharingOf } from "@/lib/sharing/reach";

describe("sharing", () => {
  it("reads new and older settings", () => {
    expect(sharingOf({ sharing: { clubs: true } })).toEqual({ childAssociations: false, clubs: true });
    expect(sharingOf({ calendarPropagation: "global" })).toEqual({ childAssociations: true, clubs: true });
    expect(sharingOf({ calendarPropagation: "association" })).toEqual({ childAssociations: false, clubs: true });
    expect(sharingOf({})).toEqual({ childAssociations: false, clubs: false });
  });
  it("only an association can share", () => {
    expect(cleanSharing("club", { clubs: true })).toEqual({ childAssociations: false, clubs: false });
    expect(cleanSharing("association", { clubs: true, childAssociations: "yes" })).toEqual({ childAssociations: false, clubs: true });
  });
  it("describes and maps to the older setting", () => {
    expect(describeSharing({ childAssociations: true, clubs: true })).toMatch(/Global/);
    expect(legacyPropagation({ childAssociations: true, clubs: false })).toBe("none");
  });
  it("clubs and associations are separate conditions", () => {
    const f = { type: "scopeType", id: "scopeId" };
    expect(sharedDownConditions(["a"], "club", f)[0]).toMatchObject({ "sharing.clubs": true, scopeType: "association" });
    expect(sharedDownConditions(["a"], "association", f)[0]).toMatchObject({ "sharing.childAssociations": true });
    expect(sharedDownConditions([], "club", f)).toEqual([]);
  });
});
