import { describe, it, expect } from "vitest";
import { lateWithdrawalFineCents, playerChangeVerdict, playersDueDate, daysUntilStart, mergeEntryRules } from "@/lib/tournaments/tournamentEntryRules";
import { forfeitScores } from "@/lib/competitions/suspensions";
import { nominationRows } from "@/lib/tournaments/nominations";
import { associationNoticeCandidates, tournamentComplianceCandidates } from "@/lib/notifications/candidates";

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
    expect(rows.map((r) => [r.associationId, r.short, r.teamsWithoutPlayers.length])).toEqual([["a", 0, 1], ["b", 1, 1]]);
  });
});

describe("notifications", () => {
  const now = new Date("2026-07-10T00:00:00Z");
  it("tells an association to nominate teams, and to name players once overdue", () => {
    const c = tournamentComplianceCandidates([{ tournamentId: "t", title: "State Champs", startDate: "2026-07-20", short: 1, required: 2, teamsWithoutPlayers: 1, playersDueBy: "2026-07-16", playersOverdue: false }], now);
    expect(c.map((x) => x.type)).toEqual(["tournament_teams_needed"]);
    const late = tournamentComplianceCandidates([{ tournamentId: "t", title: "State Champs", startDate: "2026-07-20", short: 0, required: 2, teamsWithoutPlayers: 1, playersDueBy: "2026-07-16", playersOverdue: true }], now);
    expect(late.map((x) => x.type)).toEqual(["tournament_players_needed"]);
  });
  it("shows a fine notice for 30 days", () => {
    const row = { noticeId: "n1", title: "Fine of $500.00", message: "Late withdrawal", link: "/x", createdAt: "2026-07-01T00:00:00Z" };
    expect(associationNoticeCandidates([row], now)).toHaveLength(1);
    expect(associationNoticeCandidates([row], new Date("2026-09-01T00:00:00Z"))).toHaveLength(0);
  });
});
