// lib/people/directory.ts
// The lists behind the dashboard cards: active umpires, active technical officials and active coaches.
// Inactive people are never listed. Umpires and technical officials also show their next appointments.

import type { Db } from "mongodb";
import { classifyRoles } from "@/lib/members/roleClassification";
import { groupOf } from "@/lib/officiating/suitability";

export type PeopleKind = "umpires" | "technical-officials" | "coaches";
export const PEOPLE_KINDS: PeopleKind[] = ["umpires", "technical-officials", "coaches"];
export const KIND_TITLE: Record<PeopleKind, string> = { umpires: "Umpires", "technical-officials": "Technical Officials", coaches: "Coaches" };

export function isActiveMember(m: object): boolean {
  const st = String((m as { membership?: { status?: string } }).membership?.status ?? "").toLowerCase();
  return st === "active" || st === "life";
}

export function hasKind(kind: PeopleKind, roles: unknown): boolean {
  const rc = classifyRoles(Array.isArray(roles) ? roles.map(String) : []);
  return kind === "umpires" ? rc.isUmpire : kind === "technical-officials" ? rc.isTechnicalOfficial : rc.isCoach;
}

export interface Allocation {
  fixtureId: string;
  scheduledStart: string;
  round?: number | null;
  venueName?: string | null;
  slot: string;
  status: string;
}

/** The next few appointments for one person, soonest first. Declined slots and the wrong group (umpire vs technical) are skipped. */
export function nextAllocations(
  fixtures: Array<Record<string, unknown>>,
  idKeys: Set<string>,
  group: "umpire" | "technical",
  now: Date,
  limit = 3,
): Allocation[] {
  const out: Allocation[] = [];
  for (const f of fixtures) {
    const start = String(f.scheduledStart ?? "");
    if (!start || new Date(start).getTime() < now.getTime()) continue;
    const slots = Array.isArray(f.umpires) ? (f.umpires as Array<Record<string, unknown>>) : [];
    for (const s of slots) {
      if (!idKeys.has(String(s?.umpireId ?? ""))) continue;
      const type = String(s?.umpireType ?? "");
      if (groupOf(type) !== group) continue;
      const status = String(s?.allocationStatus ?? "assigned");
      if (status === "declined") continue;
      out.push({ fixtureId: String(f.fixtureId ?? ""), scheduledStart: start, round: (f.round as number) ?? null, venueName: (f.venueName as string) ?? null, slot: type || (group === "umpire" ? "Umpire" : "Technical"), status });
    }
  }
  out.sort((a, b) => a.scheduledStart.localeCompare(b.scheduledStart));
  return out.slice(0, limit);
}

/** Member query for a club or association, as the analytics screens scope it; no scope = everyone. */
export async function memberScopeQuery(db: Db, scope: "global" | "club" | "association", scopeId?: string | null): Promise<Record<string, unknown>> {
  if (scope === "club" && scopeId) return { $or: [{ "membership.clubId": scopeId }, { clubId: scopeId }] };
  if (scope === "association" && scopeId) {
    const clubs = await db.collection("clubs").find({ parentAssociationId: scopeId }, { projection: { id: 1, clubId: 1 } }).toArray();
    const clubIds = clubs.map((c) => c.id ?? c.clubId).filter(Boolean);
    return { $or: [{ "membership.associationId": scopeId }, { associationId: scopeId }, { "membership.clubId": { $in: clubIds } }, { clubId: { $in: clubIds } }] };
  }
  return {};
}

export interface PersonRow {
  memberId: string;
  name: string;
  clubName: string;
  email: string;
  phone: string;
  level?: string;
  allocations: Allocation[];
}

export async function loadPeople(db: Db, kind: PeopleKind, scopeQuery: Record<string, unknown>, now = new Date()): Promise<PersonRow[]> {
  const members = (await db.collection("members").find({ ...scopeQuery, "membership.status": { $in: ["Active", "active", "Life", "life"] } }).toArray())
    .filter((m) => isActiveMember(m) && hasKind(kind, m.roles));

  const clubNames = new Map<string, string>();
  for (const c of await db.collection("clubs").find({}, { projection: { id: 1, clubId: 1, name: 1 } }).limit(5000).toArray()) {
    for (const k of [c.id, c.clubId]) if (k) clubNames.set(String(k), String(c.name ?? ""));
  }

  const official = kind !== "coaches";
  const keys = new Map<string, Set<string>>();
  const registered = new Map<string, { any: boolean; active: boolean; level?: string }>();
  let fixtures: Array<Record<string, unknown>> = [];
  if (official && members.length) {
    const ids = members.map((m) => String(m.memberId));
    const regs = await db.collection("association_official_register").find({ memberId: { $in: ids } }).toArray();
    for (const m of members) keys.set(String(m.memberId), new Set([String(m.memberId)]));
    for (const r of regs) {
      const id = String(r.memberId);
      const cur = registered.get(id) ?? { any: false, active: false };
      cur.any = true;
      if (r.isActive !== false) { cur.active = true; cur.level = cur.level ?? (r.level ?? r.qualificationLevel ?? r.tier) as string | undefined; }
      registered.set(id, cur);
      if (r.isActive !== false && typeof r.umpireNumber === "string" && r.umpireNumber.trim()) keys.get(id)?.add(r.umpireNumber.trim());
    }
    const all = [...new Set([...keys.values()].flatMap((s) => [...s]))];
    fixtures = (await db.collection("league_fixtures")
      .find({ umpires: { $elemMatch: { umpireId: { $in: all } } }, scheduledStart: { $gte: now.toISOString() } })
      .sort({ scheduledStart: 1 }).limit(5000).toArray()) as Array<Record<string, unknown>>;
  }

  const rows: PersonRow[] = [];
  for (const m of members) {
    const id = String(m.memberId);
    // On the official register but every entry switched off = not currently an official
    const reg = registered.get(id);
    if (official && reg?.any && !reg.active) continue;
    const pi = m.personalInfo ?? {};
    const ct = m.contact ?? {};
    const clubId = String(m.membership?.clubId ?? m.clubId ?? "");
    rows.push({
      memberId: id,
      name: [pi.firstName, pi.lastName].filter(Boolean).join(" ") || String(pi.displayName ?? id),
      clubName: String(m.membership?.clubName ?? clubNames.get(clubId) ?? ""),
      email: String(ct.primaryEmail ?? ct.email ?? ""),
      phone: String(ct.mobile ?? ct.phone ?? ""),
      level: reg?.level ? String(reg.level) : undefined,
      allocations: official ? nextAllocations(fixtures, keys.get(id) ?? new Set([id]), kind === "umpires" ? "umpire" : "technical", now) : [],
    });
  }
  rows.sort((a, b) => a.name.localeCompare(b.name));
  return rows;
}
