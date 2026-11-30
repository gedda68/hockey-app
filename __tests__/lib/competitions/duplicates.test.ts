import { describe, it, expect } from "vitest";
import { firstDuplicateName, looksLikeId, nameExists, nameKey } from "@/lib/competitions/duplicates";
import { blockingClashes, cleanOverrideReason } from "@/lib/competitions/publishing";
import { owningOrg } from "@/lib/audit/auditedRoute";
import { onlyAccessibleClubs } from "@/lib/nominations/listScope";

describe("duplicate names", () => {
  it("matches names that differ only by case, spacing or punctuation", () => {
    expect(nameKey("  Premier  League. ")).toBe("premier league");
    expect(nameExists("PREMIER league", ["Premier League", "Div 2"])).toBe(true);
    expect(nameExists("Premier League 2", ["Premier League"])).toBe(false);
  });
  it("finds a repeated division and ignores blanks", () => {
    expect(firstDuplicateName(["Div 1", "Div 2", "div 1"])).toBe("div 1");
    expect(firstDuplicateName(["", "", "A"])).toBeNull();
  });
  it("spots names that are really ids", () => {
    expect(looksLikeId("comp-1700000000000-ab12")).toBe(true);
    expect(looksLikeId("507f1f77bcf86cd799439011")).toBe(true);
    expect(looksLikeId("Premier League")).toBe(false);
  });
});

describe("publish gate", () => {
  const clashes = [
    { severity: "block", fixtureIds: ["a", "b"] },
    { severity: "warn", fixtureIds: ["a"] },
    { severity: "block", fixtureIds: ["z"] },
  ];
  it("only blocks on block-severity clashes", () => {
    expect(blockingClashes(clashes)).toHaveLength(2);
  });
  it("limits to the round being published", () => {
    expect(blockingClashes(clashes, new Set(["a"]))).toHaveLength(1);
    expect(blockingClashes(clashes, new Set(["q"]))).toHaveLength(0);
  });
  it("needs a real reason to override", () => {
    expect(cleanOverrideReason("short")).toBeNull();
    expect(cleanOverrideReason(undefined)).toBeNull();
    expect(cleanOverrideReason("  Pitch swap agreed with both clubs  ")).toBe("Pitch swap agreed with both clubs");
  });
});

describe("owningOrg", () => {
  it("prefers the route, then body, then query", () => {
    expect(owningOrg({ clubId: "c1" }, { clubId: "c2" }, new URLSearchParams())).toEqual({ clubId: "c1" });
    expect(owningOrg({}, { clubId: "c2", owningAssociationId: "a1" }, new URLSearchParams())).toEqual({ clubId: "c2", associationId: "a1" });
    expect(owningOrg({}, null, new URLSearchParams("associationId=a9"))).toEqual({ associationId: "a9" });
  });
  it("ignores odd values and non-objects", () => {
    expect(owningOrg({}, { clubId: { $ne: 1 } }, new URLSearchParams())).toEqual({});
    expect(owningOrg({}, [1], new URLSearchParams("clubId=a b"))).toEqual({});
  });
});

describe("onlyAccessibleClubs", () => {
  it("keeps rows for clubs the caller may see, asking once per club", async () => {
    let calls = 0;
    const rows = [{ clubId: "a", n: 1 }, { clubId: "b", n: 2 }, { clubId: "a", n: 3 }, { n: 4 }];
    const out = await onlyAccessibleClubs(rows, async (id) => { calls++; return id === "a"; });
    expect(out.map((r) => r.n)).toEqual([1, 3]);
    expect(calls).toBe(2);
  });
  it("treats a failed check as no access", async () => {
    const out = await onlyAccessibleClubs([{ clubId: "a" }], async () => { throw new Error("db"); });
    expect(out).toEqual([]);
  });
});
