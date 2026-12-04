// lib/access/createAppointment.ts
// Invite one member to a role in the organisation the signed-in person is working in. Used for single invitations
// and for the batch an AGM produces. The role itself is only created when the nominee accepts.

import type { Db } from "mongodb";
import { getOrgRole } from "@/lib/access/matrix";
import { guardianIdsFor, isMinor, MINOR_MAX_ROLE_LEVEL } from "@/lib/access/guardians";
import { canAppoint, missingScope, cleanIds, hasHolding, type RoleAppointment } from "@/lib/access/appointments";
import { POSITION_CATEGORIES, POSITION_MESSAGE } from "@/lib/meetings/meetings";
import { cleanTermEnd } from "@/lib/access/agm";
import type { effectiveAccess } from "@/lib/access/memberAccess";

export const APPOINTMENTS = "role_appointments";
const nameOf = (m: any) => `${m?.personalInfo?.firstName ?? ""} ${m?.personalInfo?.lastName ?? ""}`.trim();

export type CreateResult = { ok: true; appointment: RoleAppointment } | { ok: false; status: number; error: string };

export async function createAppointment(
  db: Db,
  by: { access: Awaited<ReturnType<typeof effectiveAccess>>; isSuperAdmin: boolean; memberId?: string | null; name?: string },
  body: Record<string, unknown>,
  defaults: { termLabel?: string; expiresAt?: string; fromMeeting?: boolean } = {},
): Promise<CreateResult> {
  const { access } = by;
  if (access.context.kind !== "org") return { ok: false, status: 400, error: "Choose a club or association first" };
  const role = getOrgRole(access.context.orgType, access.context.orgId, String(body.roleKey ?? ""));
  if (!role) return { ok: false, status: 400, error: "Unknown role" };
  if (!defaults.fromMeeting && !by.isSuperAdmin && POSITION_CATEGORIES.has(role.category)) return { ok: false, status: 400, error: POSITION_MESSAGE };
  const verdict = canAppoint({ access, isSuperAdmin: by.isSuperAdmin }, role);
  if (!verdict.ok) return { ok: false, status: 403, error: verdict.reason };

  const target = await db.collection("members").findOne(
    { memberId: String(body.memberId ?? "") },
    { projection: { memberId: 1, personalInfo: 1, roleHoldings: 1, family: 1 } },
  );
  if (!target) return { ok: false, status: 404, error: "Member not found" };

  const orgId = access.context.orgId;
  if (hasHolding((target.roleHoldings as any[]) ?? [], role.key, orgId)) return { ok: false, status: 409, error: "They already hold this role" };
  const dup = await db.collection(APPOINTMENTS).findOne({ memberId: target.memberId, roleKey: role.key, orgId, status: "pending" });
  if (dup) return { ok: false, status: 409, error: "There is already a pending invitation for this role" };

  const scope = { teamIds: cleanIds(body.teamIds), ageGroups: cleanIds(body.ageGroups), repSquadIds: cleanIds(body.repSquadIds), fixtureIds: cleanIds(body.fixtureIds) };
  const missing = missingScope(role, scope);
  if (missing) return { ok: false, status: 400, error: missing };

  const term = cleanTermEnd(body.expiresAt ?? defaults.expiresAt);
  if (!term.ok) return { ok: false, status: 400, error: term.error };

  // Under-18s: limited to junior-level roles, and a parent/guardian must approve before they can accept.
  let guardianApproval: RoleAppointment["guardianApproval"];
  if (isMinor(target.personalInfo?.dateOfBirth)) {
    if (role.level > MINOR_MAX_ROLE_LEVEL) return { ok: false, status: 400, error: "This role isn't available to people under 18" };
    const guardianIds = await guardianIdsFor(db, target);
    if (guardianIds.length === 0) return { ok: false, status: 400, error: "They're under 18 and have no parent/guardian linked on their record. Link a guardian first." };
    guardianApproval = { status: "pending", guardianIds };
  }

  const now = new Date().toISOString();
  const termLabel = String(body.termLabel ?? defaults.termLabel ?? "").trim().slice(0, 60);
  const appointment: RoleAppointment = {
    appointmentId: `APT-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    roleKey: role.key,
    orgType: access.context.orgType,
    orgId,
    memberId: String(target.memberId),
    memberName: nameOf(target),
    ...(by.memberId ? { sentByMemberId: by.memberId } : {}),
    sentByName: by.name,
    ...Object.fromEntries(Object.entries(scope).filter(([, v]) => v)),
    season: String(body.season ?? new Date().getFullYear()).slice(0, 9),
    ...(term.value ? { expiresAt: term.value } : {}),
    ...(termLabel ? { termLabel } : {}),
    ...(body.message ? { message: String(body.message).slice(0, 500) } : {}),
    status: "pending",
    createdAt: now,
    ...(guardianApproval ? { guardianApproval } : {}),
  };
  await db.collection(APPOINTMENTS).insertOne({ ...appointment });
  return { ok: true, appointment };
}
