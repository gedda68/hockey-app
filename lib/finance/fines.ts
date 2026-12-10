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
  const entry = (scopeId: string, direction: "income" | "expense", categoryId: string, description: string, payee: string) => ({ entryId: `fin-${randomUUID()}`, scopeType: "association", scopeId, direction, date: now.slice(0, 10), grossCents: f.amountCents, gst: "FRE", categoryId, description: description.slice(0, 300), payee, reference: invoiceId, status: "active", createdAt: now, createdBy: f.by });
  if (f.issuerAssociationId !== f.billedAssociationId) {
    await db.collection(ENTRIES).insertOne(entry(f.issuerAssociationId, "income", "inc-fines", `Fine invoiced to ${f.billedAssociationId}: ${f.description}`, f.billedAssociationId));
  }
  await db.collection(ENTRIES).insertOne(entry(f.billedAssociationId, "expense", "exp-fines", `Fine from ${f.issuerAssociationId}: ${f.description}`, f.issuerAssociationId));
  await notifyAssociation(db, f.billedAssociationId, { kind: "fine", title: `Fine of ${money(f.amountCents)}`, message: f.description, link: "/admin/finance-summary", refId: invoiceId, now: f.now });
  return { invoiceId };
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
