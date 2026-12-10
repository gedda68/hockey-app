// lib/officiating/allocatorAlerts.ts — loads what the people who allocate officials need to hear about: matches in the
// next three weeks that lost an official (declined, or no reply by the deadline) or have officials saying they can do
// it, and still have a spot to fill. Feeds the notification engine.
import type { Db } from "mongodb";
import { hasLapsed } from "@/lib/officiating/acceptDeadline";
import { INTEREST_COL, openSlots } from "@/lib/officiating/openMatches";
import { FIELD_UMPIRES, hasReserve, reserveRequirementFor } from "@/lib/officiating/reserveRule";
import { normalizeMemberRoles } from "@/lib/auth/memberRoles";
import { getEffectivePermissions, type RoleAssignment } from "@/lib/types/roles";
import type { AllocatorAlertLike } from "@/lib/notifications/candidates";

type Doc = Record<string, unknown>;

/** The associations this person can allocate officials in (all of them for a global administrator). */
export function allocatorScopeOf(assignments: RoleAssignment[]): { all: boolean; associationIds: string[] } {
  return permissionScopeOf(assignments, "competitions.fixtures");
}

/** The associations in which these role assignments carry a permission (all of them for a global administrator). */
export function permissionScopeOf(assignments: RoleAssignment[], permission: string): { all: boolean; associationIds: string[] } {
  let all = false;
  const ids = new Set<string>();
  for (const a of assignments) {
    if (!a || a.active === false || !(getEffectivePermissions([a]) as Set<string>).has(permission)) continue;
    if (a.scopeType === "global" || a.role === "super-admin") all = true;
    else if (a.scopeType === "association" && a.scopeId) ids.add(a.scopeId);
  }
  return { all, associationIds: [...ids] };
}

export async function allocatorScope(db: Db, memberId: string): Promise<{ all: boolean; associationIds: string[] }> {
  return permissionScope(db, memberId, "competitions.fixtures");
}

/** The clubs in which this person's role assignments carry a permission. */
export async function clubScope(db: Db, memberId: string, permission: string): Promise<string[]> {
  const [users, member] = await Promise.all([
    db.collection("users").find({ memberId, active: { $ne: false } }, { projection: { role: 1, roles: 1, clubId: 1 } }).limit(5).toArray() as Promise<Doc[]>,
    db.collection("members").findOne({ memberId }, { projection: { roles: 1 } }) as Promise<Doc | null>,
  ]);
  const assignments: RoleAssignment[] = [...normalizeMemberRoles(member?.roles)];
  for (const u of users) {
    if (Array.isArray(u.roles) && u.roles.length) assignments.push(...(u.roles as RoleAssignment[]));
    else if (u.role && u.clubId) assignments.push({ role: u.role as RoleAssignment["role"], scopeType: "club", scopeId: u.clubId as string, grantedAt: "", active: true });
  }
  const ids = new Set<string>();
  for (const a of assignments) if (a && a.active !== false && a.scopeType === "club" && a.scopeId && (getEffectivePermissions([a]) as Set<string>).has(permission)) ids.add(a.scopeId);
  return [...ids];
}

export async function permissionScope(db: Db, memberId: string, permission: string): Promise<{ all: boolean; associationIds: string[] }> {
  const [users, member] = await Promise.all([
    db.collection("users").find({ memberId, active: { $ne: false } }, { projection: { role: 1, roles: 1, associationId: 1 } }).limit(5).toArray() as Promise<Doc[]>,
    db.collection("members").findOne({ memberId }, { projection: { roles: 1 } }) as Promise<Doc | null>,
  ]);
  const assignments: RoleAssignment[] = [...normalizeMemberRoles(member?.roles)];
  for (const u of users) {
    if (Array.isArray(u.roles) && u.roles.length) assignments.push(...(u.roles as RoleAssignment[]));
    else if (u.role) assignments.push({ role: u.role as RoleAssignment["role"], scopeType: u.associationId ? "association" : "global", scopeId: u.associationId as string | undefined, grantedAt: "", active: true });
  }
  return permissionScopeOf(assignments, permission);
}

export async function allocatorAlertRows(db: Db, memberId: string, now: Date): Promise<AllocatorAlertLike[]> {
  const scope = await allocatorScope(db, memberId);
  if (!scope.all && !scope.associationIds.length) return [];
  const fixtures = (await db.collection("league_fixtures").find({
    ...(scope.all ? {} : { owningAssociationId: { $in: scope.associationIds } }),
    scheduledStart: { $gte: now.toISOString(), $lte: new Date(now.getTime() + 21 * 86400000).toISOString() },
    status: { $nin: ["cancelled", "completed"] },
  }, { projection: { fixtureId: 1, seasonCompetitionId: 1, owningAssociationId: 1, round: 1, matchLevel: 1, stage: 1, roundType: 1, roundName: 1, scheduledStart: 1, umpires: 1 } }).sort({ scheduledStart: 1 }).limit(400).toArray()) as Doc[];
  if (!fixtures.length) return [];

  const interest = (await db.collection(INTEREST_COL).find({ fixtureId: { $in: fixtures.map((f) => String(f.fixtureId)) }, withdrawnAt: null }).limit(2000).toArray()) as Doc[];
  const ids = [...new Set([...interest.map((i) => String(i.umpireId)), ...fixtures.flatMap((f) => ((f.umpires as Doc[] | undefined) ?? []).map((u) => String(u.umpireId ?? "")))].filter(Boolean))];
  const reg = ids.length ? (await db.collection("association_official_register").find({ $or: [{ memberId: { $in: ids } }, { umpireNumber: { $in: ids } }] }, { projection: { memberId: 1, umpireNumber: 1, displayName: 1 } }).limit(2000).toArray()) as Doc[] : [];
  const nameOf = new Map<string, string>();
  for (const r of reg) for (const k of [r.memberId, r.umpireNumber]) if (typeof k === "string" && k) nameOf.set(k, String(r.displayName ?? k));
  const nm = (id: unknown) => nameOf.get(String(id)) ?? "An official";

  const needsReserve = await reserveRequirementFor(db, fixtures);
  const rows: AllocatorAlertLike[] = [];
  for (const f of fixtures) {
    const aid = String(f.owningAssociationId ?? "");
    const start = (f.scheduledStart as string) ?? null;
    const slots = ((f.umpires as Doc[] | undefined) ?? []).filter((u) => u.isStandby !== true);
    const keen = interest.filter((i) => i.fixtureId === f.fixtureId && !slots.some((u) => u.umpireId === i.umpireId && u.allocationStatus !== "declined")).map((i) => nm(i.umpireId));
    rows.push({
      fixtureId: String(f.fixtureId), seasonCompetitionId: String(f.seasonCompetitionId ?? ""), associationId: aid, round: typeof f.round === "number" ? f.round : undefined,
      scheduledStart: start, open: openSlots(f.umpires, FIELD_UMPIRES, start, now) + (needsReserve(f) && !hasReserve(f.umpires) ? 1 : 0),
      declined: slots.filter((u) => u.allocationStatus === "declined").map((u) => nm(u.umpireId)),
      lapsed: slots.filter((u) => hasLapsed(u as { allocationStatus?: string; dateAllocated?: string | null }, start, now)).map((u) => nm(u.umpireId)),
      keen,
    });
  }
  return rows.slice(0, 30);
}
