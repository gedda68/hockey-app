import { describe, it, expect } from "vitest";
import { coveringExemption, markProblem, summarise, validateEvent, type SelEvent } from "@/lib/selection/events";

const NOW = new Date("2026-12-10T12:00:00Z");
const ev = (o: Partial<SelEvent> = {}): SelEvent => ({ eventId: "e1", windowId: "w", kind: "trial", title: "Trial 1", startsAt: "2026-12-05T00:00:00Z", endsAt: "2026-12-05T03:00:00Z", compulsory: true, status: "scheduled", attendance: [], createdBy: "u", createdAt: "", updatedAt: "", ...o });
const mark = (nominationId: string, status: "present" | "late" | "absent" | "excused") => ({ nominationId, memberId: nominationId, status, by: "u", at: "" });

describe("validateEvent", () => {
  it("needs title, kind and sensible times", () => {
    expect(validateEvent({}).length).toBeGreaterThan(2);
    expect(validateEvent({ title: "t", kind: "trial", startsAt: "2026-12-05T00:00:00Z", endsAt: "2026-12-05T03:00:00Z" })).toEqual([]);
    expect(validateEvent({ title: "t", kind: "trial", startsAt: "2026-12-05T03:00:00Z", endsAt: "2026-12-05T00:00:00Z" })[0]).toMatch(/after/);
    expect(validateEvent({ title: "t", kind: "party", startsAt: "2026-12-05T00:00:00Z", endsAt: "2026-12-05T03:00:00Z" })[0]).toMatch(/trial/);
  });
});

describe("coveringExemption", () => {
  const x = { exemptionId: "x1", memberId: "m", from: "2026-12-04", to: "2026-12-05", status: "approved", covers: "attendance" };
  it("matches an approved attendance exemption on the day", () => {
    expect(coveringExemption([x], "m", "2026-12-05T00:00:00Z", "2026-12-05T03:00:00Z")?.exemptionId).toBe("x1");
  });
  it("ignores other people, other dates, declined and accreditation ones", () => {
    expect(coveringExemption([x], "other", "2026-12-05T00:00:00Z", "2026-12-05T03:00:00Z")).toBeUndefined();
    expect(coveringExemption([x], "m", "2026-12-08T00:00:00Z", "2026-12-08T03:00:00Z")).toBeUndefined();
    expect(coveringExemption([{ ...x, status: "declined" }], "m", "2026-12-05T00:00:00Z", "2026-12-05T03:00:00Z")).toBeUndefined();
    expect(coveringExemption([{ ...x, covers: "accreditation" }], "m", "2026-12-05T00:00:00Z", "2026-12-05T03:00:00Z")).toBeUndefined();
  });
});

describe("markProblem", () => {
  it("won't mark before the session or when cancelled", () => {
    expect(markProblem(ev({ startsAt: "2027-01-01T00:00:00Z" }), { nominationId: "n", status: "present" }, undefined, NOW)).toMatch(/started/);
    expect(markProblem(ev({ status: "cancelled" }), { nominationId: "n", status: "present" }, undefined, NOW)).toMatch(/cancelled/);
  });
  it("excused needs an exemption or a real note", () => {
    expect(markProblem(ev(), { nominationId: "n", status: "excused" }, undefined, NOW)).toMatch(/Excused/);
    expect(markProblem(ev(), { nominationId: "n", status: "excused", note: "Family emergency, spoke to manager" }, undefined, NOW)).toBeNull();
    expect(markProblem(ev(), { nominationId: "n", status: "excused" }, { exemptionId: "x" } as never, NOW)).toBeNull();
    expect(markProblem(ev(), { nominationId: "n", status: "maybe" }, undefined, NOW)).toMatch(/Choose/);
  });
});

describe("summarise", () => {
  it("counts attendance and flags unexcused compulsory misses", () => {
    const events = [
      ev({ eventId: "a", attendance: [mark("n1", "present"), mark("n2", "absent"), mark("n3", "excused")] }),
      ev({ eventId: "b", compulsory: false, attendance: [mark("n1", "late"), mark("n2", "absent")] }),
      ev({ eventId: "c", status: "cancelled", attendance: [] }),
      ev({ eventId: "d", startsAt: "2027-02-01T00:00:00Z", endsAt: "2027-02-01T03:00:00Z" }),
    ];
    const [n1, n2, n3] = summarise(["n1", "n2", "n3"], events, NOW);
    expect(n1).toMatchObject({ held: 2, attended: 2, late: 1, concern: false });
    expect(n2).toMatchObject({ missed: 2, missedCompulsory: 1, concern: true });
    expect(n3).toMatchObject({ excused: 1, unmarked: 1, concern: false });
  });
});
