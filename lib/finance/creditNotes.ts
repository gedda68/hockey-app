// lib/finance/creditNotes.ts — a credit note is money a club or association owes a member (an overcharge, a cancelled
// fee). It sits on the member's account and is taken off their next unpaid fees from that organisation automatically.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { clubIdsUnder } from "@/lib/members/mergeDuplicates";

type Doc = Record<string, unknown>;
export const CREDIT_NOTES = "credit_notes";
export type CreditScope = { type: "club" | "association"; id: string };
const cents = (p: Doc) => Math.round(Number(p.amount ?? 0) * 100);

const scopeFilter = (s: CreditScope) => ({ scopeType: s.type, scopeId: s.id });
const payScopeMatches = (p: Doc, s: CreditScope) => (s.type === "club" ? p.clubId === s.id : p.owningAssociationId === s.id || ((p.lineItems as { associationId?: string }[] | undefined) ?? []).some((l) => l.associationId === s.id));

export type IssueResult = { ok: true; creditNoteId: string; number: string } | { ok: false; status: number; error: string };

export async function issueCreditNote(db: Db, o: { scope: CreditScope; memberId: string; amountCents: number; reason: string; paymentId?: string; by: string; now?: Date }): Promise<IssueResult> {
  const reason = o.reason.trim().slice(0, 300);
  if (!reason) return { ok: false, status: 400, error: "Give a reason for the credit note." };
  if (!Number.isInteger(o.amountCents) || o.amountCents <= 0 || o.amountCents > 5_000_000) return { ok: false, status: 400, error: "Enter an amount above zero." };
  const member = (await db.collection("members").findOne({ memberId: o.memberId }, { projection: { memberId: 1, clubId: 1, membership: 1 } })) as Doc | null;
  if (!member) return { ok: false, status: 404, error: "Member not found." };
  const club = String((member.membership as Doc | undefined)?.clubId ?? member.clubId ?? "");
  const inScope = o.scope.type === "club" ? club === o.scope.id : (await clubIdsUnder(db, o.scope.id)).includes(club);
  if (!inScope) return { ok: false, status: 403, error: "That member isn't in your organisation." };
  if (o.paymentId) {
    const p = (await db.collection("payments").findOne({ paymentId: o.paymentId })) as Doc | null;
    if (!p || !payScopeMatches(p, o.scope) || p.memberId !== o.memberId) return { ok: false, status: 404, error: "Payment not found for that member." };
    if (o.amountCents > cents(p)) return { ok: false, status: 400, error: "A credit note can't be more than the payment it is for." };
  }
  const now = (o.now ?? new Date()).toISOString();
  const creditNoteId = `cn-${randomUUID()}`;
  const count = await db.collection(CREDIT_NOTES).countDocuments(scopeFilter(o.scope));
  const number = `CN-${now.slice(0, 4)}-${String(count + 1).padStart(4, "0")}-${creditNoteId.slice(3, 7).toUpperCase()}`;
  await db.collection(CREDIT_NOTES).insertOne({ creditNoteId, number, ...scopeFilter(o.scope), memberId: o.memberId, amountCents: o.amountCents, remainingCents: o.amountCents, reason, paymentId: o.paymentId ?? null, status: "open", applications: [], createdAt: now, createdBy: o.by });
  return { ok: true, creditNoteId, number };
}

/** Void a credit note that has not been used at all. */
export async function voidCreditNote(db: Db, o: { scope: CreditScope; creditNoteId: string; reason: string; by: string; now?: Date }): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const reason = o.reason.trim().slice(0, 300);
  if (!reason) return { ok: false, status: 400, error: "Give a reason for voiding it." };
  const now = (o.now ?? new Date()).toISOString();
  const note = (await db.collection(CREDIT_NOTES).findOne({ creditNoteId: o.creditNoteId, ...scopeFilter(o.scope), status: "open" })) as Doc | null;
  if (!note || note.remainingCents !== note.amountCents) return { ok: false, status: 409, error: "Only a credit note that hasn't been used can be voided." };
  const r = await db.collection(CREDIT_NOTES).updateOne({ creditNoteId: o.creditNoteId, status: "open", remainingCents: note.amountCents }, { $set: { status: "void", voidedAt: now, voidedBy: o.by, voidReason: reason, remainingCents: 0 } });
  if (!r.matchedCount) return { ok: false, status: 409, error: "Only a credit note that hasn't been used can be voided." };
  return { ok: true };
}

/**
 * Takes each member's open credit (from the organisation that owns the payment) off their pending payments, oldest credit
 * first. Changes the payments in the database and in `pending`. Returns how much was applied in total.
 */
export async function applyCredits(db: Db, pending: Doc[], now = new Date()): Promise<number> {
  let applied = 0;
  for (const p of pending) {
    if (p.status !== "pending" || !p.memberId) continue;
    const scopes: CreditScope[] = [];
    if (typeof p.clubId === "string") scopes.push({ type: "club", id: p.clubId });
    if (typeof p.owningAssociationId === "string") scopes.push({ type: "association", id: p.owningAssociationId });
    let left = cents(p);
    if (left <= 0) continue;
    let taken = 0;
    for (const s of scopes) {
      const notes = (await db.collection(CREDIT_NOTES).find({ memberId: String(p.memberId), ...scopeFilter(s), status: "open", remainingCents: { $gt: 0 } }).sort({ createdAt: 1 }).limit(50).toArray()) as Doc[];
      for (const n of notes) {
        if (left <= 0) break;
        const have = Number(n.remainingCents);
        const use = Math.min(have, left);
        const after = have - use;
        // Claim it: if another request used some of this credit first, this update matches nothing and we move on.
        const claimed = await db.collection(CREDIT_NOTES).updateOne({ creditNoteId: n.creditNoteId, status: "open", remainingCents: have }, { $set: { remainingCents: after, status: after === 0 ? "used" : "open" }, $push: { applications: { paymentId: p.paymentId, cents: use, at: now.toISOString() } } as never });
        if (!claimed.modifiedCount) continue;
        left -= use; taken += use;
      }
    }
    if (taken > 0) {
      const originalAmount = p.originalAmount ?? p.amount;
      const newAmount = left / 100;
      await db.collection("payments").updateOne({ paymentId: p.paymentId, status: "pending" }, { $set: { amount: newAmount, originalAmount, creditAppliedCents: Number(p.creditAppliedCents ?? 0) + taken, updatedAt: now } });
      p.amount = newAmount; p.originalAmount = originalAmount; p.creditAppliedCents = Number(p.creditAppliedCents ?? 0) + taken;
      applied += taken;
    }
  }
  return applied;
}

/** A member's open credit from this organisation. */
export async function openCreditCents(db: Db, scope: CreditScope, memberId: string): Promise<number> {
  const notes = (await db.collection(CREDIT_NOTES).find({ memberId, ...scopeFilter(scope), status: "open" }).limit(200).toArray()) as Doc[];
  return notes.reduce((s, n) => s + Number(n.remainingCents ?? 0), 0);
}
