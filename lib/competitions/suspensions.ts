// lib/competitions/suspensions.ts — team suspensions decided by a tournament or competition panel. A suspension only
// exists once decided (with a reason), and runs for a number of games or days from the date it starts. A suspended
// team's matches in that period are recorded as forfeits by that team.
export interface TeamSuspension { suspensionId: string; teamId: string; unit: "games" | "days"; length: number; startsAt: string; penaltyId?: string; reason: string; decidedAt: string; /** Goals the suspended team is recorded as conceding in each forfeited match. */ goalsConceded?: number }

export function validDecision(raw: unknown, teams: string[]): { ok: true; value: Decision } | { ok: false; error: string } {
  const o = (raw ?? {}) as Record<string, unknown>;
  const outcome = o.outcome, reason = String(o.reason ?? "").trim();
  const OUTCOMES = ["no_further_action", "suspension", "fine", "suspension_and_fine", "points_deduction"];
  if (typeof outcome !== "string" || !OUTCOMES.includes(outcome)) return { ok: false, error: "Choose the outcome of the meeting." };
  if (reason.length < 3 || reason.length > 1000) return { ok: false, error: "The reason for the decision is required." };
  const meetingAt = String(o.meetingAt ?? "").trim(), attendees = String(o.attendees ?? "").trim().slice(0, 500);
  if (!attendees) return { ok: false, error: "Record who made the decision (the tournament director and others at the meeting)." };
  const d: Decision = { outcome: outcome as Decision["outcome"], reason, attendees, meetingAt: Number.isFinite(Date.parse(meetingAt)) ? meetingAt : new Date().toISOString() };
  if (outcome === "suspension" || outcome === "suspension_and_fine" || outcome === "points_deduction") {
    const teamId = String(o.teamId ?? "");
    if (!teams.includes(teamId)) return { ok: false, error: "Choose the team." };
    d.teamId = teamId;
  }
  if (outcome === "suspension" || outcome === "suspension_and_fine") {
    const length = Number(o.length);
    if (o.unit !== "games" && o.unit !== "days") return { ok: false, error: "Say whether the suspension is for games or days." };
    if (!Number.isInteger(length) || length < 1 || length > 60) return { ok: false, error: "The length of the suspension must be a whole number from 1 to 60." };
    d.unit = o.unit; d.length = length;
    if (o.goalsConceded !== undefined && o.goalsConceded !== null && o.goalsConceded !== "") {
      const g = Number(o.goalsConceded);
      if (!Number.isInteger(g) || g < 0 || g > 20) return { ok: false, error: "Goals conceded for a forfeit must be a whole number from 0 to 20." };
      d.goalsConceded = g;
    }
  }
  if (outcome === "fine" || outcome === "suspension_and_fine") {
    const c = Number(o.fineCents);
    if (!Number.isInteger(c) || c <= 0 || c > 1_000_000_00) return { ok: false, error: "Enter the fine as a positive amount." };
    d.fineCents = c;
  }
  if (outcome === "points_deduction") {
    const p = Number(o.points);
    if (!Number.isInteger(p) || p < 1 || p > 100) return { ok: false, error: "Points to deduct must be a whole number from 1 to 100." };
    d.points = p;
  }
  return { ok: true, value: d };
}

export interface Decision { outcome: "no_further_action" | "suspension" | "fine" | "suspension_and_fine" | "points_deduction"; reason: string; attendees: string; meetingAt: string; teamId?: string; unit?: "games" | "days"; length?: number; goalsConceded?: number; fineCents?: number; points?: number }

/** The suspension covering this fixture for whichever of its two teams is suspended. `loadTeamFixtures` returns that team's matches. */
export async function suspendedSideOf(suspensions: TeamSuspension[] | undefined, fixture: { fixtureId: string; scheduledStart?: string | null }, teamIds: string[], loadTeamFixtures: (teamId: string) => Promise<{ fixtureId: string; scheduledStart?: string | null }[]>): Promise<TeamSuspension | null> {
  if (!suspensions?.length) return null;
  for (const teamId of teamIds) {
    if (!teamId || !suspensions.some((s) => s.teamId === teamId)) continue;
    const hit = suspensionCovering(suspensions, teamId, fixture, await loadTeamFixtures(teamId));
    if (hit) return hit;
  }
  return null;
}

const dayOf = (iso: string) => iso.slice(0, 10);
const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86400000);

/**
 * The suspension that covers this match for this team, if any. `teamFixtures` are the team's matches (any status except
 * cancelled) so a games-based suspension can count the team's next matches in order.
 */
export function suspensionCovering(suspensions: TeamSuspension[] | undefined, teamId: string, fixture: { fixtureId: string; scheduledStart?: string | null }, teamFixtures: { fixtureId: string; scheduledStart?: string | null }[]): TeamSuspension | null {
  if (!fixture.scheduledStart) return null;
  for (const s of suspensions ?? []) {
    if (s.teamId !== teamId || fixture.scheduledStart < s.startsAt) continue;
    if (s.unit === "days") {
      const d = dayDiff(dayOf(fixture.scheduledStart), dayOf(s.startsAt));
      if (d >= 0 && d < s.length) return s;
    } else {
      const upcoming = teamFixtures.filter((f) => f.scheduledStart && f.scheduledStart >= s.startsAt).sort((a, b) => String(a.scheduledStart).localeCompare(String(b.scheduledStart)) || a.fixtureId.localeCompare(b.fixtureId));
      const idx = upcoming.findIndex((f) => f.fixtureId === fixture.fixtureId);
      if (idx >= 0 && idx < s.length) return s;
    }
  }
  return null;
}

/** The scores to record for a forfeit: the forfeiting team scores nothing and concedes `goalsConceded`. Null when no number is set. */
export function forfeitScores(forfeitingTeamId: string, homeTeamId: string, goalsConceded: number | null | undefined): { homeScore: number; awayScore: number } | null {
  if (typeof goalsConceded !== "number" || !Number.isFinite(goalsConceded) || goalsConceded < 0) return null;
  return forfeitingTeamId === homeTeamId ? { homeScore: 0, awayScore: goalsConceded } : { homeScore: goalsConceded, awayScore: 0 };
}
