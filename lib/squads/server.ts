// lib/squads/server.ts — the database side of squads with cuts (rules: rules.ts). Collection `squad_pools`.
import type { Db } from "mongodb";
import { guardianIdsFor, isMinor } from "@/lib/access/guardians";
import { notifyMember } from "@/lib/exemptions/notify";
import { notFinancial } from "@/lib/teams/financialCheck";
import { unavailableOnDay } from "@/lib/member/availabilityLookup";
import { clubRefsUnder, descendantAssociationIds } from "@/lib/surveys/audience";
import { addPlayers, cutAt, eligibilityProblem, type Pick, type Pool, type PoolPlayer, type R } from "@/lib/squads/rules";

export const POOLS = "squad_pools";
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export interface Scope { type: "association" | "club"; id: string }
export interface Found { memberId: string; name: string; dateOfBirth: string | null; gender: string | null; club?: string; financial: boolean }

const strip = (d: Doc): Pool => { const { _id, ...rest } = d; void _id; return rest as unknown as Pool; };
const nameOf = (m: Doc) => `${m.personalInfo?.firstName ?? m.firstName ?? ""} ${m.personalInfo?.lastName ?? m.lastName ?? ""}`.trim() || String(m.memberId);

export async function loadPool(db: Db, poolId: string): Promise<Pool | null> { const d = await db.collection(POOLS).findOne({ poolId }); return d ? strip(d as Doc) : null; }
export async function savePool(db: Db, pool: Pool, now = new Date()): Promise<void> { await db.collection(POOLS).replaceOne({ poolId: pool.poolId }, { ...pool, updatedAt: now.toISOString() }, { upsert: true }); }
export async function listPools(db: Db, s: Scope): Promise<Pool[]> {
  const rows = (await db.collection(POOLS).find({ scopeType: s.type, scopeId: s.id }).sort({ createdAt: -1 }).limit(100).toArray()) as Doc[];
  return rows.map(strip);
}

/** The club ids whose members belong to this scope (a club, or every club under an association). */
async function clubRefs(db: Db, s: Scope): Promise<string[]> {
  if (s.type === "club") return [s.id];
  const assoc = (await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1 } }).limit(1000).toArray()) as Doc[];
  return clubRefsUnder(db, descendantAssociationIds(assoc as never, s.id));
}

/** Members of the scope matching a name or member number, with whether they are financial. */
export async function findMembers(db: Db, s: Scope, text: string, now = new Date()): Promise<Found[]> {
  const t = text.trim();
  if (t.length < 2) return [];
  const refs = await clubRefs(db, s);
  if (!refs.length) return [];
  const rx = new RegExp(t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
  const rows = (await db.collection("members").find({
    $and: [{ $or: [{ "membership.clubId": { $in: refs } }, { clubId: { $in: refs } }] }, { $or: [{ "personalInfo.firstName": rx }, { "personalInfo.lastName": rx }, { memberId: rx }] }],
  }, { projection: { memberId: 1, personalInfo: 1, firstName: 1, lastName: 1, membership: 1, clubId: 1 } }).limit(25).toArray()) as Doc[];
  const bad = new Set(await notFinancial(db, rows.map((r) => String(r.memberId)), now));
  return rows.map((m) => ({ memberId: String(m.memberId), name: nameOf(m), dateOfBirth: m.personalInfo?.dateOfBirth ? String(m.personalInfo.dateOfBirth) : null, gender: m.personalInfo?.gender ?? null, club: m.membership?.clubId ?? m.clubId, financial: !bad.has(String(m.memberId)) }));
}

/** Adds people to the current stage: only members of this scope who are financial and eligible; the rest come back with a reason. */
export async function addByIds(db: Db, pool: Pool, memberIds: string[], now = new Date()): Promise<{ result: R; rejected: { memberId: string; name: string; reason: string }[] }> {
  const ids = [...new Set(memberIds)];
  const refs = await clubRefs(db, { type: pool.scopeType, id: pool.scopeId });
  const rows = ids.length ? ((await db.collection("members").find({ memberId: { $in: ids }, $or: [{ "membership.clubId": { $in: refs } }, { clubId: { $in: refs } }] }, { projection: { memberId: 1, personalInfo: 1, firstName: 1, lastName: 1 } }).toArray()) as Doc[]) : [];
  const byId = new Map(rows.map((m) => [String(m.memberId), m]));
  const unfin = new Set(await notFinancial(db, [...byId.keys()], now));
  const good: PoolPlayer[] = [], rejected: { memberId: string; name: string; reason: string }[] = [];
  for (const id of ids) {
    const m = byId.get(id);
    if (!m) { rejected.push({ memberId: id, name: id, reason: `Not a member of ${pool.scopeType === "club" ? "this club" : "a club in this association"}.` }); continue; }
    const p: PoolPlayer = { memberId: id, name: nameOf(m), keeper: false, dateOfBirth: m.personalInfo?.dateOfBirth ? String(m.personalInfo.dateOfBirth) : null, gender: m.personalInfo?.gender ?? null };
    if (unfin.has(id)) { rejected.push({ memberId: id, name: p.name, reason: "Not a financial, registered member this season." }); continue; }
    const e = eligibilityProblem(pool, p);
    if (e) { rejected.push({ memberId: id, name: p.name, reason: e }); continue; }
    good.push(p);
  }
  return { result: good.length ? addPlayers(pool, good) : { ok: true, pool }, rejected };
}

/** Tells people (a child's guardians, not the child) about a squad decision. */
export async function tell(db: Db, memberIds: string[], n: { key: string; title: string; message: string }): Promise<number> {
  const who = new Set<string>();
  if (memberIds.length) {
    const rows = (await db.collection("members").find({ memberId: { $in: memberIds } }, { projection: { memberId: 1, personalInfo: 1, family: 1, relatedPersons: 1, guardians: 1 } }).toArray()) as Doc[];
    const seen = new Set(rows.map((r) => String(r.memberId)));
    for (const id of memberIds) if (!seen.has(id)) who.add(id);
    for (const m of rows) {
      if (isMinor(m.personalInfo?.dateOfBirth)) for (const g of await guardianIdsFor(db, m)) who.add(g);
      else who.add(String(m.memberId));
    }
  }
  for (const id of who) await notifyMember(db, id, { key: `${n.key}:${id}`, type: "squad", title: n.title, message: n.message, link: "/admin/dashboard" });
  return who.size;
}

/** After a stage is confirmed: those who go through, and those cut. */
export async function tellStage(db: Db, pool: Pool, index: number): Promise<void> {
  const st = pool.stages[index];
  const cut = cutAt(pool, index);
  await tell(db, st.memberIds, { key: `${pool.poolId}:s${index}:in`, title: `${pool.name}: you're through`, message: `You're in ${st.name} for ${pool.name}.` });
  if (cut.length) await tell(db, cut, { key: `${pool.poolId}:s${index}:out`, title: `${pool.name}: selection result`, message: `Thank you for taking part in ${pool.name}. You haven't been selected for ${st.name}.` });
}

const plusDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Of these people, who has marked themselves unavailable on the Saturday or Sunday of the week starting `weekOf` (a Monday). */
export async function unavailableForWeek(db: Db, memberIds: string[], weekOf: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(weekOf)) return out;
  for (const day of [plusDays(weekOf, 5), plusDays(weekOf, 6)]) {
    for (const [id, e] of await unavailableOnDay(db, memberIds, day)) if (!out.has(id)) out.set(id, e.note || "Marked unavailable");
  }
  return out;
}

/** Tells the players and the reserves of teams that have just been named. Reserves are told they are on call. */
export async function tellWeek(db: Db, pool: Pool, picks: Pick[]): Promise<void> {
  for (const k of picks) {
    await tell(db, k.memberIds, { key: `${pool.poolId}:${k.weekOf}:${k.teamName}`, title: `${pool.name}: team selected`, message: `You're picked for ${k.teamName}, week of ${k.weekOf}.` });
    if (k.reserveIds?.length) await tell(db, k.reserveIds, { key: `${pool.poolId}:${k.weekOf}:${k.teamName}:r`, title: `${pool.name}: reserve`, message: `You're a reserve for ${k.teamName}, week of ${k.weekOf}. Please keep the weekend free in case you're needed.` });
  }
}
