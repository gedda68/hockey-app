// lib/meetings/register.ts — the Disciplinary Register: who may see it, how its text is protected, and what a record does.
// Per the procedure: President, Secretary and the Member Protection Officer may see records; only President and Secretary
// see the disclosure log. The reason is encrypted at rest, every read is logged, and a record makes the person
// permanently ineligible for any position (members.ineligibleForOffice), set only from here.

import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import type { Db } from "mongodb";
import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { effectiveAccess } from "@/lib/access/memberAccess";
import { getDatabase } from "@/lib/mongodb";
import type { OrgType } from "@/lib/access/matrix";
import { newId, type Holding } from "@/lib/meetings/server";

export const DISCIPLINARY = "disciplinary_records";
export const DISCLOSURES = "disclosure_log";
export const REGISTER_READS = "disciplinary_access_log";

const KEY_VAR = "DISCIPLINARY_ENCRYPTION_KEY";
function key(): Buffer | null {
  const raw = process.env[KEY_VAR];
  if (!raw) return null;
  const b = Buffer.from(raw, /^[0-9a-f]{64}$/i.test(raw) ? "hex" : "base64");
  return b.length === 32 ? b : null;
}

/** Encrypts text for storage. Without a key this only works outside production (so local testing needs no setup). */
export function seal(text: string): string {
  const k = key();
  if (!k) {
    if (process.env.NODE_ENV === "production") throw new Error(`${KEY_VAR} is not set`);
    return `plain:${text}`;
  }
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", k, iv);
  const ct = Buffer.concat([c.update(text, "utf8"), c.final()]);
  return `enc:v1:${iv.toString("base64")}:${c.getAuthTag().toString("base64")}:${ct.toString("base64")}`;
}

export function unseal(stored: string): string {
  if (stored.startsWith("plain:")) return stored.slice(6);
  const [, , iv, tag, ct] = stored.split(":");
  const k = key();
  if (!k || !iv || !tag || !ct) return "(unreadable)";
  try {
    const d = createDecipheriv("aes-256-gcm", k, Buffer.from(iv, "base64"));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
  } catch { return "(unreadable)"; }
}

const VIEW_ROLES = ["president", "secretary", "member-protection-information-officer-mpio"];
const LOG_ROLES = ["president", "secretary"];

/** Signed in and holding one of the register roles for the organisation they are working in (or a super admin). */
export async function registerContext() {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const db = await getDatabase();
  const access = await effectiveAccess(db, session);
  if (access.context.kind !== "org") return { error: NextResponse.json({ error: "Choose a club or association first" }, { status: 400 }) } as const;
  const org = access.context;
  const me = await resolveSessionMemberId(db, session);
  const isSuper = session.role === "super-admin";
  const held = me ? await heldKeys(db, me, org.orgType, org.orgId) : [];
  const has = (slugs: string[]) => isSuper || slugs.some((s) => held.includes(`${org.orgType}:${s}`));
  if (!has(VIEW_ROLES)) return { error: NextResponse.json({ error: "Not permitted. The Disciplinary Register is restricted to the President, Secretary and Member Protection Officer." }, { status: 403 }) } as const;
  return { session, db, org, me, isSuper, canDisclose: has(LOG_ROLES) } as const;
}

export async function heldKeys(db: Db, memberId: string, orgType: OrgType, orgId: string): Promise<string[]> {
  const m = await db.collection("members").findOne({ memberId }, { projection: { roleHoldings: 1 } });
  const now = Date.now();
  return ((m?.roleHoldings as (Holding & { orgType?: string })[] | undefined) ?? [])
    .filter((h) => h.orgId === orgId && (h.orgType ?? orgType) === orgType && (!h.status || h.status === "active") && (!h.expiresAt || new Date(h.expiresAt).getTime() > now))
    .map((h) => h.roleKey);
}

export interface RecordInput {
  memberId: string; positionTermId?: string | null; roleKey?: string | null; findingDate: string; constitutionClause: string; reason: string;
  decisionBy: string; appeal?: { lodged?: boolean; outcome?: string; date?: string } | null; memberNotifiedDate?: string | null;
}

export function cleanRecord(b: Record<string, unknown>): { ok: true; value: RecordInput } | { ok: false; error: string } {
  const date = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v) ? v.slice(0, 10) : "");
  const findingDate = date(b.findingDate);
  const clause = String(b.constitutionClause ?? "").trim().slice(0, 80);
  const reason = String(b.reason ?? "").trim().slice(0, 4000);
  const decisionBy = String(b.decisionBy ?? "").trim().slice(0, 120);
  if (!String(b.memberId ?? "")) return { ok: false, error: "Choose the member" };
  if (!findingDate) return { ok: false, error: "Enter the date of the finding" };
  if (!clause) return { ok: false, error: "Enter the constitution clause" };
  if (!reason) return { ok: false, error: "Enter a factual description of the reason" };
  if (!decisionBy) return { ok: false, error: "Enter who made the decision" };
  const ap = b.appeal as Record<string, unknown> | null | undefined;
  return { ok: true, value: {
    memberId: String(b.memberId), positionTermId: b.positionTermId ? String(b.positionTermId) : null, roleKey: b.roleKey ? String(b.roleKey) : null,
    findingDate, constitutionClause: clause, reason, decisionBy,
    appeal: ap ? { lodged: !!ap.lodged, outcome: String(ap.outcome ?? "").slice(0, 500), date: date(ap.date) } : null,
    memberNotifiedDate: date(b.memberNotifiedDate) || null,
  } };
}

/** Writes the record, then flags the member permanently ineligible. If the flag fails the record is removed again. */
export async function createDisciplinaryRecord(db: Db, org: { orgType: OrgType; orgId: string }, v: RecordInput, by: string) {
  const recordId = newId("DIS");
  const now = new Date().toISOString();
  await db.collection(DISCIPLINARY).insertOne({
    recordId, orgType: org.orgType, orgId: org.orgId, memberId: v.memberId, positionTermId: v.positionTermId ?? null, roleKey: v.roleKey ?? null,
    findingDate: v.findingDate, constitutionClause: v.constitutionClause, reason: seal(v.reason), decisionBy: v.decisionBy, appeal: v.appeal ?? null,
    permanentIneligibility: true, memberNotifiedDate: v.memberNotifiedDate ?? null, recordedBy: by, recordedAt: now,
  });
  try {
    const r = await db.collection("members").updateOne({ memberId: v.memberId }, { $set: { ineligibleForOffice: true, ineligibleRecordId: recordId, updatedAt: now } });
    if (!r.matchedCount) throw new Error("Member not found");
  } catch (e) {
    await db.collection(DISCIPLINARY).deleteOne({ recordId });
    throw e;
  }
  return recordId;
}

export async function logRead(db: Db, who: { me: string; name?: string }, org: { orgType: OrgType; orgId: string }, what: string) {
  await db.collection(REGISTER_READS).insertOne({ readBy: who.me, readByName: who.name ?? "", orgType: org.orgType, orgId: org.orgId, what, at: new Date().toISOString() }).catch(() => undefined);
}
