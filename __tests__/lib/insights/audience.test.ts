import { describe, expect, it } from "vitest";
import { audienceOf, roleMayOpen, whoCanSee, DEFAULT_AUDIENCE, ADMIN_ROLES } from "@/lib/insights/audience";
import { KINDS } from "@/lib/insights/server";

describe("report audiences", () => {
  it("lets administrators and committee open every report", () => {
    for (const k of KINDS) for (const r of ADMIN_ROLES) expect(roleMayOpen(k, [r])).toBe(true);
  });
  it("only lists real report kinds", () => {
    for (const k of Object.keys(DEFAULT_AUDIENCE)) expect((KINDS as readonly string[]).includes(k)).toBe(true);
  });
  it("keeps safety to administrators and committee", () => {
    expect(roleMayOpen("safety", ["coach"])).toBe(false);
    expect(roleMayOpen("safety", ["registrar", "coach"])).toBe(false);
    expect(roleMayOpen("safety", ["club-committee"])).toBe(true);
  });
  it("opens selection fairness to selectors", () => {
    expect(roleMayOpen("fairness", ["assoc-selector"])).toBe(true);
    expect(roleMayOpen("fairness", ["coach"])).toBe(false);
  });
  it("a saved override replaces the default", () => {
    expect(roleMayOpen("safety", ["coach"], { safety: ["coach"] })).toBe(true);
    expect(audienceOf("safety", { safety: [] })).toEqual([...ADMIN_ROLES]);
  });
  it("describes the audience in plain words", () => {
    expect(whoCanSee("safety", false)).toMatch(/administrators, committee members/);
    expect(whoCanSee("privacyclock", false)).toMatch(/Club registrar/);
    expect(whoCanSee("sales", true)).toMatch(/finance access/);
  });
});
