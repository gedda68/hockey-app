import { describe, expect, it, vi } from "vitest";

const notify = vi.fn(async () => undefined);
vi.mock("@/lib/exemptions/notify", () => ({ notifyMember: (...a: unknown[]) => (notify as (...x: unknown[]) => unknown)(...a) }));
vi.mock("@/lib/email/client", () => ({ APP_URL: "https://x.test", sendEmail: vi.fn(async () => ({ success: true })) }));
vi.mock("@/lib/officiating/coordinators", () => ({ coordinatorEmails: async () => ["a@x.test"], coordinatorMemberIds: async () => ["MBR-1", "MBR-2"] }));
import { keenEmail, notifyTechnicalKeen, shouldNotify } from "@/lib/officiating/technicalKeenNotice";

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
  it("also rings the in-app bell for each coordinator, linking to the competition panel", async () => {
    const db = { collection: () => ({ findOne: async () => ({ personalInfo: { firstName: "Sam", lastName: "Lee" } }) }) } as never;
    const sent = await notifyTechnicalKeen(db, { memberId: "MBR-9", associationId: "bha", seasonCompetitionId: "sc1", competitionName: "BHL 2027", roleLabel: "Scorer", open: 1 });
    expect(sent).toBe(1);
    expect(notify).toHaveBeenCalledTimes(2);
    expect(notify.mock.calls.map((c) => (c as unknown[])[1])).toEqual(["MBR-1", "MBR-2"]);
    expect((notify.mock.calls[0] as unknown[])[2]).toMatchObject({ link: "/admin/associations/bha/competition-panel/sc1", type: "technical-keen" });
  });
});
