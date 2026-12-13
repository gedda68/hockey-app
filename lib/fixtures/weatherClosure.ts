// lib/fixtures/weatherClosure.ts — postpone or cancel every match at a ground on a day in one step (wet weather, lightning, heat,
// ground unfit), tell everyone affected, or put the day back on. A preview shows what would be covered before anything changes.
import type { Db } from "mongodb";
import { classifyChange, closureTargets, type ClosureFixture, type Reason } from "@/lib/fixtures/disruption";
import { refreshLadders } from "@/lib/competitions/afterResultChange";
import { notifyFixtureDisruption } from "@/lib/fixtures/disruptionNotify";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface ClosureInput { associationId: string; day: string; venueName?: string; pitchId?: string; seasonCompetitionId?: string; action: "postponed" | "cancelled" | "reinstate"; reason?: Reason; note?: string; by: string; byName?: string }
export interface ClosureResult { matches: { fixtureId: string; homeName: string; awayName: string; start: string; venueName: string; competition: string }[]; changed: number; told: number }

export async function loadDay(db: Db, associationId: string, day: string): Promise<Doc[]> {
  const t = Date.parse(`${day}T00:00:00+10:00`);
  if (!Number.isFinite(t)) return [];
  // Stored times can be in any offset, so ask for a day either side and let the shared rule decide.
  const from = new Date(t - 86_400_000).toISOString(), to = new Date(t + 2 * 86_400_000).toISOString();
  return (await db.collection("league_fixtures").find({ owningAssociationId: associationId, scheduledStart: { $gte: from, $lte: to } }).limit(2000).toArray()) as Doc[];
}

export async function closeDay(db: Db, i: ClosureInput, o: { dryRun: boolean }, now = new Date()): Promise<ClosureResult> {
  const rows = await loadDay(db, i.associationId, i.day);
  const ids = new Set(closureTargets(rows as ClosureFixture[], { day: i.day, venueName: i.venueName, pitchId: i.pitchId, seasonCompetitionId: i.seasonCompetitionId, action: i.action }).map((x) => x.fixtureId));
  const hit = rows.filter((r) => ids.has(String(r.fixtureId))).sort((a, b) => String(a.scheduledStart).localeCompare(String(b.scheduledStart)));
  const teamIds = [...new Set(hit.flatMap((r) => [String(r.homeTeamId ?? ""), String(r.awayTeamId ?? "")]).filter(Boolean))];
  const teams = teamIds.length ? ((await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const name = new Map(teams.map((t) => [String(t.teamId), String(t.name ?? t.teamId)]));
  const scIds = [...new Set(hit.map((r) => String(r.seasonCompetitionId ?? "")).filter(Boolean))];
  const scs = scIds.length ? ((await db.collection("season_competitions").find({ seasonCompetitionId: { $in: scIds } }).toArray()) as Doc[]) : [];
  const compName = new Map(scs.map((s) => [String(s.seasonCompetitionId), String(s.displayName ?? s.competitionName ?? s.competitionId ?? s.seasonCompetitionId)]));
  const matches = hit.map((r) => ({ fixtureId: String(r.fixtureId), homeName: name.get(String(r.homeTeamId)) ?? String(r.homeTeamId), awayName: name.get(String(r.awayTeamId)) ?? String(r.awayTeamId), start: String(r.scheduledStart), venueName: String(r.venueName ?? ""), competition: compName.get(String(r.seasonCompetitionId)) ?? "" }));
  if (o.dryRun || !hit.length) return { matches, changed: 0, told: 0 };

  const nextStatus = i.action === "reinstate" ? "scheduled" : i.action;
  const stamp = now.getTime();
  let changed = 0, told = 0;
  const touched = new Set<string>();
  for (const r of hit) {
    const prev = String(r.status ?? "scheduled");
    const entry = { at: now.toISOString(), by: i.by, ...(i.byName ? { byName: i.byName } : {}), from: prev, to: nextStatus, ...(i.reason ? { reason: i.reason } : {}), ...(i.note ? { note: i.note.slice(0, 300) } : {}) };
    const res = await db.collection("league_fixtures").updateOne(
      { fixtureId: r.fixtureId, status: r.status ?? { $in: [null, "scheduled"] } },
      { $set: { status: nextStatus, updatedAt: now.toISOString(), updatedBy: i.by, ...(i.action === "reinstate" ? {} : { disruptionReason: i.reason ?? "other", disruptionNote: i.note?.slice(0, 300) ?? "" }) }, ...(i.action === "reinstate" ? { $unset: { disruptionReason: "", disruptionNote: "" } } : {}), $push: { disruptionLog: entry } } as never,
    );
    if (!res.modifiedCount) continue;
    changed++;
    touched.add(String(r.seasonCompetitionId ?? ""));
    const kind = classifyChange({ status: prev }, { status: nextStatus });
    if (!kind) continue;
    const m = matches.find((x) => x.fixtureId === String(r.fixtureId))!;
    const n = await notifyFixtureDisruption(db, r, kind, { home: m.homeName, away: m.awayName, competition: m.competition, round: Number(r.round ?? 0) || undefined, before: { scheduledStart: r.scheduledStart }, after: { scheduledStart: r.scheduledStart, venueName: r.venueName }, reason: i.reason, note: i.note }, { stamp });
    told += n.told;
  }
  refreshLadders(touched); // a cancelled or postponed match changes the ladder
  return { matches, changed, told };
}
