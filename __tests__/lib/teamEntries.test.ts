import { describe, expect, it, vi } from "vitest";
import { writableDb, type Doc } from "../helpers/writableDb";

vi.mock("@/lib/finance/clubNotices", () => ({ notifyClub: vi.fn(async () => undefined) }));
vi.mock("@/lib/finance/fines", () => ({ notifyAssociation: vi.fn(async () => undefined) }));

import { cleanEntry, cleanWindow, decideEntry, submitEntry, windowOpen, withdrawEntry } from "@/lib/teamEntries";
import { notifyClub } from "@/lib/finance/clubNotices";

const NOW = new Date("2027-02-10T02:00:00Z");
const input = { teamId: "t1", divisionId: "d1", grade: "A", venue: "Oval", preferredTimes: "Sat am", unavailableDates: [], contactName: "Sam", contactEmail: "sam@x.com", contactPhone: "", feeAcknowledged: true as const };
const world = (over: Record<string, Doc[]> = {}): Record<string, Doc[]> => ({
  season_competitions: [{ seasonCompetitionId: "sc1", name: "Winter 2027", owningAssociationId: "bha", divisions: [{ divisionId: "d1", name: "Div 1" }, { divisionId: "d2", name: "Div 2" }] }],
  competition_entry_windows: [{ seasonCompetitionId: "sc1", associationId: "bha", status: "open", closesAt: "2027-03-01", entryFeeCents: 25000 }],
  teams: [{ teamId: "t1", clubId: "c1", name: "U12" }, { teamId: "t9", clubId: "c2", name: "Other" }],
  ...over,
});

describe("entry windows", () => {
  it("is open between the dates and closed outside them or when closed by hand", () => {
    expect(windowOpen({ status: "open", opensAt: "2027-02-01", closesAt: "2027-03-01" }, NOW).open).toBe(true);
    expect(windowOpen({ status: "open", opensAt: "2027-02-20" }, NOW).open).toBe(false);
    expect(windowOpen({ status: "open", closesAt: "2027-02-01" }, NOW).open).toBe(false);
    expect(windowOpen({ status: "closed" }, NOW).open).toBe(false);
    expect(windowOpen(null, NOW).open).toBe(false);
  });
  it("checks the window input", () => {
    expect(cleanWindow({ seasonCompetitionId: "sc1", entryFeeCents: 25000, closesAt: "2027-03-01" }).ok).toBe(true);
    expect(cleanWindow({ entryFeeCents: 1 }).ok).toBe(false);
    expect(cleanWindow({ seasonCompetitionId: "sc1", entryFeeCents: -5 }).ok).toBe(false);
    expect(cleanWindow({ seasonCompetitionId: "sc1", opensAt: "2027-03-02", closesAt: "2027-03-01" }).ok).toBe(false);
  });
});

describe("cleanEntry", () => {
  it("needs a team, division, contact name and the fee confirmed", () => {
    expect(cleanEntry({ teamId: "t1", divisionId: "d1", contactName: "Sam", feeAcknowledged: true }).ok).toBe(true);
    expect(cleanEntry({ divisionId: "d1", contactName: "Sam", feeAcknowledged: true }).ok).toBe(false);
    expect(cleanEntry({ teamId: "t1", contactName: "Sam", feeAcknowledged: true }).ok).toBe(false);
    expect(cleanEntry({ teamId: "t1", divisionId: "d1", feeAcknowledged: true }).ok).toBe(false);
    expect(cleanEntry({ teamId: "t1", divisionId: "d1", contactName: "Sam" }).ok).toBe(false);
    expect(cleanEntry({ teamId: "t1", divisionId: "d1", contactName: "Sam", contactEmail: "nope", feeAcknowledged: true }).ok).toBe(false);
  });
});

describe("submitEntry", () => {
  it("records an entry with the window's fee", async () => {
    const t = world();
    const r = await submitEntry(writableDb(t) as never, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW });
    expect(r.ok).toBe(true);
    expect(t.competition_team_entries[0]).toMatchObject({ clubId: "c1", teamId: "t1", status: "submitted", feeCents: 25000, associationId: "bha" });
  });
  it("refuses another club's team, an unknown division, a second entry and a closed window", async () => {
    const t = world();
    const db = writableDb(t) as never;
    expect((await submitEntry(db, { clubId: "c1", seasonCompetitionId: "sc1", input: { ...input, teamId: "t9" }, by: "u", now: NOW }) as { ok: false }).ok).toBe(false);
    expect((await submitEntry(db, { clubId: "c1", seasonCompetitionId: "sc1", input: { ...input, divisionId: "zz" }, by: "u", now: NOW }) as { ok: false }).ok).toBe(false);
    expect((await submitEntry(db, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW })).ok).toBe(true);
    const again = await submitEntry(db, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW });
    expect(again.ok).toBe(false);
    const closed = world({ competition_entry_windows: [{ seasonCompetitionId: "sc1", associationId: "bha", status: "closed" }] });
    expect((await submitEntry(writableDb(closed) as never, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW })).ok).toBe(false);
  });
});

describe("decideEntry", () => {
  const entered = async () => {
    const t = world();
    const db = writableDb(t) as never;
    const r = await submitEntry(db, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW });
    return { t, db, entryId: (r as { entryId: string }).entryId };
  };
  it("approving places the team, invoices the club once and tells it", async () => {
    const { t, db, entryId } = await entered();
    const r = await decideEntry(db, { associationId: "bha", entryId, decision: "approve", divisionId: "d2", by: "admin", now: NOW });
    expect(r).toMatchObject({ ok: true, status: "approved" });
    expect(t.teams.find((x) => x.teamId === "t1")).toMatchObject({ seasonCompetitionId: "sc1", competitionDivisionId: "d2" });
    expect(t.association_invoices).toHaveLength(1);
    expect(t.association_invoices[0]).toMatchObject({ kind: "competition-entry", billedClubId: "c1", amountCents: 25000, status: "issued" });
    expect(t.finance_entries).toHaveLength(2);
    expect(notifyClub).toHaveBeenCalled();
    const again = await decideEntry(db, { associationId: "bha", entryId, decision: "approve", by: "admin", now: NOW });
    expect(again.ok).toBe(true);
    expect(t.association_invoices).toHaveLength(1);
  });
  it("declining and waitlisting need a reason, and an approved entry can't be declined", async () => {
    const { db, entryId } = await entered();
    expect((await decideEntry(db, { associationId: "bha", entryId, decision: "decline", by: "a" })).ok).toBe(false);
    expect(await decideEntry(db, { associationId: "bha", entryId, decision: "waitlist", note: "Division full", by: "a", now: NOW })).toMatchObject({ ok: true, status: "waitlisted" });
    await decideEntry(db, { associationId: "bha", entryId, decision: "approve", by: "a", now: NOW });
    expect((await decideEntry(db, { associationId: "bha", entryId, decision: "decline", note: "No", by: "a" })).ok).toBe(false);
  });
  it("keeps one association out of another's entries, and charges nothing when the fee is zero", async () => {
    const { db, entryId } = await entered();
    expect((await decideEntry(db, { associationId: "other", entryId, decision: "approve", by: "a" }) as { status: number }).status).toBe(404);
    const t = world({ competition_entry_windows: [{ seasonCompetitionId: "sc1", associationId: "bha", status: "open", entryFeeCents: 0 }] });
    const db2 = writableDb(t) as never;
    const s = await submitEntry(db2, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW });
    await decideEntry(db2, { associationId: "bha", entryId: (s as { entryId: string }).entryId, decision: "approve", by: "a", now: NOW });
    expect(t.association_invoices ?? []).toHaveLength(0);
  });
});

describe("withdrawEntry", () => {
  it("lets a club take back an undecided entry but not an approved one", async () => {
    const t = world();
    const db = writableDb(t) as never;
    const a = await submitEntry(db, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW }) as { entryId: string };
    expect((await withdrawEntry(db, { clubId: "c2", entryId: a.entryId })).ok).toBe(false);
    await decideEntry(db, { associationId: "bha", entryId: a.entryId, decision: "approve", by: "a", now: NOW });
    expect(await withdrawEntry(db, { clubId: "c1", entryId: a.entryId })).toMatchObject({ ok: false, status: 409 });
    const b = await submitEntry(db, { clubId: "c1", seasonCompetitionId: "sc1", input: { ...input, teamId: "t1" }, by: "u", now: NOW });
    expect(b.ok).toBe(false);
  });
});

describe("bulk decisions", () => {
  it("deciding several entries one by one keeps going past a failure", async () => {
    const db = writableDb(world());
    const a = await submitEntry(db as never, { clubId: "c1", seasonCompetitionId: "sc1", input, by: "u", now: NOW });
    expect(a.ok).toBe(true);
    const ids = [a.ok ? a.entryId : "", "missing"];
    const out = [];
    for (const entryId of ids) out.push(await decideEntry(db as never, { associationId: "bha", entryId, decision: "approve", by: "u", now: NOW }));
    expect(out.map((r) => r.ok)).toEqual([true, false]);
  });
});

describe("waitlist position", () => {
  it("counts per competition and division, earliest waitlisted first", async () => {
    const { waitlistPositions } = await import("@/lib/teamEntries");
    const p = waitlistPositions([
      { entryId: "a", seasonCompetitionId: "s", divisionId: "d1", status: "waitlisted", decidedAt: "2027-02-02" },
      { entryId: "b", seasonCompetitionId: "s", divisionId: "d1", status: "waitlisted", decidedAt: "2027-02-01" },
      { entryId: "c", seasonCompetitionId: "s", divisionId: "d2", status: "waitlisted", decidedAt: "2027-02-03" },
      { entryId: "d", seasonCompetitionId: "s", divisionId: "d1", status: "approved", decidedAt: "2027-02-01" },
    ]);
    expect([p.get("b"), p.get("a"), p.get("c"), p.get("d")]).toEqual([1, 2, 1, undefined]);
  });
});
