// lib/officiating/coordinators.ts — who to tell when an official declines: people who can allocate officials
// (competitions.fixtures, which competition managers hold too) for the match's association.
import type { Db } from "mongodb";
import { getEffectivePermissions, type RoleAssignment } from "@/lib/types/roles";
import { sendEmail } from "@/lib/email/client";

type Doc = Record<string, unknown>;

export function canAllocateIn(assignments: unknown, associationId: string): boolean {
  if (!Array.isArray(assignments)) return false;
  return getEffectivePermissions(assignments as RoleAssignment[]).has("competitions.fixtures") &&
    (assignments as RoleAssignment[]).some((a) => a && a.active !== false && (a.scopeType === "global" || (a.scopeType === "association" && a.scopeId === associationId)) &&
      getEffectivePermissions([a]).has("competitions.fixtures"));
}

/** Member ids of the people who allocate officials for an association (those with a linked member record). */
export async function coordinatorMemberIds(db: Db, associationId: string): Promise<string[]> {
  const users = (await db.collection("users").find({ active: { $ne: false }, $or: [{ associationId }, { "roles.scopeId": associationId }, { "roles.scopeType": "global" }] }, { projection: { memberId: 1, role: 1, roles: 1, associationId: 1 } }).limit(200).toArray()) as Doc[];
  const out = new Set<string>();
  for (const u of users) {
    const id = String(u.memberId ?? "").trim();
    if (!id) continue;
    const assignments = Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role, scopeType: u.associationId ? "association" : "global", scopeId: u.associationId, active: true }];
    if (canAllocateIn(assignments, associationId)) out.add(id);
  }
  return [...out];
}

export async function coordinatorEmails(db: Db, associationId: string): Promise<string[]> {
  const users = (await db.collection("users").find({ active: { $ne: false }, $or: [{ associationId }, { "roles.scopeId": associationId }, { "roles.scopeType": "global" }] }, { projection: { email: 1, role: 1, roles: 1, associationId: 1 } }).limit(200).toArray()) as Doc[];
  const out = new Set<string>();
  for (const u of users) {
    const email = String(u.email ?? "").trim();
    if (!email) continue;
    const assignments = Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role, scopeType: u.associationId ? "association" : "global", scopeId: u.associationId, active: true }];
    if (canAllocateIn(assignments, associationId)) out.add(email);
  }
  return [...out];
}

/** Email the people who allocate officials that someone has declined. Best effort: a failure never blocks the decline. */
export async function notifyDecline(db: Db, input: { associationId: string; official: string; role: string; fixtureLabel: string; when: string }): Promise<number> {
  try {
    const to = await coordinatorEmails(db, input.associationId);
    let sent = 0;
    for (const addr of to) {
      const r = await sendEmail({
        to: addr,
        subject: `${input.official} declined ${input.fixtureLabel}`,
        html: `<p>${input.official} has declined the ${input.role} slot for ${input.fixtureLabel} (${input.when}).</p><p>The slot is open again. Allocate a replacement in the competition's officials tab; officials who said they can do it appear there as "keen".</p>`,
        text: `${input.official} has declined the ${input.role} slot for ${input.fixtureLabel} (${input.when}). The slot is open again.`,
      }).catch(() => ({ success: false }));
      if (r.success) sent++;
    }
    return sent;
  } catch (e) {
    console.error("notifyDecline failed:", e);
    return 0;
  }
}
