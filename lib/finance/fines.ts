// lib/finance/fines.ts — a fine from one association to another (late withdrawal from a tournament, officials not
// supplied). The association that invoices records the income, the fined association records the expense and is told.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { sendEmail } from "@/lib/email/client";
import { getEffectivePermissions, type RoleAssignment } from "@/lib/types/roles";

type Doc = Record<string, unknown>;
export const INVOICES_COL = "association_invoices";
export const NOTICES_COL = "association_notices";
const ENTRIES = "finance_entries";

export interface FineInput {
  issuerAssociationId: string; billedAssociationId: string; amountCents: number; description: string;
  seasonCompetitionId?: string; tournamentId?: string; penaltyId?: string; entryId?: string; by: string; now?: Date;
}

const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Invoice the fine, record both sides in the books, and tell the fined association's finance people. */
export async function issueFine(db: Db, f: FineInput): Promise<{ invoiceId: string }> {
  const now = (f.now ?? new Date()).toISOString();
  const invoiceId = `inv-${randomUUID()}`;
  await db.collection(INVOICES_COL).insertOne({ invoiceId, issuerAssociationId: f.issuerAssociationId, billedAssociationId: f.billedAssociationId, kind: "fine", amountCents: f.amountCents, description: f.description, seasonCompetitionId: f.seasonCompetitionId ?? null, tournamentId: f.tournamentId ?? null, penaltyId: f.penaltyId ?? null, entryId: f.entryId ?? null, status: "issued", issuedAt: now, issuedBy: f.by });
  const entry = (scopeId: string, direction: "income" | "expense", categoryId: string, description: string, payee: string) => ({ entryId: `fin-${randomUUID()}`, scopeType: "association", scopeId, direction, date: now.slice(0, 10), grossCents: f.amountCents, gst: "FRE", categoryId, description: description.slice(0, 300), payee, reference: invoiceId, status: "pending", createdAt: now, createdBy: f.by }); // cash basis: it counts when it is paid
  if (f.issuerAssociationId !== f.billedAssociationId) {
    await db.collection(ENTRIES).insertOne(entry(f.issuerAssociationId, "income", "inc-fines", `Fine invoiced to ${f.billedAssociationId}: ${f.description}`, f.billedAssociationId));
  }
  await db.collection(ENTRIES).insertOne(entry(f.billedAssociationId, "expense", "exp-fines", `Fine from ${f.issuerAssociationId}: ${f.description}`, f.issuerAssociationId));
  await notifyAssociation(db, f.billedAssociationId, { kind: "fine", title: `Fine of ${money(f.amountCents)}`, message: f.description, link: "/admin/finance-summary", refId: invoiceId, now: f.now });
  return { invoiceId };
}

export type SettleAction = "paid" | "waived";
export type SettleResult = { ok: true; invoice: Doc } | { ok: false; error: string; status: number };

/** Mark a fine invoice paid (the cash is booked on the paid date on both sides) or waived (the entries are voided).
 *  Only the association that issued the invoice may settle it, and only while it is still unpaid. */
export async function settleFine(db: Db, o: { invoiceId: string; issuerAssociationId: string; action: SettleAction; by: string; paidDate?: string; note?: string; now?: Date }): Promise<SettleResult> {
  const now = (o.now ?? new Date()).toISOString();
  const inv = (await db.collection(INVOICES_COL).findOne({ invoiceId: o.invoiceId, kind: "fine" })) as Doc | null;
  if (!inv || inv.issuerAssociationId !== o.issuerAssociationId) return { ok: false, error: "Invoice not found", status: 404 };
  if (inv.status !== "issued") return { ok: false, error: `This fine is already ${String(inv.status)}.`, status: 409 };
  const paidDate = o.paidDate && /^\d{4}-\d{2}-\d{2}$/.test(o.paidDate) && o.paidDate <= now.slice(0, 10) ? o.paidDate : now.slice(0, 10);
  const note = (o.note ?? "").trim().slice(0, 300);
  if (o.action === "waived" && !note) return { ok: false, error: "Give a reason for waiving the fine.", status: 400 };
  const claimed = await db.collection(INVOICES_COL).updateOne({ invoiceId: o.invoiceId, status: "issued" }, { $set: o.action === "paid" ? { status: "paid", paidAt: now, paidDate, paidBy: o.by, ...(note ? { note } : {}) } : { status: "waived", waivedAt: now, waivedBy: o.by, note } });
  if (!claimed.matchedCount) return { ok: false, error: "This fine has already been settled.", status: 409 };
  await db.collection(ENTRIES).updateMany({ reference: o.invoiceId, status: { $in: ["pending", "active"] } }, { $set: o.action === "paid" ? { status: "active", date: paidDate } : { status: "voided", voidedAt: now, voidedBy: o.by } });
  const billed = String(inv.billedAssociationId), amount = Number(inv.amountCents ?? 0);
  await notifyAssociation(db, billed, o.action === "paid"
    ? { kind: "fine", title: `Fine of ${money(amount)} marked paid`, message: String(inv.description ?? ""), link: "/admin/finance-summary", refId: `${o.invoiceId}-paid`, now: o.now }
    : { kind: "fine", title: `Fine of ${money(amount)} waived`, message: `${String(inv.description ?? "")} — ${note}`, link: "/admin/finance-summary", refId: `${o.invoiceId}-waived`, now: o.now });
  return { ok: true, invoice: { ...inv, status: o.action } };
}

/** Totals for an association's fine invoices: what it is owed and what it owes. */
export function fineTotals(invoices: Doc[], associationId: string) {
  const sum = { owedToUsCents: 0, weOweCents: 0, collectedCents: 0, paidByUsCents: 0, waivedCents: 0 };
  for (const i of invoices) {
    const c = Number(i.amountCents ?? 0), ours = i.issuerAssociationId === associationId;
    if (i.status === "issued") { if (ours) sum.owedToUsCents += c; else sum.weOweCents += c; }
    else if (i.status === "paid") { if (ours) sum.collectedCents += c; else sum.paidByUsCents += c; }
    else if (i.status === "waived") sum.waivedCents += c;
  }
  return sum;
}

export interface Notice { kind: string; title: string; message: string; link: string; refId: string; now?: Date }

/** The people with finance access for an association: their ids and emails. */
export async function financeContacts(db: Db, associationId: string): Promise<{ memberIds: string[]; emails: string[] }> {
  const users = (await db.collection("users").find({ active: { $ne: false }, $or: [{ associationId }, { "roles.scopeId": associationId }] }, { projection: { email: 1, memberId: 1, role: 1, roles: 1, associationId: 1 } }).limit(200).toArray()) as Doc[];
  const memberIds = new Set<string>(), emails = new Set<string>();
  for (const u of users) {
    const assignments = (Array.isArray(u.roles) && u.roles.length ? u.roles : [{ role: u.role, scopeType: u.associationId ? "association" : "global", scopeId: u.associationId, active: true }]) as RoleAssignment[];
    const mine = assignments.filter((a) => a && a.active !== false && (a.scopeType === "association" && a.scopeId === associationId));
    if (!mine.some((a) => (getEffectivePermissions([a]) as Set<string>).has("association.fees"))) continue;
    if (u.memberId) memberIds.add(String(u.memberId));
    if (u.email) emails.add(String(u.email));
  }
  return { memberIds: [...memberIds], emails: [...emails] };
}

/** An in-app notice (shown to the association's finance people by the notification engine) and an email. Best effort. */
export async function notifyAssociation(db: Db, associationId: string, n: Notice): Promise<void> {
  try {
    const now = (n.now ?? new Date()).toISOString();
    await db.collection(NOTICES_COL).updateOne({ associationId, refId: n.refId }, { $setOnInsert: { noticeId: `ntc-${randomUUID()}`, associationId, kind: n.kind, title: n.title, message: n.message, link: n.link, refId: n.refId, createdAt: now } }, { upsert: true });
    const c = await financeContacts(db, associationId);
    for (const to of c.emails) await sendEmail({ to, subject: n.title, html: `<p>${n.message}</p>`, text: n.message }).catch(() => undefined);
    const { refreshForMember } = await import("@/lib/notifications/engine");
    for (const m of c.memberIds.slice(0, 20)) await refreshForMember(db, m, n.now ?? new Date(), true).catch(() => undefined);
  } catch (e) {
    console.error("notifyAssociation failed:", e);
  }
}
