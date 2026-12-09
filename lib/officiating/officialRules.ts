// lib/officiating/officialRules.ts — how an association rations its officials' time: a minimum gap between one
// official's matches, and whether someone working a tournament that day works only that tournament.
import { dayInZone } from "@/lib/member/availability";

export type Enforcement = "block" | "warn";
export interface OfficialRules {
  minGapMinutes: number; tournamentExclusive: boolean; enforcement: Enforcement;
  /** Every match has two umpires; a third, the reserve umpire, is optional unless these say otherwise. */
  reserveRequiredTournament: boolean; reserveRequiredFinals: boolean;
}
export const DEFAULT_RULES: OfficialRules = { minGapMinutes: 120, tournamentExclusive: true, enforcement: "block", reserveRequiredTournament: false, reserveRequiredFinals: false };

export function validRules(raw: Record<string, unknown>): { ok: true; value: OfficialRules } | { ok: false; error: string } {
  const gap = Math.round(Number(raw.minGapMinutes ?? DEFAULT_RULES.minGapMinutes));
  if (!Number.isFinite(gap) || gap < 0 || gap > 480) return { ok: false, error: "The gap between matches must be 0 to 480 minutes." };
  const enforcement = raw.enforcement === "warn" ? "warn" : raw.enforcement === "block" || raw.enforcement === undefined ? "block" : null;
  if (!enforcement) return { ok: false, error: "Enforcement is either block or warn." };
  return { ok: true, value: { minGapMinutes: gap, tournamentExclusive: raw.tournamentExclusive !== false, enforcement, reserveRequiredTournament: raw.reserveRequiredTournament === true, reserveRequiredFinals: raw.reserveRequiredFinals === true } };
}

/** A competition is a tournament when flagged, or when it calls itself one. */
export function isTournamentCompetition(sc: { isTournament?: unknown; name?: unknown; displayName?: unknown } | null | undefined): boolean {
  if (!sc) return false;
  if (sc.isTournament === true) return true;
  if (sc.isTournament === false) return false;
  return /\b(tournament|carnival|championships?)\b/i.test(`${sc.displayName ?? ""} ${sc.name ?? ""}`);
}

export interface OtherMatch { fixtureId: string; seasonCompetitionId: string; start: string; tournament: boolean }
export interface RuleIssue { code: "too_close_to_other_match" | "double_booked" | "tournament_exclusive"; message: string }

const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });

/**
 * What stops this official working a match at `start`, given their other allocations.
 * The gap is measured between start times. Matches inside the same tournament are exempt from the gap: a tournament
 * is back to back by design.
 */
export function timeRuleIssues(o: { start: string; seasonCompetitionId: string; tournament: boolean; others: OtherMatch[]; rules: OfficialRules }): RuleIssue[] {
  const t = Date.parse(o.start);
  if (Number.isNaN(t)) return [];
  const out: RuleIssue[] = [];
  const day = dayInZone(o.start);
  for (const x of o.others) {
    const xt = Date.parse(x.start);
    if (Number.isNaN(xt)) continue;
    const sameTournament = o.tournament && x.tournament && x.seasonCompetitionId === o.seasonCompetitionId;
    if (o.rules.tournamentExclusive && !sameTournament && (o.tournament || x.tournament) && dayInZone(x.start) === day) {
      out.push({ code: "tournament_exclusive", message: `Already allocated at ${hhmm(x.start)} the same day in ${x.tournament ? "a tournament" : "a league match"}; a tournament official works only the tournament that day.` });
      continue;
    }
    if (sameTournament) continue;
    const apart = Math.abs(t - xt) / 60_000;
    if (apart === 0) out.push({ code: "double_booked", message: `Already allocated to another match starting at ${hhmm(x.start)}.` });
    else if (apart < o.rules.minGapMinutes) out.push({ code: "too_close_to_other_match", message: `Also allocated at ${hhmm(x.start)}, only ${Math.round(apart)} minutes apart (minimum ${o.rules.minGapMinutes}).` });
  }
  return out;
}

/** The days a tournament runs: from its first match day to its last. */
export interface TournamentSpan { seasonCompetitionId: string; name: string; fromDay: string; toDay: string }

/** First and last match day (YYYY-MM-DD in the app's zone) from a list of start times, or null when none are usable. */
export function spanOfStarts(starts: (string | null | undefined)[]): { fromDay: string; toDay: string } | null {
  const days = starts.map((s) => dayInZone(s)).filter((d): d is string => !!d).sort();
  return days.length ? { fromDay: days[0], toDay: days[days.length - 1] } : null;
}

/**
 * An official who is on a tournament is away for all of it, not only the days they have a match: they cannot take a
 * match in any other competition between the tournament's first and last day. Their own tournament is exempt.
 */
export function tournamentSpanIssues(o: { start: string; seasonCompetitionId: string; spans: TournamentSpan[]; rules: OfficialRules }): RuleIssue[] {
  if (!o.rules.tournamentExclusive) return [];
  const day = dayInZone(o.start);
  if (!day) return [];
  return o.spans
    .filter((s) => s.seasonCompetitionId !== o.seasonCompetitionId && day >= s.fromDay && day <= s.toDay)
    .map((s) => ({ code: "tournament_exclusive" as const, message: `On the ${s.name} tournament (${s.fromDay} to ${s.toDay}); an official at a tournament is unavailable for anything else until it finishes.` }));
}
