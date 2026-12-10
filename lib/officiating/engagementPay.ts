// lib/officiating/engagementPay.ts — paying officials for being at a tournament, and for competition-wide roles.
//
// Tournament: one standard fee per day for every official, whatever their role, plus per diem, travel, accommodation and
// other costs. Each official's OWN association pays; an official who is there for another association is that
// association's cost to organise, not the host's.
// Competition: a competition-wide role (e.g. Competition Director) is paid a fee for the season by the host association.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { spanOfStarts } from "@/lib/officiating/officialRules";
import { loadUmpireHomes } from "@/lib/officiating/resolveUmpireDisplay";
import { APPOINTMENTS_COL } from "@/lib/officiating/technicalPositions";
import { REGISTER_COL as TECH_REG, loadTechRoles } from "@/lib/officiating/technicalRegister";
import { TECH_PAY_COL, techRateFor, type TechRate } from "@/lib/officiating/technicalPay";
import { resolveTiers } from "@/lib/officiating/payTier";

type Doc = Record<string, unknown>;
export const ENGAGEMENT_COL = "official_engagement_pay";
export const FUNDING_COL = "official_pay_funding";

export interface TournamentFees { dailyFeeCents: number; perDiemCentsPerDay: number }
export const NO_FEES: TournamentFees = { dailyFeeCents: 0, perDiemCentsPerDay: 0 };

export function validFees(raw: unknown): { ok: true; value: TournamentFees } | { ok: false; error: string } {
  const o = (raw ?? {}) as Doc;
  const a = Number(o.dailyFeeCents ?? 0), b = Number(o.perDiemCentsPerDay ?? 0);
  for (const v of [a, b]) if (!Number.isInteger(v) || v < 0 || v > 10_000_00) return { ok: false, error: "Amounts must be whole cents from 0 to $10,000." };
  return { ok: true, value: { dailyFeeCents: a, perDiemCentsPerDay: b } };
}

/** Days from the first to the last day inclusive. */
export function daysInSpan(span: { fromDay: string; toDay: string } | null): number {
  if (!span) return 0;
  const ms = Date.parse(`${span.toDay}T00:00:00Z`) - Date.parse(`${span.fromDay}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.round(ms / 86400000) + 1 : 0;
}

export interface Costs { days: number; dailyFeeCents: number; perDiemCents: number; travelCents: number; accommodationCents: number; otherCents: number }
export const totalOf = (c: Costs): number => c.days * c.dailyFeeCents + c.perDiemCents + c.travelCents + c.accommodationCents + c.otherCents;

/** Daily fee and per diem from the tournament's standard rates; the expense claims start at zero for the paying association to fill in. */
export function tournamentCosts(fees: TournamentFees, days: number, prior?: Partial<Costs>): Costs {
  const d = prior?.days ?? days;
  return { days: d, dailyFeeCents: fees.dailyFeeCents, perDiemCents: prior?.perDiemCents ?? d * fees.perDiemCentsPerDay, travelCents: prior?.travelCents ?? 0, accommodationCents: prior?.accommodationCents ?? 0, otherCents: prior?.otherCents ?? 0 };
}

export function validCosts(raw: unknown): { ok: true; value: Partial<Costs> } | { ok: false; error: string } {
  const o = (raw ?? {}) as Doc, out: Partial<Costs> = {};
  for (const k of ["days", "perDiemCents", "travelCents", "accommodationCents", "otherCents"] as const) {
    if (o[k] === undefined) continue;
    const v = Number(o[k]);
    if (!Number.isInteger(v) || v < 0 || v > (k === "days" ? 60 : 1_000_000_00)) return { ok: false, error: `${k} is not a valid amount.` };
    out[k] = v;
  }
  return { ok: true, value: out };
}

export interface Engaged { memberId: string; displayName: string; kind: "umpire" | "technical"; homeAssociationId: string }

/** Everyone engaged at the competition: allocated (not declined or no-show) to a match, or appointed to a role. */
export async function engagedOfficials(db: Db, sc: Doc): Promise<{ officials: Engaged[]; days: number }> {
  const id = String(sc.seasonCompetitionId), host = String(sc.owningAssociationId);
  if (sc._rep) return engagedAtRepTournament(db, sc);
  const fx = (await db.collection("league_fixtures").find({ seasonCompetitionId: id, status: { $ne: "cancelled" } }, { projection: { umpires: 1, scheduledStart: 1 } }).limit(3000).toArray()) as Doc[];
  const umpires = new Map<string, string>(), tech = new Map<string, string>();
  for (const f of fx) for (const s of (Array.isArray(f.umpires) ? (f.umpires as Doc[]) : [])) {
    if (!s.umpireId || s.allocationStatus === "declined" || s.attendance === "no_show") continue;
    (s.roleKey ? tech : umpires).set(String(s.umpireId), String(s.name ?? s.umpireId));
  }
  const appts = (await db.collection(APPOINTMENTS_COL).find({ seasonCompetitionId: id, status: { $ne: "declined" } }, { projection: { memberId: 1, displayName: 1 } }).limit(1000).toArray()) as Doc[];
  for (const a of appts) tech.set(String(a.memberId), String(a.displayName ?? a.memberId));

  const homes = await loadUmpireHomes(db, [...umpires.keys()]);
  const techRows = tech.size ? ((await db.collection(TECH_REG).find({ memberId: { $in: [...tech.keys()] }, isActive: { $ne: false } }, { projection: { memberId: 1, associationId: 1, displayName: 1 } }).limit(3000).toArray()) as Doc[]) : [];
  const out = new Map<string, Engaged>();
  for (const [m, name] of umpires) out.set(m, { memberId: m, displayName: name, kind: "umpire", homeAssociationId: homes.get(m)?.find((h) => h.associationId === host)?.associationId ?? homes.get(m)?.[0]?.associationId ?? host });
  for (const [m, name] of tech) if (!out.has(m)) {
    const rows = techRows.filter((r) => r.memberId === m);
    const r = rows.find((x) => x.associationId === host) ?? rows[0];
    out.set(m, { memberId: m, displayName: String(r?.displayName ?? name), kind: "technical", homeAssociationId: String(r?.associationId ?? host) });
  }
  return { officials: [...out.values()], days: daysInSpan(spanOfStarts(fx.map((f) => f.scheduledStart as string))) };
}

/**
 * Creates or refreshes the pay lines. A line still pending keeps the expenses its association has entered; paid ones are never touched.
 * Tournament: one line per official. Otherwise: one per competition-wide appointment, priced from the technical schedule.
 */
export async function generateEngagementPay(db: Db, sc: Doc, tournament: boolean, by: string): Promise<{ created: number; updated: number; unpriced: number }> {
  const id = String(sc.seasonCompetitionId), host = String(sc.owningAssociationId);
  const now = new Date().toISOString();
  const res = { created: 0, updated: 0, unpriced: 0 };
  if (tournament) {
    const fees = (sc.officialFees as TournamentFees | undefined) ?? NO_FEES;
    const { officials, days } = await engagedOfficials(db, sc);
    for (const o of officials) {
      const key = { seasonCompetitionId: id, memberId: o.memberId, type: "tournament" };
      const ex = (await db.collection(ENGAGEMENT_COL).findOne(key)) as Doc | null;
      if (ex && ex.status !== "pending") continue;
      const prior = ex ? { days: Number(ex.days), perDiemCents: Number(ex.perDiemCents), travelCents: Number(ex.travelCents), accommodationCents: Number(ex.accommodationCents), otherCents: Number(ex.otherCents) } : undefined;
      const c = tournamentCosts(fees, days, prior);
      const doc = { ...c, totalCents: totalOf(c), payerAssociationId: o.homeAssociationId, displayName: o.displayName, officialKind: o.kind, updatedAt: now };
      if (ex) { await db.collection(ENGAGEMENT_COL).updateOne(key, { $set: doc }); res.updated++; }
      else { await db.collection(ENGAGEMENT_COL).insertOne({ payId: `eng-${randomUUID()}`, ...key, owningAssociationId: host, ...doc, status: "pending", createdAt: now, createdBy: by }); res.created++; }
    }
    return res;
  }
  const appts = (await db.collection(APPOINTMENTS_COL).find({ seasonCompetitionId: id, status: { $ne: "declined" } }).limit(1000).toArray()) as Doc[];
  if (!appts.length) return res;
  const rates = (((await db.collection(TECH_PAY_COL).findOne({ associationId: host })) as Doc | null)?.competitionRates as TechRate[] | undefined) ?? [];
  const labels = new Map((await loadTechRoles(db, host)).map((r) => [r.key, r.label]));
  const tiers = await resolveTiers(db, host, appts.map((a) => ({ umpireId: String(a.memberId) })), [...new Set(rates.map((r) => r.qualificationTier))], "community", new Date(), "technical");
  for (const a of appts) {
    const t = tiers.get(String(a.memberId)) ?? { tier: "community", source: "default" };
    const rate = techRateFor(rates, String(a.roleKey), t.tier);
    if (!rate) { res.unpriced++; continue; }
    const key = { seasonCompetitionId: id, memberId: String(a.memberId), type: `role:${String(a.roleKey)}` };
    const ex = (await db.collection(ENGAGEMENT_COL).findOne(key)) as Doc | null;
    if (ex && ex.status !== "pending") continue;
    const doc = { days: 0, dailyFeeCents: 0, perDiemCents: 0, travelCents: 0, accommodationCents: 0, otherCents: 0, totalCents: rate.amountCents, qualificationTier: t.tier, roleLabel: labels.get(String(a.roleKey)) ?? String(a.roleKey), payerAssociationId: host, displayName: String(a.displayName ?? a.memberId), officialKind: "technical", updatedAt: now };
    if (ex) { await db.collection(ENGAGEMENT_COL).updateOne(key, { $set: doc }); res.updated++; }
    else { await db.collection(ENGAGEMENT_COL).insertOne({ payId: `eng-${randomUUID()}`, ...key, owningAssociationId: host, ...doc, status: "pending", createdAt: now, createdBy: by }); res.created++; }
  }
  return res;
}

/** How an association covers what it owes for its officials at a tournament. */
export interface Funding { mode: "annual_fees" | "player_levy"; playerCount?: number }
/** The levy each representing player would pay to cover the total, rounded up to the cent. */
export function levyPerPlayerCents(totalCents: number, playerCount: number): number {
  return playerCount > 0 && totalCents > 0 ? Math.ceil(totalCents / playerCount) : 0;
}

/** A representative tournament engages officials by appointment (umpires and technical roles); each is paid for every day of the tournament. */
async function engagedAtRepTournament(db: Db, sc: Doc): Promise<{ officials: Engaged[]; days: number }> {
  const id = String(sc.seasonCompetitionId);
  const appts = (await db.collection(APPOINTMENTS_COL).find({ seasonCompetitionId: id, status: { $ne: "declined" } }, { projection: { memberId: 1, displayName: 1, roleKey: 1, memberAssociationId: 1 } }).limit(2000).toArray()) as Doc[];
  const out = new Map<string, Engaged>();
  for (const a of appts) {
    const m = String(a.memberId);
    if (out.has(m)) continue; // one fee per person, whatever their role or how many roles they hold
    out.set(m, { memberId: m, displayName: String(a.displayName ?? m), kind: a.roleKey === "umpire" ? "umpire" : "technical", homeAssociationId: String(a.memberAssociationId ?? sc.owningAssociationId) });
  }
  const from = String(sc.startDate ?? "").slice(0, 10), to = String(sc.endDate ?? "").slice(0, 10);
  return { officials: [...out.values()], days: from && to ? daysInSpan({ fromDay: from, toDay: to }) : 0 };
}
