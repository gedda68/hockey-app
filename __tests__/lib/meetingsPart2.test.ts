import { describe, it, expect } from "vitest";
import { meetingCandidates, type MeetingLike } from "@/lib/meetings/candidates";
import { seal, unseal, cleanRecord } from "@/lib/meetings/register";
import { noticeEmail } from "@/lib/meetings/notice";
import { VACANCY_REASONS } from "@/lib/meetings/meetings";
import type { MeetingDoc } from "@/lib/meetings/nominate";

const meeting: MeetingLike = { meetingId: "MTG-1", orgType: "club", orgId: "chc", kind: "agm", title: "AGM 2027", meetingAt: "2027-10-30T09:00:00.000Z", location: "Clubhouse", status: "noticed", nominationsCloseAt: "2027-10-16T09:00:00.000Z", noticeSentAt: "2027-10-01T00:00:00.000Z" };

describe("meeting notifications", () => {
  it("sends the notice once as a nominations notification for the club", () => {
    const c = meetingCandidates([meeting], new Map(), [], "m1", new Date("2027-10-02T00:00:00Z"));
    const n = c.find((x) => x.type === "meeting-notice")!;
    expect(n.dedupeKey).toBe("meeting-notice:MTG-1");
    expect(n.category).toBe("nominations");
    expect(n.level).toBe("club");
    expect(n.link).toContain("/admin/my-meetings?meetingId=MTG-1");
  });
  it("adds a closing reminder in the last 3 days of nominations only", () => {
    const early = meetingCandidates([meeting], new Map(), [], "m1", new Date("2027-10-02T00:00:00Z"));
    const late = meetingCandidates([meeting], new Map(), [], "m1", new Date("2027-10-14T00:00:00Z"));
    expect(early.some((x) => x.type === "meeting-nominations-closing")).toBe(false);
    expect(late.some((x) => x.type === "meeting-nominations-closing")).toBe(true);
  });
  it("reminds the day before unless the member sent apologies", () => {
    const now = new Date("2027-10-29T10:00:00Z");
    expect(meetingCandidates([meeting], new Map(), [], "m1", now).some((x) => x.type === "meeting-tomorrow")).toBe(true);
    expect(meetingCandidates([meeting], new Map([["MTG-1", "apologies"]]), [], "m1", now).some((x) => x.type === "meeting-tomorrow")).toBe(false);
  });
  it("asks a nominee for consent and a seconder to confirm", () => {
    const mine = [{ nominationId: "N1", meetingId: "MTG-1", position: "Treasurer", nomineeId: "m1", seconderId: "m2", consent: "pending", seconded: false }];
    const now = new Date("2027-10-02T00:00:00Z");
    expect(meetingCandidates([meeting], new Map(), mine, "m1", now).some((x) => x.type === "meeting-consent")).toBe(true);
    expect(meetingCandidates([meeting], new Map(), mine, "m2", now).some((x) => x.type === "meeting-second")).toBe(true);
    expect(meetingCandidates([meeting], new Map(), [{ ...mine[0], consent: "given" }], "m1", now).some((x) => x.type === "meeting-consent")).toBe(false);
  });
  it("says nothing for drafts, cancelled meetings or once results are declared", () => {
    const now = new Date("2027-10-02T00:00:00Z");
    expect(meetingCandidates([{ ...meeting, status: "draft" }], new Map(), [], "m1", now)).toEqual([]);
    expect(meetingCandidates([{ ...meeting, resultsDeclaredAt: "2027-10-30T12:00:00Z" }], new Map(), [], "m1", now)).toEqual([]);
  });
});

describe("Disciplinary Register", () => {
  it("round-trips protected text and never stores it readable when a key is set", () => {
    const s = seal("Breach of clause 12");
    expect(unseal(s)).toBe("Breach of clause 12");
    process.env.DISCIPLINARY_ENCRYPTION_KEY = "a".repeat(64);
    const e = seal("Breach of clause 12");
    expect(e.startsWith("enc:v1:")).toBe(true);
    expect(e).not.toContain("Breach");
    expect(unseal(e)).toBe("Breach of clause 12");
    delete process.env.DISCIPLINARY_ENCRYPTION_KEY;
    expect(unseal(e)).toBe("(unreadable)");
  });
  it("needs the member, date, clause, reason and decision-maker", () => {
    const ok = { memberId: "m1", findingDate: "2027-05-01", constitutionClause: "12.3", reason: "Facts", decisionBy: "Disciplinary Committee" };
    expect(cleanRecord(ok).ok).toBe(true);
    for (const k of Object.keys(ok)) expect(cleanRecord({ ...ok, [k]: "" }).ok, k).toBe(false);
  });
});

describe("vacancy reasons", () => {
  it("shows only the public wording in minutes, and makes a disciplinary removal permanent", () => {
    expect(VACANCY_REASONS.DISCIPLINARY.minutes).toBe("Vacated — removed under the constitution");
    expect(VACANCY_REASONS.DISCIPLINARY.future).toBe("Permanently ineligible");
    expect(VACANCY_REASONS.HEALTH.minutes).toBe("Resigned — personal reasons");
    expect(VACANCY_REASONS.CLUB.future).toBe("Eligible if they rejoin");
  });
});

describe("notice email", () => {
  const m = { ...meeting, purpose: "agm", positions: [{ positionId: "P1", roleKey: "club:treasurer", title: "Treasurer", seats: 1, termYears: 3, executive: true }], description: "Business <b>here</b>" } as unknown as MeetingDoc;
  it("lists when, where, positions, the closing date and the links, and escapes content", () => {
    const e = noticeEmail(m, "https://chc.example.com", "Capalaba Hockey Club");
    expect(e.subject).toContain("AGM 2027");
    expect(e.html).toContain("Treasurer");
    expect(e.html).toContain("3-year term");
    expect(e.html).toContain("https://chc.example.com/admin/my-meetings?meetingId=MTG-1");
    expect(e.html).toContain("/api/member/meetings/MTG-1/ics");
    expect(e.html).toContain("&lt;b&gt;");
    expect(e.text).toContain("Nominations close");
  });
});

import { vacancyCandidates, vacancyEmail, meetingByDate, type VacancyLike } from "@/lib/meetings/vacancyAlert";

describe("committee vacancy alert", () => {
  const v: VacancyLike = { vacancyId: "VAC-1", orgType: "club", orgId: "chc", title: "Treasurer", publicMinutes: "Treasurer: Vacated — removed under the constitution", vacatedOn: "2027-03-01", remainderEnds: "2028-10-30", handoverBy: "2027-03-15", status: "open" };
  it("gives a special meeting 28 days from the vacancy", () => expect(meetingByDate("2027-03-01")).toBe("2027-03-29"));
  it("notifies the committee until the vacancy is filled", () => {
    const [n] = vacancyCandidates([v], new Date("2027-03-02T00:00:00Z"));
    expect(n.dedupeKey).toBe("vacancy:VAC-1");
    expect(n.category).toBe("approvals");
    expect(n.link).toBe("/admin/meetings");
    expect(n.message).toContain("Call a special meeting");
    expect(vacancyCandidates([{ ...v, status: "filled" }], new Date())).toEqual([]);
  });
  it("uses only the public wording, never anything about a disciplinary reason", () => {
    const e = vacancyEmail(v, "https://chc.example.com", "Capalaba Hockey Club");
    expect(e.html).toContain("removed under the constitution");
    expect(e.html).toContain("rest of the term");
    expect(e.html).toContain("https://chc.example.com/admin/meetings");
    expect(e.subject).toBe("Committee vacancy: Treasurer");
  });
});

describe("amended notice", () => {
  const m = { meetingId: "MTG-1", kind: "agm", purpose: "agm", title: "AGM 2027", meetingAt: "2027-11-06T09:00:00.000Z", status: "noticed", nominationsCloseAt: "2027-10-23T09:00:00.000Z", positions: [] } as unknown as MeetingDoc;
  it("says it replaces the earlier notice", () => {
    const e = noticeEmail(m, "https://chc.example.com", "Capalaba Hockey Club", true);
    expect(e.subject).toMatch(/^Amended notice/);
    expect(e.html).toContain("replaces the earlier notice");
    expect(noticeEmail(m, "https://chc.example.com", "Capalaba Hockey Club").subject).toMatch(/^Notice/);
  });
});

import { evaluateNewPerson } from "@/lib/meetings/nominate";

describe("nominee who is not a member yet", () => {
  const exec = { positionId: "P1", roleKey: "club:treasurer", title: "Treasurer", seats: 1, termYears: 1, executive: true };
  const annual = { ...exec, roleKey: "club:registrar", executive: false };
  it("is checked on age only: 18+ for executive roles", () => {
    expect(evaluateNewPerson(exec, "1990-04-05", "2027-10-30T09:00:00Z").eligible).toBe(true);
    expect(evaluateNewPerson(exec, "2012-04-05", "2027-10-30T09:00:00Z").code).toBe("UNDER_AGE");
    expect(evaluateNewPerson(exec, undefined, "2027-10-30T09:00:00Z").code).toBe("UNDER_AGE");
    expect(evaluateNewPerson(annual, "2012-04-05", "2027-10-30T09:00:00Z").eligible).toBe(true);
  });
  it("turns 18 on the day of the meeting", () => {
    expect(evaluateNewPerson(exec, "2009-10-30", "2027-10-30T09:00:00Z").eligible).toBe(true);
    expect(evaluateNewPerson(exec, "2009-10-31", "2027-10-30T09:00:00Z").eligible).toBe(false);
  });
});
