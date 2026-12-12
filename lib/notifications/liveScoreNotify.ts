// Push notifications for live scores: a goal in a match of a followed team, and full time.
// Only people who switched on "Live scores" in their fan preferences are sent anything. Each goal and each
// full time is sent once, however many times the scorer's phone repeats it. Matches recorded after the fact
// (not live) send nothing, and a protected player is never named.

import type { Db } from "mongodb";
import { APP_URL } from "@/lib/email/client";
import { isLiveNow } from "@/lib/public/liveClock";
import { isProtected } from "@/lib/members/protection";
import { memberPublicName } from "@/lib/data/matchPlayers";
import { followKey, isUnder18, refsForFixture } from "@/lib/follows/follows";
import { scoreFromEvents } from "@/lib/scoring/scorerRules";
import { liveCandidate, storeLiveInApp } from "@/lib/notifications/liveInApp";
import { sendFanFixturePushForFollowedTeams, type FanFixturePushPayload } from "@/lib/notifications/fanFixturePushNotify";

export const LIVE_NOTIFICATIONS_COLLECTION = "live_notifications";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function buildGoalPush(i: { home: string; away: string; homeScore: number; awayScore: number; scoringTeam: string; scorer: string; minute: number | null; url: string }): FanFixturePushPayload {
  const who = [i.scorer, i.minute != null ? `${i.minute}'` : ""].filter(Boolean).join(" ");
  return {
    title: `GOAL! ${i.scoringTeam}`,
    body: `${i.home} ${i.homeScore}–${i.awayScore} ${i.away}${who ? ` (${who})` : ""}`,
    url: i.url,
  };
}

export function buildFullTimePush(i: { home: string; away: string; homeScore: number; awayScore: number; url: string }): FanFixturePushPayload {
  const verdict = i.homeScore === i.awayScore ? "Draw" : i.homeScore > i.awayScore ? `${i.home} win` : `${i.away} win`;
  return { title: `Full time: ${verdict}`, body: `${i.home} ${i.homeScore}–${i.awayScore} ${i.away}`, url: i.url };
}

/** True the first time a key is seen, so a repeat of the same goal or full time is ignored. */
async function firstTime(db: Db, key: string): Promise<boolean> {
  const r = await db.collection(LIVE_NOTIFICATIONS_COLLECTION).updateOne({ key }, { $setOnInsert: { key, at: new Date().toISOString() } }, { upsert: true });
  return r.upsertedCount === 1;
}

async function teamInfo(db: Db, ids: string[]): Promise<{ names: Record<string, string>; clubs: Record<string, string> }> {
  const rows = await db.collection("teams").find({ teamId: { $in: ids } }, { projection: { teamId: 1, name: 1, clubId: 1 } }).toArray();
  return {
    names: Object.fromEntries(rows.map((t) => [String(t.teamId), String(t.name ?? "")])),
    clubs: Object.fromEntries(rows.filter((t) => t.clubId).map((t) => [String(t.teamId), String(t.clubId)])),
  };
}

/** A person can be followed only when they are an adult who isn't protected: then a goal or assist by them reaches their followers. */
async function followablePerson(db: Db, memberId: string): Promise<string | null> {
  const m = (await db.collection("members").findOne({ memberId }, { projection: { personalInfo: 1, "privacy.protected": 1 } })) as Doc | null;
  return m && !isProtected(m) && !isUnder18(m.personalInfo?.dateOfBirth) ? followKey("person", memberId) : null;
}

/** `eventId` for a goal that was just recorded, or `fullTime: true` when the match has just finished. */
export async function notifyLiveScore(db: Db, input: { fixtureId: string; eventId?: string; fullTime?: boolean; nowMs?: number }): Promise<{ sent: number; inApp: number }> {
  const fx = (await db.collection("league_fixtures").findOne({ fixtureId: input.fixtureId, published: true })) as Doc | null;
  if (!fx) return { sent: 0, inApp: 0 };
  const homeId = String(fx.homeTeamId ?? "");
  const awayId = String(fx.awayTeamId ?? "");
  const events = (Array.isArray(fx.matchEvents) ? fx.matchEvents : []) as Doc[];
  const score = scoreFromEvents(events as never, homeId, awayId);
  const { names, clubs } = await teamInfo(db, [homeId, awayId]);
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: fx.seasonCompetitionId }, { projection: { owningAssociationId: 1 } })) as Doc | null;
  const refs = refsForFixture({ fixtureId: input.fixtureId, homeTeamId: homeId, awayTeamId: awayId, homeClubId: clubs[homeId], awayClubId: clubs[awayId], seasonCompetitionId: fx.seasonCompetitionId ? String(fx.seasonCompetitionId) : null, owningAssociationId: sc?.owningAssociationId ? String(sc.owningAssociationId) : null, tournamentId: fx.tournamentId ? String(fx.tournamentId) : null });
  const home = names[homeId] || "Home";
  const away = names[awayId] || "Away";
  const url = `${APP_URL}/competitions/matches/${encodeURIComponent(input.fixtureId)}/live`;

  let payload: FanFixturePushPayload;
  let key = "";
  if (input.fullTime) {
    key = `${input.fixtureId}:fulltime`;
    if (!(await firstTime(db, key))) return { sent: 0, inApp: 0 };
    const stored = fx.result as Doc | undefined;
    const hs = typeof stored?.homeScore === "number" ? stored.homeScore : score.home;
    const as = typeof stored?.awayScore === "number" ? stored.awayScore : score.away;
    payload = buildFullTimePush({ home, away, homeScore: hs, awayScore: as, url });
  } else {
    const ev = events.find((e) => e.eventId === input.eventId);
    if (!ev || !["goal", "penalty_stroke_goal"].includes(String(ev.kind))) return { sent: 0, inApp: 0 };
    // Only matches being played now: a scorer filling in a finished match must not buzz everyone's phone.
    const start = fx.scheduledStart ? new Date(fx.scheduledStart).toISOString() : "";
    if (fx.status === "completed" || !start || !isLiveNow(start, input.nowMs ?? Date.now())) return { sent: 0, inApp: 0 };
    key = `${input.fixtureId}:${input.eventId}`;
    if (!(await firstTime(db, key))) return { sent: 0, inApp: 0 };
    let scorer = "";
    if (ev.memberId) {
      const m = (await db.collection("members").findOne({ memberId: String(ev.memberId) }, { projection: { personalInfo: 1, "privacy.protected": 1 } })) as Doc | null;
      scorer = m && !isProtected(m) ? memberPublicName(m, "") : "";
      for (const id of [String(ev.memberId), ev.assistMemberId ? String(ev.assistMemberId) : ""]) {
        const ref = id ? await followablePerson(db, id) : null;
        if (ref) refs.push(ref);
      }
    }
    payload = buildGoalPush({ home, away, homeScore: score.home, awayScore: score.away, scoringTeam: ev.teamId === homeId ? home : away, scorer, minute: typeof ev.minute === "number" ? ev.minute : null, url });
  }

  // The bell (in-app) first: it needs nothing configured. Then web push for those who asked for it.
  const nowMs = input.nowMs ?? Date.now();
  const inApp = await storeLiveInApp(db, { refs, what: input.fullTime ? "fulltime" : "goal", candidate: liveCandidate({ key, title: payload.title, message: payload.body, link: `/competitions/matches/${encodeURIComponent(input.fixtureId)}/live`, nowMs }) }).catch(() => 0);
  const r = await sendFanFixturePushForFollowedTeams(db, { homeTeamId: homeId, awayTeamId: awayId, payload, preference: "notifyLiveScoresPush" });
  return { sent: r.delivered, inApp };
}
