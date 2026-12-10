import { describe, it, expect } from "vitest";
import { forfeitsForSquad, fineIssuer, squadShort, lateWithdrawalFineCents, playerChangeVerdict, playersDueDate, daysUntilStart, mergeEntryRules } from "@/lib/tournaments/tournamentEntryRules";
import { forfeitScores } from "@/lib/competitions/suspensions";
import { nominationRows } from "@/lib/tournaments/nominations";
import { associationNoticeCandidates, teamSquadCandidates, tournamentComplianceCandidates } from "@/lib/notifications/candidates";

const rules = mergeEntryRules(undefined, { lateWithdrawalDays: 7, lateWithdrawalFineCents: 50000, playersDueDaysBefore: 4 });

describe("late withdrawal", () => {
  it("fines a withdrawal within a week of the start, not before", () => {
    expect(daysUntilStart("2026-07-20", "2026-07-13")).toBe(7);
    expect(lateWithdrawalFineCents(rules, "2026-07-20", "2026-07-13")).toBe(50000);
    expect(lateWithdrawalFineCents(rules, "2026-07-20", "2026-07-12")).toBe(0);
  });
  it("is off when no fine is set", () => {
    expect(lateWithdrawalFineCents(mergeEntryRules(undefined, {}), "2026-07-20", "2026-07-19")).toBe(0);
  });
});

describe("player list", () => {
  it("is due four days before the start", () => {
    expect(playersDueDate("2026-07-20", 4)).toBe("2026-07-16");
  });
  it("lets players be named freely until then, then only with a reason, and not after the start", () => {
    expect(playerChangeVerdict(rules, "2026-07-20", "2026-07-10")).toEqual({ ok: true, needsReason: false });
    expect(playerChangeVerdict(rules, "2026-07-20", "2026-07-16")).toEqual({ ok: true, needsReason: false });
    expect(playerChangeVerdict(rules, "2026-07-20", "2026-07-17")).toEqual({ ok: true, needsReason: true });
    expect(playerChangeVerdict(rules, "2026-07-20", "2026-07-20")).toEqual({ ok: true, needsReason: true });
    expect(playerChangeVerdict(rules, "2026-07-20", "2026-07-21").ok).toBe(false);
  });
  it("can lock the list after the due date", () => {
    expect(playerChangeVerdict({ ...rules, allowPlayerChanges: false }, "2026-07-20", "2026-07-18").ok).toBe(false);
  });
});

describe("forfeit goals", () => {
  it("records the goals the forfeiting team concedes", () => {
    expect(forfeitScores("home", "home", 5)).toEqual({ homeScore: 0, awayScore: 5 });
    expect(forfeitScores("away", "home", 3)).toEqual({ homeScore: 3, awayScore: 0 });
    expect(forfeitScores("away", "home", undefined)).toBeNull();
  });
});

describe("nominations", () => {
  it("finds associations short of teams and teams with no players", () => {
    const rows = nominationRows(2, [{ associationId: "a", name: "A" }, { associationId: "b", name: "B" }], [
      { entryId: "1", teamName: "A1", associationId: "a", players: 12 },
      { entryId: "2", teamName: "A2", associationId: "a", players: 0 },
      { entryId: "3", teamName: "B1", associationId: "b", players: 0 },
    ]);
    expect(rows.map((r) => [r.associationId, r.short, r.teamsShort.length])).toEqual([["a", 0, 1], ["b", 1, 1]]);
  });
});

describe("notifications", () => {
  const now = new Date("2026-07-10T00:00:00Z");
  it("tells an association to nominate teams, and to name players once overdue", () => {
    const c = tournamentComplianceCandidates([{ tournamentId: "t", title: "State Champs", startDate: "2026-07-20", short: 1, required: 2, teamsShort: [{ teamName: "A2", needed: 3 }], playersRequired: 11, playersDueBy: "2026-07-16", playersOverdue: false }], now);
    expect(c.map((x) => x.type)).toEqual(["tournament_teams_needed"]);
    const late = tournamentComplianceCandidates([{ tournamentId: "t", title: "State Champs", startDate: "2026-07-20", short: 0, required: 2, teamsShort: [{ teamName: "A2", needed: 3 }], playersRequired: 11, playersDueBy: "2026-07-16", playersOverdue: true }], now);
    expect(late.map((x) => x.type)).toEqual(["tournament_players_needed"]);
  });
  it("shows a fine notice for 30 days", () => {
    const row = { noticeId: "n1", title: "Fine of $500.00", message: "Late withdrawal", link: "/x", createdAt: "2026-07-01T00:00:00Z" };
    expect(associationNoticeCandidates([row], now)).toHaveLength(1);
    expect(associationNoticeCandidates([row], new Date("2026-09-01T00:00:00Z"))).toHaveLength(0);
  });
});

describe("full squad, social tournaments and who fines", () => {
  const field = mergeEntryRules(undefined, { playersRequired: 11 });
  const indoor = mergeEntryRules(undefined, { playersRequired: 6 });
  it("needs 11 for field hockey and 6 for indoor", () => {
    expect(squadShort(field, 9)).toBe(2);
    expect(squadShort(indoor, 6)).toBe(0);
    expect(squadShort(indoor, 4)).toBe(2);
  });
  it("relaxes the rules for a social tournament", () => {
    const social = mergeEntryRules(undefined, { social: true, lateWithdrawalFineCents: 50000, lateWithdrawalDays: 7 });
    expect(squadShort(social, 0)).toBe(0);
    expect(lateWithdrawalFineCents(social, "2026-07-20", "2026-07-19")).toBe(0);
    expect(playerChangeVerdict(social, "2026-07-20", "2026-07-19")).toEqual({ ok: true, needsReason: false });
  });
  it("is invoiced by the parent body named in setup, else the tournament's own association", () => {
    expect(fineIssuer({ brandingAssociationId: "gha", hostId: "gha", hostType: "association" }, { fineIssuerAssociationId: "hockey-qld" })).toBe("hockey-qld");
    expect(fineIssuer({ brandingAssociationId: "hockey-qld", hostId: "club-x", hostType: "club" }, { fineIssuerAssociationId: "" })).toBe("hockey-qld");
    expect(fineIssuer({ hostId: "qld", hostType: "association" }, { fineIssuerAssociationId: "" })).toBe("qld");
  });
  it("tells the team's club and the association when the squad is short once the list is due", () => {
    const row = { entryId: "e1", teamName: "Gold Coast U16", tournamentTitle: "State Titles", startDate: "2026-07-20", players: 8, needed: 3, playersRequired: 11, playersDueBy: "2026-07-16" };
    const now = new Date("2026-07-17T00:00:00Z");
    expect(teamSquadCandidates([{ ...row, playersOverdue: true }], now)[0].title).toBe("Gold Coast U16 needs 3 more players");
    expect(teamSquadCandidates([{ ...row, playersOverdue: false }], now)).toHaveLength(0);
  });
});

describe("forfeit for too few players", () => {
  const field = mergeEntryRules(undefined, { playersRequired: 11, minPlayersToPlay: 7 });
  const indoor = mergeEntryRules(undefined, { playersRequired: 6, minPlayersToPlay: 4 });
  it("does not forfeit before the tournament starts, even with an incomplete squad", () => {
    expect(forfeitsForSquad(field, "2026-07-20", 3, "2026-07-18")).toBe(false);
  });
  it("forfeits below 7 for field and 4 for indoor once under way, but not at the minimum", () => {
    expect(forfeitsForSquad(field, "2026-07-20", 6, "2026-07-20")).toBe(true);
    expect(forfeitsForSquad(field, "2026-07-20", 7, "2026-07-21")).toBe(false);
    expect(forfeitsForSquad(indoor, "2026-07-20", 3, "2026-07-21")).toBe(true);
    expect(forfeitsForSquad(indoor, "2026-07-20", 4, "2026-07-21")).toBe(false);
  });
  it("never forfeits in a social tournament or with the switch off", () => {
    expect(forfeitsForSquad({ ...field, social: true }, "2026-07-20", 0, "2026-07-21")).toBe(false);
    expect(forfeitsForSquad({ ...field, enforceFullComplement: false }, "2026-07-20", 0, "2026-07-21")).toBe(false);
  });
});
