// lib/teams/financialCheck.ts — who is a financial, registered member this season. A person counts if they hold an active/financial
// registration for the season, or their membership record is active/financial (and, when it names a season, that season is this one or later).
import { findActiveRegistrations, seasonKeys } from "@/lib/registrations/activeRegistrations";
import type { Db } from "mongodb";

const OK = ["active", "financial", "Active", "Financial"];

/** Pure test of a member record. */
export function memberIsFinancial(m: { membership?: { status?: unknown; seasonYear?: unknown } } | null | undefined, year: number): boolean {
  const st = String(m?.membership?.status ?? "");
  if (!OK.includes(st)) return false;
  const sy = Number(m?.membership?.seasonYear);
  return !Number.isFinite(sy) || sy === 0 || sy >= year;
}

/** Of these members, the ones who are NOT financial and registered. */
export async function notFinancial(db: Db, memberIds: string[], now: Date = new Date()): Promise<string[]> {
  const ids = [...new Set(memberIds)];
  if (!ids.length) return [];
  const year = now.getFullYear();
  const [members, regs] = await Promise.all([
    db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, membership: 1 } }).toArray(),
    findActiveRegistrations(db, { memberId: { $in: ids }, seasonYear: { $in: seasonKeys(year) } }, { memberId: 1 }),
  ]);
  const registered = new Set(regs.map((r) => String(r.memberId)));
  const byId = new Map(members.map((m) => [String(m.memberId), m]));
  return ids.filter((id) => !registered.has(id) && !memberIsFinancial(byId.get(id) as never, year));
}
