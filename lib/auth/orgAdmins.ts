// lib/auth/orgAdmins.ts
// Makes sure every association and every club has an administrator login: association-admin for associations,
// club-admin for clubs. Existing administrators are left alone; only organisations without one get a new
// login, with a one-time temporary password the person must change at first sign-in.

import bcrypt from "bcryptjs";
import type { Db } from "mongodb";
import { normaliseAccountState, planOrgAdmins, type OrgRef } from "@/lib/auth/accountRules";
import { newTempPassword } from "@/lib/auth/accountServer";
import { logAuthEvent, type AuthEventActor } from "@/lib/auth/authEvents";

export interface CreatedOrgAdmin { kind: "association" | "club"; orgId: string; orgName: string; username: string; role: string; tempPassword: string }

export async function loadOrgRefs(db: Db): Promise<OrgRef[]> {
  const [assocs, clubs] = await Promise.all([
    db.collection("associations").find({}, { projection: { associationId: 1, id: 1, name: 1, code: 1 } }).limit(5000).toArray(),
    db.collection("clubs").find({}, { projection: { id: 1, clubId: 1, name: 1, slug: 1 } }).limit(5000).toArray(),
  ]);
  return [
    ...assocs.map((a): OrgRef => ({ kind: "association", id: String(a.associationId ?? a.id), name: String(a.name ?? a.code ?? a.associationId), slug: a.code ? String(a.code) : undefined })),
    ...clubs.map((c): OrgRef => ({ kind: "club", id: String(c.id ?? c.clubId), name: String(c.name ?? c.id), slug: c.slug ? String(c.slug) : undefined })),
  ];
}

/** Scope keys ("club:chc") that already have an active administrator. */
export async function orgsWithAdmin(db: Db): Promise<Set<string>> {
  const users = await db.collection("users").find({ role: { $in: ["association-admin", "club-admin"] } }, { projection: { role: 1, clubId: 1, associationId: 1, status: 1 } }).toArray();
  const out = new Set<string>();
  for (const u of users) {
    if (normaliseAccountState(u.status) === "deleted") continue;
    if (u.role === "club-admin" && u.clubId) out.add(`club:${u.clubId}`);
    if (u.role === "association-admin" && u.associationId && !u.clubId) out.add(`association:${u.associationId}`);
  }
  return out;
}

export async function ensureOrgAdmins(db: Db, by: AuthEventActor, opts: { dryRun?: boolean } = {}): Promise<{ created: CreatedOrgAdmin[]; alreadyHad: number }> {
  const orgs = await loadOrgRefs(db);
  const have = await orgsWithAdmin(db);
  const taken = (await db.collection("users").find({}, { projection: { username: 1 } }).limit(10000).toArray()).map((u) => String(u.username ?? ""));
  const plans = planOrgAdmins(orgs, have, taken);
  const created: CreatedOrgAdmin[] = [];
  const now = new Date();
  for (const p of plans) {
    const tempPassword = newTempPassword();
    if (!opts.dryRun) {
      const clubDoc = p.org.kind === "club" ? await db.collection("clubs").findOne({ $or: [{ id: p.org.id }, { clubId: p.org.id }] }, { projection: { parentAssociationId: 1, associationId: 1 } }) : null;
      const associationId = p.org.kind === "association" ? p.org.id : (clubDoc?.parentAssociationId ?? clubDoc?.associationId ?? null);
      const userId = `user-${p.username}`;
      await db.collection("users").insertOne({
        userId, username: p.username, email: `${p.username}@example.invalid`, firstName: p.org.name, lastName: "Administrator",
        role: p.role, associationId, clubId: p.org.kind === "club" ? p.org.id : null,
        roles: [{ role: p.role, scopeType: p.org.kind, scopeId: p.org.id, grantedAt: now.toISOString(), grantedBy: by.userId ?? "system", active: true }],
        assignedTeams: [], linkedMembers: [], status: "active", emailVerified: false, forcePasswordChange: true,
        passwordHash: await bcrypt.hash(tempPassword, 12), loginAttempts: 0, createdAt: now, updatedAt: now, createdBy: by.userId ?? "system",
      });
      await logAuthEvent(db, "account_create", { actor: by, target: { kind: "user", userId, username: p.username, name: `${p.org.name} Administrator`, role: p.role, clubId: p.org.kind === "club" ? p.org.id : null, associationId }, detail: { via: "org-admin-setup" } });
    }
    created.push({ kind: p.org.kind, orgId: p.org.id, orgName: p.org.name, username: p.username, role: p.role, tempPassword });
  }
  return { created, alreadyHad: orgs.length - plans.length };
}
