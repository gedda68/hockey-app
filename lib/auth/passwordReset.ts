// lib/auth/passwordReset.ts
// Password-reset links: random, single-use, valid for 30 minutes, and only ever stored as a hash, so a leaked
// database doesn't leak working links. One outstanding link per login.

import { createHash, randomBytes } from "node:crypto";
import type { Db, Document } from "mongodb";
import { canSignIn, normaliseAccountState, type AccountKind } from "@/lib/auth/accountRules";

export const RESET_TTL_MINUTES = 30;
/** Don't send another link for the same login within this time (stops anyone mail-bombing a person). */
export const RESEND_GAP_MS = 60_000;
const COLL = "password_reset_tokens";

export const hashResetToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newResetToken = () => randomBytes(32).toString("hex");

export interface ResetTarget { kind: AccountKind; id: string; firstName: string; username: string; email: string }

const norm = (v: unknown) => String(v ?? "").trim().toLowerCase();

/** The logins that use this email address and may sign in (a family sharing one address gets one link each). */
export function resetTargetsForEmail(users: Document[], members: Document[], emailRaw: string): ResetTarget[] {
  const email = norm(emailRaw);
  const out: ResetTarget[] = [];
  for (const u of users) {
    if (norm(u.email) !== email || !canSignIn(normaliseAccountState(u.status))) continue;
    out.push({ kind: "user", id: String(u.userId ?? u._id), firstName: String(u.firstName ?? "") || "there", username: String(u.username ?? ""), email });
  }
  for (const m of members) {
    if (!m.auth?.username || !canSignIn(normaliseAccountState(m.auth?.status))) continue;
    const emails = [m.contact?.primaryEmail, m.contact?.email, m.personalInfo?.email].map(norm);
    if (!emails.includes(email)) continue;
    out.push({ kind: "member", id: String(m._id), firstName: String(m.personalInfo?.firstName ?? "") || "there", username: String(m.auth.username), email });
  }
  return out;
}

export async function findResetTargets(db: Db, emailRaw: string): Promise<ResetTarget[]> {
  const email = norm(emailRaw);
  const [users, members] = await Promise.all([
    db.collection("users").find({ email }, { projection: { userId: 1, email: 1, firstName: 1, username: 1, status: 1 } }).toArray(),
    db.collection("members").find(
      { $or: [{ "contact.primaryEmail": email }, { "contact.email": email }, { "personalInfo.email": email }], "auth.username": { $exists: true, $ne: null } },
      { projection: { contact: 1, personalInfo: 1, auth: 1 } },
    ).toArray(),
  ]);
  return resetTargetsForEmail(users, members, email);
}

/** A new link for this login, or null when one was sent a moment ago. The returned token is the only copy. */
export async function issueResetToken(db: Db, target: ResetTarget, now = new Date(), requestedFrom?: string): Promise<string | null> {
  const coll = db.collection(COLL);
  const recent = await coll.findOne({ kind: target.kind, accountId: target.id, createdAt: { $gt: new Date(now.getTime() - RESEND_GAP_MS) } });
  if (recent) return null;
  await coll.deleteMany({ kind: target.kind, accountId: target.id }); // one outstanding link per login
  const token = newResetToken();
  await coll.insertOne({
    tokenHash: hashResetToken(token), kind: target.kind, accountId: target.id, email: target.email,
    expiresAt: new Date(now.getTime() + RESET_TTL_MINUTES * 60_000), createdAt: now, used: false, requestedFrom,
  });
  await coll.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => undefined);
  await coll.createIndex({ tokenHash: 1 }).catch(() => undefined);
  return token;
}

/** The unused, unexpired link document for a token, or null. */
export async function findValidReset(db: Db, token: string, now = new Date()): Promise<Document | null> {
  if (!token || token.length < 32) return null;
  const doc = await db.collection(COLL).findOne({ tokenHash: hashResetToken(token), used: false });
  if (!doc || new Date(doc.expiresAt).getTime() <= now.getTime()) return null;
  return doc;
}

/** Marks a link used and removes any other links for the same login. */
export async function consumeReset(db: Db, doc: Document, now = new Date()): Promise<void> {
  await db.collection(COLL).updateOne({ _id: doc._id }, { $set: { used: true, usedAt: now } });
  await db.collection(COLL).deleteMany({ kind: doc.kind, accountId: doc.accountId, _id: { $ne: doc._id } });
}
