// lib/meetings/server.ts — database side of meetings: who may run them, who they are for, and the facts a nominee is checked on.

import type { Db } from "mongodb";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { effectiveAccess } from "@/lib/access/memberAccess";
import { codeAtLeast, getOrgRole, orgRoles, type OrgType } from "@/lib/access/matrix";
import { getDatabase } from "@/lib/mongodb";
import { checkNominee, EXECUTIVE_CATEGORIES, POSITION_CATEGORIES, type MeetingPosition, type NomineeFacts } from "@/lib/meetings/meetings";

export const MEETINGS = "club_meetings";
export const NOMINATIONS = "meeting_nominations";
export const RSVPS = "meeting_rsvps";
export const POSITION_TERMS = "position_terms";
export const VACANCIES = "position_vacancies";


type Named = { memberId?: string; personalInfo?: { firstName?: string; lastName?: string }; [k: string]: unknown } | null | undefined;
export type Holding = { roleKey: string; orgId: string; status?: string; expiresAt?: string; termLabel?: string };
export const nameOf = (m: Named) => `${m?.personalInfo?.firstName ?? ""} ${m?.personalInfo?.lastName ?? ""}`.trim() || String(m?.memberId ?? "");

export function ageOn(dob: unknown, at = new Date()): number | null {
  const d = dob ? new Date(String(dob)) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  let a = at.getUTCFullYear() - d.getUTCFullYear();
  if (at.getUTCMonth() < d.getUTCMonth() || (at.getUTCMonth() === d.getUTCMonth() && at.getUTCDate() < d.getUTCDate())) a--;
  return a;
}

/** Signed in, working in a club or association, and allowed to run its meetings (Users & Roles at Edit or above). */
export async function managerContext() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const db = await getDatabase();
  const access = await effectiveAccess(db, session);
  if (access.context.kind !== "org") return { error: NextResponse.json({ error: "Choose a club or association first" }, { status: 400 }) } as const;
  const isSuper = session.role === "super-admin";
  if (!isSuper && !access.synthetic && !codeAtLeast(access.areas.usersRoles, "E")) {
    return { error: NextResponse.json({ error: "Not permitted" }, { status: 403 }) } as const;
  }
  const me = await resolveSessionMemberId(db, session);
  return { session, db, access, org: access.context, isSuper, me } as const;
}

/** The positions this organisation can fill, from its roles matrix. */
export function positionRoles(orgType: OrgType, orgId: string) {
  return orgRoles(orgType, orgId)
    .filter((r) => !r.retired && POSITION_CATEGORIES.has(r.category))
    .map((r) => ({ roleKey: r.key, title: r.name, executive: EXECUTIVE_CATEGORIES.has(r.category), category: r.category }));
}

/** Every id a club or association may be known by, so a meeting matches however the member's record names it. */
export async function audienceRefs(db: Db, member: { membership?: { clubId?: unknown }; clubId?: unknown; [k: string]: unknown }, session: { clubId?: string | null; associationId?: string | null }) {
  const clubRef = String(member?.membership?.clubId ?? member?.clubId ?? session.clubId ?? "");
  const refs = new Set<string>();
  if (clubRef) refs.add(clubRef);
  if (session.clubId) refs.add(String(session.clubId));
  let assoc = String(session.associationId ?? "");
  if (clubRef) {
    const club = await db.collection("clubs").findOne({ $or: [{ id: clubRef }, { clubId: clubRef }, { slug: clubRef }] });
    for (const v of [club?.id, club?.clubId, club?.slug, club?._id ? String(club._id) : ""]) if (v) refs.add(String(v));
    assoc = assoc || String(club?.associationId ?? club?.parentAssociationId ?? "");
  }
  if (assoc) refs.add(assoc);
  return [...refs];
}

/** The facts the Returning Officer checks a nominee against. */
export async function nomineeFacts(db: Db, memberId: string, org: { orgType: OrgType; orgId: string }, meetingAt: string): Promise<{ facts: NomineeFacts; name: string } | null> {
  const m = await db.collection("members").findOne({ memberId }, { projection: { memberId: 1, personalInfo: 1, membership: 1, roleHoldings: 1, ineligibleForOffice: 1 } });
  if (!m) return null;
  const at = new Date(meetingAt);
  const st = String(m.membership?.status ?? "").toLowerCase();
  const financial = st === "financial" || st === "active";
  const held = ((m.roleHoldings as Holding[] | undefined) ?? [])
    .filter((h) => h.orgId === org.orgId && (!h.status || h.status === "active") && (!h.expiresAt || new Date(h.expiresAt) > at))
    .map((h) => String(h.roleKey))
    .filter((k) => { const r = getOrgRole(org.orgType, org.orgId, k); return !!r && EXECUTIVE_CATEGORIES.has(r.category); });
  return { name: nameOf(m), facts: { financial, age: ageOn(m.personalInfo?.dateOfBirth), ineligibleForOffice: !!m.ineligibleForOffice, executiveRolesHeld: held } };
}

export async function isFinancial(db: Db, memberId: string): Promise<boolean> {
  const m = await db.collection("members").findOne({ memberId }, { projection: { membership: 1 } });
  const st = String(m?.membership?.status ?? "").toLowerCase();
  return st === "financial" || st === "active";
}

export async function evaluateNomination(db: Db, org: { orgType: OrgType; orgId: string }, meeting: { meetingAt: string }, pos: MeetingPosition, nomineeId: string) {
  const f = await nomineeFacts(db, nomineeId, org, meeting.meetingAt);
  if (!f) return null;
  // Someone holding an executive role that ends at this meeting is free to stand again or for another post.
  return { name: f.name, ...checkNominee(f.facts, pos) };
}

export const newId = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function cleanPositions(raw: unknown, orgType: OrgType, orgId: string): { ok: true; positions: MeetingPosition[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: true, positions: [] };
  const roles = positionRoles(orgType, orgId);
  const out: MeetingPosition[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const role = roles.find((x) => x.roleKey === String(r?.roleKey ?? ""));
    if (!role) return { ok: false, error: "One of the positions isn't a position this organisation can fill" };
    const remainder = r.remainderEnds ? String(r.remainderEnds).slice(0, 10) : undefined;
    if (remainder && !/^\d{4}-\d{2}-\d{2}$/.test(remainder)) return { ok: false, error: "The remaining term end must be a date" };
    out.push({
      positionId: newId("POS"), roleKey: role.roleKey, title: String(r.title ?? role.title).slice(0, 80) || role.title,
      seats: Math.min(Math.max(Math.round(Number(r.seats) || 1), 1), 12), termYears: Math.min(Math.max(Math.round(Number(r.termYears) || 1), 1), 5),
      executive: role.executive, ...(remainder ? { remainderEnds: remainder } : {}), ...(r.vacancyId ? { vacancyId: String(r.vacancyId).slice(0, 60) } : {}),
    });
  }
  return { ok: true, positions: out };
}

