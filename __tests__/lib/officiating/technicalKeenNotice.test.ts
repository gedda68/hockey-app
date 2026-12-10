import { describe, expect, it } from "vitest";
import { keenEmail, shouldNotify } from "@/lib/officiating/technicalKeenNotice";

describe("technical keen notice", () => {
  it("tells coordinators the first time, and again after a withdrawal, but not twice in a row", () => {
    expect(shouldNotify(null)).toBe(true);
    expect(shouldNotify({ withdrawnAt: null })).toBe(false);
    expect(shouldNotify({ withdrawnAt: "2027-03-01T00:00:00Z" })).toBe(true);
  });
  it("writes a plain email naming the person, role, competition and places left", () => {
    const m = keenEmail({ official: "Sam <b>Lee</b>", roleLabel: "Scorer", competitionName: "BHL 2027", open: 2, seasonCompetitionId: "sc1", associationId: "bha" });
    expect(m.subject).toBe("Sam <b>Lee</b> can do Scorer: BHL 2027");
    expect(m.text).toContain("2 places still to fill");
    expect(m.html).not.toContain("<b>Lee</b>");
    expect(m.html).toContain("/admin/associations/bha/competition-panel/sc1");
    expect(keenEmail({ official: "A", roleLabel: "R", competitionName: "C", open: 1, seasonCompetitionId: "s", associationId: "a" }).text).toContain("1 place still");
  });
});
