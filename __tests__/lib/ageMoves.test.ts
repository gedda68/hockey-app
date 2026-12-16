import { describe, expect, it } from "vitest";
import { ageGroupFromName, groupLadder, planAgeMove } from "@/lib/season/ageMoves";

describe("age moves", () => {
  it("reads age groups from names", () => {
    expect(ageGroupFromName("Commercial U14 Boys")).toBe("Under 14");
    expect(ageGroupFromName("x", "Under-16 Girls")).toBe("Under 16");
    expect(ageGroupFromName("Division 1", "Open Men")).toBe("Open");
    expect(ageGroupFromName("Masters 40 Men")).toBe("Masters 40");
    expect(ageGroupFromName("Division 1")).toBeNull();
  });
  it("orders the ladder, with Open last", () => {
    expect(groupLadder(["Open", "Under 16", "Under 12", "Masters 40", "Under 14"])).toEqual(["Under 12", "Under 14", "Under 16", "Open"]);
    expect(groupLadder(["Under 14"])).toEqual(["Under 14"]);
  });
  const ladder = ["Under 12", "Under 14", "Under 16", "Open"];
  it("keeps a player who is still eligible", () => {
    expect(planAgeMove("2013-05-01", "Under 14", 2027, ladder)).toMatchObject({ kind: "stays", toGroup: "Under 14", age: 14 });
  });
  it("moves a player up to the next group they fit", () => {
    expect(planAgeMove("2011-05-01", "Under 14", 2027, ladder)).toMatchObject({ kind: "moves", toGroup: "Under 16", age: 16 });
    expect(planAgeMove("2009-05-01", "Under 16", 2027, ladder)).toMatchObject({ kind: "moves", toGroup: "Open", age: 18 });
  });
  it("flags players who fit nowhere, are too young, or have no date", () => {
    expect(planAgeMove("2011-05-01", "Under 14", 2027, ["Under 12", "Under 14"])).toMatchObject({ kind: "ages-out" });
    expect(planAgeMove("2018-05-01", "Under 14", 2027, ladder)).toMatchObject({ kind: "too-young" });
    expect(planAgeMove(undefined, "Under 14", 2027, ladder).kind).toBe("no-date");
  });
  it("leaves Open and Masters alone", () => {
    expect(planAgeMove("1980-01-01", "Open", 2027, ladder).kind).toBe("not-covered");
    expect(planAgeMove("1980-01-01", "Masters 40", 2027, ladder).kind).toBe("not-covered");
  });
});
