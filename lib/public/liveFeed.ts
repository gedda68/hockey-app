// The public live feed for one match: score, game minute and the latest events, in a small shape that the
// live page, the stream overlay and notifications all read. It is built from the public match centre, so it
// follows exactly the same visibility rules (published fixtures, the club or association site it is viewed from,
// scores only once live or approved) and the same privacy rules (card reasons are stripped).

import type { FixtureMatchEventPublic } from "@/types";
import type { PublicMatchCentre } from "@/lib/data/matches";
import { liveMinute } from "@/lib/public/liveClock";
import { scoreFromEvents } from "@/lib/scoring/scorerRules";

export type LiveFeedEvent = {
  eventId: string;
  kind: string;
  teamId: string;
  teamName: string;
  period: number | null;
  minute: number | null;
  /** Empty for team events (corners, circle entries) and for a player whose privacy setting hides their name. */
  playerName: string;
  shirtNumber: number | null;
  assistName: string;
  outcome: string | null;
  durationMinutes: number | null;
};

export type LiveFeed = {
  fixtureId: string;
  status: "scheduled" | "live" | "final";
  /** Game minute label ("23'"), or "LIVE" / "FT" / "". */
  clock: string;
  division: string;
  venue: string | null;
  home: { id: string; name: string; icon: string | null; score: number | null };
  away: { id: string; name: string; icon: string | null; score: number | null };
  shootout: { home: number; away: number } | null;
  /** The result is being reviewed after a dispute. */
  disputed?: boolean;
  /** Newest last. Only the most recent ones (or those after `since`). */
  events: LiveFeedEvent[];
  /** Total events so far: a cheap "has anything changed" number. */
  eventCount: number;
  /** The id of the newest event, to pass back as `since`. */
  lastEventId: string | null;
  updatedAt: string;
};

const MAX_EVENTS = 60;

function statusOf(s: string): LiveFeed["status"] {
  if (s === "Live") return "live";
  if (s.startsWith("Final")) return "final";
  return "scheduled";
}

/** Goals come from the events when there are any; the stored score is used otherwise (and for older matches). */
function scoresFor(centre: PublicMatchCentre, events: FixtureMatchEventPublic[], homeId: string, awayId: string) {
  const { homeScore, awayScore } = centre.match;
  const stored = typeof homeScore === "number" && typeof awayScore === "number";
  if (!stored && events.length === 0) return { home: null, away: null };
  if (stored) return { home: homeScore, away: awayScore };
  const s = scoreFromEvents(events, homeId, awayId);
  return { home: s.home, away: s.away };
}

export function buildLiveFeed(centre: PublicMatchCentre, opts: { since?: string | null; nowMs?: number } = {}): LiveFeed {
  const m = centre.match;
  const status = statusOf(String(m.status ?? ""));
  const nowMs = opts.nowMs ?? Date.now();
  const all = (m.matchEvents ?? []) as FixtureMatchEventPublic[];
  const homeId = m.homeTeamId ?? "";
  const awayId = m.awayTeamId ?? "";

  let slice = all;
  if (opts.since) {
    const at = all.findIndex((e) => e.eventId === opts.since);
    if (at >= 0) slice = all.slice(at + 1);
  }
  slice = slice.slice(-MAX_EVENTS);

  const nameOf = (id: string | null | undefined) => (id ? centre.players[id]?.name ?? "" : "");
  const events: LiveFeedEvent[] = slice.map((e) => ({
    eventId: e.eventId,
    kind: e.kind,
    teamId: e.teamId,
    teamName: centre.teamNameById[e.teamId] ?? "",
    period: e.period ?? null,
    minute: e.minute ?? null,
    playerName: nameOf(e.memberId),
    shirtNumber: e.memberId ? centre.players[e.memberId]?.shirtNumber ?? null : null,
    assistName: nameOf(e.assistMemberId),
    outcome: e.outcome ?? null,
    durationMinutes: e.durationMinutes ?? null,
  }));

  const sc = scoresFor(centre, all, homeId, awayId);
  return {
    fixtureId: m.matchId,
    status,
    clock: status === "live" ? liveMinute(m.dateTime, nowMs) : status === "final" ? "FT" : "",
    division: m.division,
    venue: centre.venue.name,
    home: { id: homeId, name: m.homeTeam, icon: m.homeTeamIcon ?? null, score: sc.home },
    away: { id: awayId, name: m.awayTeam, icon: m.awayTeamIcon ?? null, score: sc.away },
    shootout:
      typeof m.homeShootOutScore === "number" && typeof m.awayShootOutScore === "number"
        ? { home: m.homeShootOutScore, away: m.awayShootOutScore }
        : null,
    ...(m.disputed ? { disputed: true } : {}),
    events,
    eventCount: all.length,
    lastEventId: all.length ? all[all.length - 1].eventId : null,
    updatedAt: new Date(nowMs).toISOString(),
  };
}

const KIND_LABEL: Record<string, string> = {
  goal: "Goal",
  penalty_stroke_goal: "Penalty stroke goal",
  penalty_stroke_miss: "Penalty stroke missed",
  shootout_goal: "Shootout goal",
  shootout_miss: "Shootout miss",
  bonus_goal: "Bonus goal",
  bonus_miss: "Bonus attempt missed",
  green_card: "Green card",
  yellow_card: "Yellow card",
  red_card: "Red card",
  gk_save: "Save",
  penalty_corner: "Penalty corner",
  long_corner: "Long corner",
  circle_entry: "Circle entry",
};

const OUTCOME_LABEL: Record<string, string> = { goal: "goal", saved: "saved", missed: "missed", cleared: "cleared", short_corner_lost: "lost" };

export const isGoalKind = (kind: string) => kind === "goal" || kind === "penalty_stroke_goal" || kind === "shootout_goal" || kind === "bonus_goal";

/** One line for the ticker, e.g. "Goal – #7 Sam Smith (assist Jo Lee)". Team events name the team instead. */
export function describeLiveEvent(e: LiveFeedEvent): { title: string; detail: string } {
  const title = KIND_LABEL[e.kind] ?? e.kind.replace(/_/g, " ");
  const parts: string[] = [];
  if (e.playerName) parts.push(`${e.shirtNumber != null ? `#${e.shirtNumber} ` : ""}${e.playerName}`);
  else if (e.teamName) parts.push(e.teamName);
  if (e.assistName) parts.push(`assist ${e.assistName}`);
  if (e.outcome) parts.push(OUTCOME_LABEL[e.outcome] ?? e.outcome);
  if (e.durationMinutes) parts.push(`${e.durationMinutes} min`);
  return { title, detail: parts.join(" · ") };
}

/** Adds newly arrived events to the ones already shown (by id), keeping order and the cap. */
export function mergeLiveEvents(have: LiveFeedEvent[], incoming: LiveFeedEvent[], cap = MAX_EVENTS): LiveFeedEvent[] {
  const seen = new Set(have.map((e) => e.eventId));
  const added = incoming.filter((e) => !seen.has(e.eventId));
  return added.length === 0 ? have : [...have, ...added].slice(-cap);
}

/** How often a page should ask for the feed: fast while live, slow before the start, never once final. */
export function livePollMs(status: LiveFeed["status"]): number | null {
  return status === "live" ? 5000 : status === "scheduled" ? 30000 : null;
}
