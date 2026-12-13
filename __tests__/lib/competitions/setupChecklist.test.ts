import { describe, it, expect } from "vitest";
import { buildChecklist, progressOf, type SetupFacts } from "@/lib/competitions/setupChecklist";

const empty: SetupFacts = { status: "draft", divisions: 0, teams: 0, teamsByDivision: {}, venuesWithPitches: 0, blockouts: 0, finalsQualifiers: 4, pointsWin: 3, pointsDraw: 1, pointsLoss: 0, needsOfficials: false, fixtures: 0, published: 0, withVenue: 0 };
const links = { associationId: "a 1", seasonCompetitionId: "sc1" };
const state = (f: SetupFacts, id: string) => buildChecklist(f, links).find((s) => s.id === id)!;

describe("setup checklist", () => {
  it("starts with divisions as the next step and counts only required steps", () => {
    const steps = buildChecklist(empty, links);
    const p = progressOf(steps);
    expect(p.next?.id).toBe("divisions");
    expect(p.ready).toBe(false);
    expect(p.total).toBe(steps.filter((s) => s.state !== "optional").length);
    expect(steps.find((s) => s.id === "blockouts")!.state).toBe("optional");
  });
  it("flags a division with fewer than two teams", () => {
    const s = state({ ...empty, divisions: 2, teams: 5, teamsByDivision: { a: 4, b: 1 } }, "teams");
    expect(s.state).toBe("todo");
    expect(s.detail).toMatch(/1 division has fewer than two/);
    expect(state({ ...empty, divisions: 2, teams: 8, teamsByDivision: { a: 4, b: 4 } }, "teams").state).toBe("done");
  });
  it("needs every fixture published, and says how many are not", () => {
    const f = { ...empty, fixtures: 20, published: 12, withVenue: 18 };
    expect(state(f, "publish")).toMatchObject({ state: "todo", action: "Publish" });
    expect(state(f, "publish").detail).toMatch(/8 fixtures not yet published/);
    expect(state(f, "draw").detail).toMatch(/2 have no venue/);
    expect(state({ ...f, published: 20 }, "publish").state).toBe("done");
  });
  it("is ready once everything required is done, and links carry the ids safely encoded", () => {
    const f: SetupFacts = { ...empty, status: "published", divisions: 1, teams: 6, teamsByDivision: { a: 6 }, venuesWithPitches: 1, fixtures: 30, published: 30, withVenue: 30 };
    const steps = buildChecklist(f, links);
    expect(progressOf(steps)).toMatchObject({ ready: true, next: null });
    expect(steps.find((s) => s.id === "teams")!.href).toBe("/admin/associations/a%201/division-teams?seasonCompetitionId=sc1");
    expect(steps.find((s) => s.id === "rules")!.detail).toMatch(/Top 4 play finals/);
  });
});
