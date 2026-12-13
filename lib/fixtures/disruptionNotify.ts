// lib/fixtures/disruptionNotify.ts — tells the people a postponed, cancelled, moved or reinstated match matters to:
// both teams' players (and a minor's guardians), the appointed umpires and officials, and followers of either team.
// Each person hears once, in their own words, on whatever channels they have on. Best effort: a failed notice never undoes the change.
import type { Db } from "mongodb";
import { guardianIdsFor, isMinor } from "@/lib/access/guardians";
import { notifyMember } from "@/lib/exemptions/notify";
import { activeRosterMemberIds } from "@/lib/officiating/umpireCoiAndAvailability";
import { noticeText, type Audience, type Context, type Kind } from "@/lib/fixtures/disruption";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Recipient { memberId: string; audience: Audience; child?: string }

/** Who to tell, each once, in the order players, guardians, officials, followers. */
export async function disruptionRecipients(db: Db, f: { homeTeamId?: string; awayTeamId?: string; umpires?: Doc[] | null }, opts: { skipFollowers?: boolean } = {}): Promise<Recipient[]> {
  const teamIds = [f.homeTeamId, f.awayTeamId].map((x) => String(x ?? "")).filter(Boolean);
  const out = new Map<string, Recipient>();
  const add = (r: Recipient) => { if (r.memberId && !out.has(r.memberId)) out.set(r.memberId, r); };

  const teams = teamIds.length ? ((await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { roster: 1, leadership: 1 } }).toArray()) as Doc[]) : [];
  const players = new Set<string>();
  for (const t of teams) {
    for (const id of activeRosterMemberIds(t)) players.add(id);
    for (const id of [t.leadership?.captain, ...(t.leadership?.viceCaptains ?? [])]) if (id) players.add(String(id));
  }
  const members = players.size ? ((await db.collection("members").find({ memberId: { $in: [...players] } }, { projection: { memberId: 1, personalInfo: 1, family: 1 } }).limit(200).toArray()) as Doc[]) : [];
  for (const id of players) add({ memberId: id, audience: "player" });
  for (const m of members) {
    if (!isMinor(m.personalInfo?.dateOfBirth)) continue;
    for (const g of await guardianIdsFor(db, m)) add({ memberId: g, audience: "guardian", child: String(m.personalInfo?.firstName ?? "") || undefined });
  }

  const ids = ((f.umpires ?? []) as Doc[]).filter((u) => u?.umpireId && u.allocationStatus !== "declined").map((u) => String(u.umpireId));
  if (ids.length) {
    const reg = (await db.collection("association_official_register").find({ $or: [{ memberId: { $in: ids } }, { umpireNumber: { $in: ids } }] }, { projection: { memberId: 1, umpireNumber: 1 } }).toArray()) as Doc[];
    // An appointment names the umpire by member id or umpire number; use the member the register says it is.
    for (const id of ids) {
      const hit = reg.find((r) => String(r.memberId ?? "") === id || String((r as Doc).umpireNumber ?? "") === id);
      add({ memberId: String(hit?.memberId || id), audience: "official" });
    }
  }

  if (!opts.skipFollowers && teamIds.length) {
    const fans = (await db.collection("members").find({ "fanPreferences.followedTeamIds": { $in: teamIds } }, { projection: { memberId: 1 } }).limit(2000).toArray()) as Doc[];
    for (const m of fans) add({ memberId: String(m.memberId), audience: "follower" });
  }
  return [...out.values()];
}

export async function notifyFixtureDisruption(db: Db, f: Doc, kind: Kind, ctx: Context, opts: { skipFollowers?: boolean; stamp?: number } = {}): Promise<{ told: number }> {
  try {
    const people = await disruptionRecipients(db, { homeTeamId: f.homeTeamId, awayTeamId: f.awayTeamId, umpires: f.umpires }, opts);
    const stamp = opts.stamp ?? Date.now();
    let told = 0;
    for (const p of people) {
      const n = noticeText(kind, ctx, p.audience, p.child);
      await notifyMember(db, p.memberId, { key: `${f.fixtureId}:${kind}:${stamp}`, type: "fixture-change", link: "/admin/coming-up", title: n.title, message: n.message });
      told++;
    }
    return { told };
  } catch (e) {
    console.error("fixture disruption notice failed:", e);
    return { told: 0 };
  }
}

/**
 * After a staff member changes a match: work out whether it was postponed, cancelled, put back on, moved or changed ground, and tell
 * the people it matters to. Time and ground changes are only announced for published matches; postponing, cancelling and putting
 * back on always are.
 */
export async function notifyAfterPatch(db: Db, before: Doc, after: Doc, o: { reason?: Context["reason"]; note?: string; competition?: string; skipFollowers?: boolean }): Promise<{ kind: Kind | null; told: number }> {
  const { classifyChange } = await import("@/lib/fixtures/disruption");
  const kind = classifyChange({ status: before.status, scheduledStart: before.scheduledStart, venueName: before.venueName }, { status: after.status, scheduledStart: after.scheduledStart, venueName: after.venueName });
  if (!kind) return { kind: null, told: 0 };
  if ((kind === "rescheduled" || kind === "venue_changed") && !after.published) return { kind, told: 0 };
  const ids = [String(after.homeTeamId ?? ""), String(after.awayTeamId ?? "")].filter(Boolean);
  const teams = ids.length ? ((await db.collection("teams").find({ teamId: { $in: ids } }, { projection: { teamId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const nm = (id: unknown) => String(teams.find((t) => String(t.teamId) === String(id))?.name ?? id ?? "");
  const r = await notifyFixtureDisruption(db, after, kind, { home: nm(after.homeTeamId), away: nm(after.awayTeamId), competition: o.competition, round: Number(after.round ?? 0) || undefined, before: { scheduledStart: before.scheduledStart, venueName: before.venueName }, after: { scheduledStart: after.scheduledStart, venueName: after.venueName }, reason: o.reason, note: o.note }, { skipFollowers: o.skipFollowers });
  return { kind, told: r.told };
}
