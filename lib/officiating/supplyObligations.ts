// lib/officiating/supplyObligations.ts — what each participating association must supply to a competition or tournament:
// a number of suitably accredited umpires and technical officials. Shortfalls can lead to a penalty (a fine, a team
// suspension, or ladder points off), which a coordinator proposes and the competition administrator applies or waives.
import type { Db } from "mongodb";
import { APPOINTMENTS_COL, participatingAssociations } from "@/lib/officiating/technicalPositions";
import { REGISTER_COL as TECH_REG } from "@/lib/officiating/technicalRegister";
import { loadUmpireHomes } from "@/lib/officiating/resolveUmpireDisplay";
import { loadLadder } from "@/lib/credentials/access";
import { isCurrent, type CredentialLike } from "@/lib/credentials/rules";

type Doc = Record<string, unknown>;
export const PENALTIES_COL = "association_supply_penalties";
export const INVOICES_COL = "association_invoices";

export interface SupplyRequirements { umpires: number; technical: number; umpireMinLevel?: string | null; technicalMinLevel?: string | null }
export const NO_SUPPLY: SupplyRequirements = { umpires: 0, technical: 0, umpireMinLevel: null, technicalMinLevel: null };

export function validSupply(raw: unknown): { ok: true; value: SupplyRequirements } | { ok: false; error: string } {
  const o = (raw ?? {}) as Doc;
  const n = (v: unknown) => (v === undefined || v === "" ? 0 : Number(v));
  const umpires = n(o.umpires), technical = n(o.technical);
  for (const v of [umpires, technical]) if (!Number.isInteger(v) || v < 0 || v > 50) return { ok: false, error: "Numbers to supply must be whole numbers from 0 to 50." };
  const lvl = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 60) : null);
  return { ok: true, value: { umpires, technical, umpireMinLevel: lvl(o.umpireMinLevel), technicalMinLevel: lvl(o.technicalMinLevel) } };
}

export interface Supplied { umpires: number; technical: number }
export interface SupplyRow { associationId: string; required: Supplied; supplied: Supplied; shortUmpires: number; shortTechnical: number; met: boolean }

/** Pure: shortfall per association. `suppliedBy` has the accredited, engaged people already counted per association. */
export function supplyRows(req: SupplyRequirements, associations: string[], suppliedBy: Map<string, Supplied>): SupplyRow[] {
  return associations.map((associationId) => {
    const s = suppliedBy.get(associationId) ?? { umpires: 0, technical: 0 };
    const shortUmpires = Math.max(0, req.umpires - s.umpires), shortTechnical = Math.max(0, req.technical - s.technical);
    return { associationId, required: { umpires: req.umpires, technical: req.technical }, supplied: s, shortUmpires, shortTechnical, met: shortUmpires === 0 && shortTechnical === 0 };
  });
}

async function accredited(db: Db, hostAssociationId: string, kind: "umpire" | "technical", memberIds: string[], minLevel: string | null | undefined, now: Date): Promise<Set<string>> {
  if (!memberIds.length) return new Set();
  if (!minLevel) return new Set(memberIds);
  const ladder = await loadLadder(db, hostAssociationId, kind);
  const need = ladder.find((l) => l.key === minLevel)?.rank ?? 0;
  const creds = (await db.collection("member_credentials").find({ memberId: { $in: memberIds }, kind, status: "verified" }).limit(5000).toArray()) as unknown as (CredentialLike & { memberId: string })[];
  const ok = new Set<string>();
  for (const c of creds) {
    const rank = ladder.find((l) => l.key === c.levelKey)?.rank ?? c.levelRank ?? 0;
    if (isCurrent(c, now) && rank >= need) ok.add(c.memberId);
  }
  return ok;
}

/** Who each association has actually put into this competition: engaged (not declined) and holding the required level now. */
export async function suppliedByAssociation(db: Db, sc: Doc, req: SupplyRequirements, now = new Date()): Promise<{ associations: string[]; supplied: Map<string, Supplied> }> {
  const id = String(sc.seasonCompetitionId), host = String(sc.owningAssociationId);
  const associations = await participatingAssociations(db, { seasonCompetitionId: id, owningAssociationId: host, participatingAssociationIds: (sc.participatingAssociationIds as string[] | undefined) ?? [], _rep: sc._rep === true });
  if (sc._rep) return suppliedForTournament(db, sc, req, associations, now);
  const fx = (await db.collection("league_fixtures").find({ seasonCompetitionId: id }, { projection: { umpires: 1 } }).limit(3000).toArray()) as Doc[];
  const umpireIds = new Set<string>(), techIds = new Set<string>();
  for (const f of fx) for (const s of (Array.isArray(f.umpires) ? (f.umpires as Doc[]) : [])) {
    if (!s.umpireId || s.allocationStatus === "declined") continue;
    (s.roleKey ? techIds : umpireIds).add(String(s.umpireId));
  }
  const appts = (await db.collection(APPOINTMENTS_COL).find({ seasonCompetitionId: id, status: { $ne: "declined" } }, { projection: { memberId: 1 } }).limit(1000).toArray()) as Doc[];
  for (const a of appts) techIds.add(String(a.memberId));

  const homes = await loadUmpireHomes(db, [...umpireIds]);
  const techRows = techIds.size ? ((await db.collection(TECH_REG).find({ memberId: { $in: [...techIds] }, isActive: { $ne: false } }, { projection: { memberId: 1, associationId: 1 } }).limit(3000).toArray()) as Doc[]) : [];
  const okU = await accredited(db, host, "umpire", [...umpireIds], req.umpireMinLevel, now);
  const okT = await accredited(db, host, "technical", [...techIds], req.technicalMinLevel, now);

  const supplied = new Map<string, Supplied>();
  const bump = (a: string, k: keyof Supplied) => supplied.set(a, { ...(supplied.get(a) ?? { umpires: 0, technical: 0 }), [k]: (supplied.get(a)?.[k] ?? 0) + 1 });
  for (const u of umpireIds) if (okU.has(u)) { const a = homes.get(u)?.[0]?.associationId; if (a) bump(a, "umpires"); }
  const seen = new Set<string>();
  for (const r of techRows) { const m = String(r.memberId), a = String(r.associationId); if (okT.has(m) && !seen.has(`${a}|${m}`)) { seen.add(`${a}|${m}`); bump(a, "technical"); } }
  return { associations, supplied };
}

export type PenaltyKind = "fine" | "team_suspension" | "points_deduction";
export interface PenaltyInput { associationId: string; kind: PenaltyKind; reason: string; amountCents?: number; teamId?: string; points?: number }

export function validPenalty(raw: unknown, participants: string[]): { ok: true; value: PenaltyInput } | { ok: false; error: string } {
  const o = (raw ?? {}) as Doc;
  const associationId = String(o.associationId ?? ""), kind = o.kind, reason = String(o.reason ?? "").trim();
  if (!participants.includes(associationId)) return { ok: false, error: "That association is not taking part in this competition." };
  if (reason.length < 3 || reason.length > 500) return { ok: false, error: "A reason is required." };
  if (kind === "fine") {
    const c = Number(o.amountCents);
    if (!Number.isInteger(c) || c <= 0 || c > 1_000_000_00) return { ok: false, error: "Enter the fine as a positive amount." };
    return { ok: true, value: { associationId, kind, reason, amountCents: c } };
  }
  const teamId = String(o.teamId ?? "").trim();
  if (!teamId) return { ok: false, error: "Choose the team." };
  if (kind === "team_suspension") return { ok: true, value: { associationId, kind, reason, teamId } };
  if (kind === "points_deduction") {
    const p = Number(o.points);
    if (!Number.isInteger(p) || p < 1 || p > 100) return { ok: false, error: "Points to deduct must be a whole number from 1 to 100." };
    return { ok: true, value: { associationId, kind, reason, teamId, points: p } };
  }
  return { ok: false, error: "Choose a fine, a team suspension or a points deduction." };
}

/** A tournament engages officials by appointment: umpires (role "umpire") and technical roles, each counted for the association they belong to. */
async function suppliedForTournament(db: Db, sc: Doc, req: SupplyRequirements, associations: string[], now: Date): Promise<{ associations: string[]; supplied: Map<string, Supplied> }> {
  const id = String(sc.seasonCompetitionId), host = String(sc.owningAssociationId);
  const appts = (await db.collection(APPOINTMENTS_COL).find({ seasonCompetitionId: id, status: { $ne: "declined" } }, { projection: { memberId: 1, roleKey: 1, memberAssociationId: 1 } }).limit(2000).toArray()) as Doc[];
  const umpireIds = [...new Set(appts.filter((a) => a.roleKey === "umpire").map((a) => String(a.memberId)))];
  const techIds = [...new Set(appts.filter((a) => a.roleKey !== "umpire").map((a) => String(a.memberId)))];
  const okU = await accredited(db, host, "umpire", umpireIds, req.umpireMinLevel, now);
  const okT = await accredited(db, host, "technical", techIds, req.technicalMinLevel, now);
  const supplied = new Map<string, Supplied>();
  const seen = new Set<string>();
  for (const a of appts) {
    const m = String(a.memberId), assoc = String(a.memberAssociationId ?? ""), umpire = a.roleKey === "umpire";
    const key = `${umpire ? "u" : "t"}|${assoc}|${m}`;
    if (!assoc || seen.has(key) || !(umpire ? okU : okT).has(m)) continue;
    seen.add(key);
    const cur = supplied.get(assoc) ?? { umpires: 0, technical: 0 };
    supplied.set(assoc, umpire ? { ...cur, umpires: cur.umpires + 1 } : { ...cur, technical: cur.technical + 1 });
  }
  return { associations, supplied };
}
