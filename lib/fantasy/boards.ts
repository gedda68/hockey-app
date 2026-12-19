// lib/fantasy/boards.ts — leaderboards and private groups for fantasy leagues. Only nicknames are ever shown.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { groupNameProblem, newGroupCode, normaliseCode, rankRows, type BoardRow, type RankedRow } from "@/lib/fantasy/board";
import { hiddenFans } from "@/lib/fantasy/moderation";
import { joinLeague, scoreLeague, JOINS, TIPS } from "@/lib/fantasy/service";

type Doc = Record<string, unknown>;
export const GROUPS = "fantasy_groups";
export const GROUP_MEMBERS = "fantasy_group_members";
const str = (v: unknown) => String(v ?? "");
export const MAX_GROUPS_PER_FAN = 10;
export const MAX_GROUP_MEMBERS = 200;
const TOP = 50;

export interface Board { rows: RankedRow[]; total: number; me: RankedRow | null }

/** Ranks everyone in a league (or just the members of one group). Nickname and totals only. */
export async function leaderboard(db: Db, leagueId: string, fanId: string | null, groupId?: string): Promise<Board> {
  await scoreLeague(db, leagueId);
  let fanIds: string[] | null = null;
  if (groupId) fanIds = ((await db.collection(GROUP_MEMBERS).find({ groupId }).limit(MAX_GROUP_MEMBERS + 1).toArray()) as Doc[]).map((m) => str(m.fanId));
  const hidden = await hiddenFans(db, leagueId);
  const joins = ((await db.collection(JOINS).find({ leagueId }, { projection: { fanId: 1 } }).limit(100000).toArray()) as Doc[]).map((j) => str(j.fanId)).filter((id) => (!fanIds || fanIds.includes(id)) && (!hidden.has(id) || id === fanId));
  if (!joins.length) return { rows: [], total: 0, me: null };
  const tips = (await db.collection(TIPS).find({ leagueId, fanId: { $in: joins } }, { projection: { fanId: 1, points: 1, correct: 1, exact: 1 } }).limit(500000).toArray()) as Doc[];
  const nicks = (await db.collection("fan_accounts").find({ fanId: { $in: joins }, status: "active" }, { projection: { fanId: 1, nickname: 1 } }).limit(100000).toArray()) as Doc[];
  const nick = new Map(nicks.map((n) => [str(n.fanId), str(n.nickname)]));
  const sums = new Map<string, BoardRow>();
  for (const id of joins) if (nick.has(id)) sums.set(id, { fanId: id, nickname: nick.get(id)!, points: 0, correct: 0, exact: 0, tipped: 0 });
  for (const t of tips) {
    const r = sums.get(str(t.fanId)); if (!r) continue;
    r.tipped++;
    if (typeof t.points === "number") { r.points += t.points; if (t.correct === true) r.correct++; if (t.exact === true) r.exact++; }
  }
  const ranked = rankRows([...sums.values()]);
  const me = fanId ? ranked.find((r) => r.fanId === fanId) ?? null : null;
  // fanId is dropped from what leaves the server: it is only used to find the caller's own row
  const strip = (r: RankedRow): RankedRow => ({ ...r, fanId: r.fanId === fanId ? "me" : "" });
  return { rows: ranked.slice(0, TOP).map(strip), total: ranked.length, me: me ? strip(me) : null };
}

export interface GroupSummary { groupId: string; leagueId: string; name: string; members: number; mine: boolean; code?: string }

export async function myGroups(db: Db, fanId: string, leagueId: string): Promise<GroupSummary[]> {
  const mem = (await db.collection(GROUP_MEMBERS).find({ fanId, leagueId }).limit(100).toArray()) as Doc[];
  if (!mem.length) return [];
  const ids = mem.map((m) => str(m.groupId));
  const groups = (await db.collection(GROUPS).find({ groupId: { $in: ids } }).limit(100).toArray()) as Doc[];
  const all = (await db.collection(GROUP_MEMBERS).find({ groupId: { $in: ids } }, { projection: { groupId: 1 } }).limit(100000).toArray()) as Doc[];
  const count = (id: string) => all.filter((m) => m.groupId === id).length;
  // the invite code goes only to the group's owner
  return groups.map((g) => ({ groupId: str(g.groupId), leagueId, name: str(g.name), members: count(str(g.groupId)), mine: g.ownerFanId === fanId, ...(g.ownerFanId === fanId ? { code: str(g.code) } : {}) }));
}

type R<T> = ({ ok: true } & T) | { ok: false; error: string; status: number };

export async function createGroup(db: Db, o: { fanId: string; leagueId: string; name: unknown; now?: Date }): Promise<R<{ group: GroupSummary }>> {
  const bad = groupNameProblem(o.name);
  if (bad) return { ok: false, error: bad, status: 400 };
  const j = await joinLeague(db, o.fanId, o.leagueId, o.now);
  if (!j.ok) return { ok: false, error: j.error ?? "That league isn't open.", status: j.status ?? 404 };
  if ((await db.collection(GROUPS).countDocuments({ ownerFanId: o.fanId })) >= MAX_GROUPS_PER_FAN) return { ok: false, error: `You can run up to ${MAX_GROUPS_PER_FAN} groups.`, status: 409 };
  let code = newGroupCode();
  for (let i = 0; i < 5 && (await db.collection(GROUPS).findOne({ code })); i++) code = newGroupCode();
  const groupId = `g-${randomUUID()}`; const now = (o.now ?? new Date()).toISOString();
  const name = str(o.name).trim();
  await db.collection(GROUPS).insertOne({ groupId, leagueId: o.leagueId, name, code, ownerFanId: o.fanId, createdAt: now });
  await db.collection(GROUP_MEMBERS).insertOne({ groupId, leagueId: o.leagueId, fanId: o.fanId, joinedAt: now });
  return { ok: true, group: { groupId, leagueId: o.leagueId, name, members: 1, mine: true, code } };
}

/** Joins a private group with its invite code; this also joins the group's league. */
export async function joinGroup(db: Db, o: { fanId: string; code: unknown; now?: Date }): Promise<R<{ group: GroupSummary }>> {
  const code = normaliseCode(o.code);
  const g = code.length >= 6 ? ((await db.collection(GROUPS).findOne({ code })) as Doc | null) : null;
  // same message whether the code is wrong or the league has closed, so codes can't be probed
  const nope = { ok: false as const, error: "That code doesn't match an open group.", status: 404 };
  if (!g) return nope;
  const groupId = str(g.groupId); const leagueId = str(g.leagueId);
  if ((await db.collection(GROUP_MEMBERS).countDocuments({ groupId })) >= MAX_GROUP_MEMBERS && !(await db.collection(GROUP_MEMBERS).findOne({ groupId, fanId: o.fanId }))) return { ok: false, error: "That group is full.", status: 409 };
  const j = await joinLeague(db, o.fanId, leagueId, o.now);
  if (!j.ok) return nope;
  if (!(await db.collection(GROUP_MEMBERS).findOne({ groupId, fanId: o.fanId }))) await db.collection(GROUP_MEMBERS).insertOne({ groupId, leagueId, fanId: o.fanId, joinedAt: (o.now ?? new Date()).toISOString() });
  return { ok: true, group: { groupId, leagueId, name: str(g.name), members: await db.collection(GROUP_MEMBERS).countDocuments({ groupId }), mine: g.ownerFanId === o.fanId } };
}

/** Leaving removes you from the group. The owner leaving closes the group for everyone. */
export async function leaveGroup(db: Db, fanId: string, groupId: string): Promise<void> {
  const g = (await db.collection(GROUPS).findOne({ groupId })) as Doc | null;
  if (!g) return;
  if (g.ownerFanId === fanId) { await db.collection(GROUP_MEMBERS).deleteMany({ groupId }); await db.collection(GROUPS).deleteMany({ groupId }); return; }
  await db.collection(GROUP_MEMBERS).deleteMany({ groupId, fanId });
}

export async function isGroupMember(db: Db, fanId: string, groupId: string): Promise<boolean> {
  return Boolean(await db.collection(GROUP_MEMBERS).findOne({ groupId, fanId }));
}

/** Leaving a league also takes the fan out of its groups. */
export async function leaveLeagueGroups(db: Db, fanId: string, leagueId: string): Promise<void> {
  const mine = (await db.collection(GROUP_MEMBERS).find({ fanId, leagueId }).limit(100).toArray()) as Doc[];
  for (const m of mine) await leaveGroup(db, fanId, str(m.groupId));
}

/** Everything the fan holds in groups, for deleting their account. */
export async function removeFanFromGroups(db: Db, fanId: string): Promise<void> {
  const mine = (await db.collection(GROUP_MEMBERS).find({ fanId }).limit(1000).toArray()) as Doc[];
  for (const m of mine) await leaveGroup(db, fanId, str(m.groupId));
}
