// lib/finance/affiliationService.ts — raises, settles and reminds about yearly affiliation invoices (association to club).
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { INVOICES_COL } from "@/lib/finance/fines";
import { notifyClub } from "@/lib/finance/clubNotices";
import { notifyAssociation, type Notice } from "@/lib/finance/fines";
import { playerCounts, roleCounts } from "@/lib/finance/playerAffiliation";
import { clubRefsUnder, descendantAssociationIds } from "@/lib/surveys/audience";
import { ageDateFor, ageGroupOf, amountDueCents, baseFeeCents, cleanFees, cleanRoleFees, dueDateFor, roleFeeCents, ROLE_KINDS, type RoleFees, emptyCounts, reminderStage, type AffiliationFees, type GroupCounts } from "@/lib/finance/affiliation";
import { memberStatusString } from "@/lib/members/statusValue";

type Doc = Record<string, unknown>;
const ENTRIES = "finance_entries";
const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dayOf = (d: Date) => d.toISOString().slice(0, 10);

export async function loadFees(db: Db, associationId: string): Promise<{ enabled: boolean; fees: AffiliationFees | null; /** Rates for associations below; the club rates when none are set. */ associationFees: AffiliationFees | null; roleFees: RoleFees; ownAssociationRates: boolean }> {
  const a = (await db.collection("associations").findOne({ associationId }, { projection: { affiliation: 1 } })) as Doc | null;
  const aff = (a?.affiliation ?? {}) as Doc;
  const fees = cleanFees(aff);
  const own = cleanFees(aff.associationFees);
  return { enabled: aff.enabled === true, fees, associationFees: own ?? fees, roleFees: cleanRoleFees(aff.roleFees), ownAssociationRates: !!own };
}

/** Active members of a club by age group on `ageDay` (31 December of the fee year). */
export async function countClubMembers(db: Db, clubId: string, ageDay: string): Promise<GroupCounts> {
  const members = (await db.collection("members").find({ $or: [{ "membership.clubId": clubId }, { clubId }] }, { projection: { status: 1, membership: 1, personalInfo: 1 } }).limit(50000).toArray()) as Doc[];
  const c = emptyCounts();
  for (const m of members) {
    if (memberStatusString(m) !== "active") continue;
    const g = ageGroupOf((m.personalInfo as Doc | undefined)?.dateOfBirth, ageDay);
    c[g.group]++;
    if (g.unknown) c.unknownAge++;
  }
  return c;
}

export type GenerateResult = { ok: true; created: { clubId: string; clubName: string; baseCents: number }[]; skipped: string[] } | { ok: false; status: number; error: string };

/** One invoice per club for the year (clubs that already have one are skipped, so it is safe to run twice). */
export async function generateAffiliationInvoices(db: Db, o: { associationId: string; year: number; by: string; now?: Date }): Promise<GenerateResult> {
  const now = o.now ?? new Date();
  const { enabled, fees } = await loadFees(db, o.associationId);
  if (!enabled || !fees) return { ok: false, status: 409, error: "Turn on affiliation fees and set the three fees first" };
  const dueDate = dueDateFor(o.year);
  const clubs = (await db.collection("clubs").find({ parentAssociationId: o.associationId, status: { $ne: "inactive" } }, { projection: { id: 1, name: 1 } }).limit(500).toArray()) as Doc[];
  const created: { clubId: string; clubName: string; baseCents: number }[] = [], skipped: string[] = [];
  for (const club of clubs) {
    const clubId = String(club.id ?? ""); if (!clubId) continue;
    if (await db.collection(INVOICES_COL).findOne({ kind: "affiliation", issuerAssociationId: o.associationId, billedClubId: clubId, year: o.year })) { skipped.push(clubId); continue; }
    const counts = await countClubMembers(db, clubId, ageDateFor(o.year));
    const baseCents = baseFeeCents(counts, fees);
    const invoiceId = `inv-${randomUUID()}`;
    const issuedAt = now.toISOString();
    const description = `${o.year} affiliation: ${counts.junior} junior, ${counts.senior} senior, ${counts.masters} masters`;
    await db.collection(INVOICES_COL).insertOne({ invoiceId, kind: "affiliation", issuerAssociationId: o.associationId, billedClubId: clubId, year: o.year, dueDate, counts, fees, baseCents, amountCents: baseCents, description, status: "issued", issuedAt, issuedBy: o.by, remindersSent: 0 });
    const entry = (scopeType: "association" | "club", scopeId: string, direction: "income" | "expense", categoryId: string, payee: string, text: string) => ({ entryId: `fin-${randomUUID()}`, scopeType, scopeId, direction, date: dueDate, grossCents: baseCents, gst: "FRE", categoryId, description: text.slice(0, 300), payee, reference: invoiceId, status: "pending", createdAt: issuedAt, createdBy: o.by });
    await db.collection(ENTRIES).insertOne(entry("association", o.associationId, "income", "inc-affiliation", String(club.name ?? clubId), `Affiliation invoiced to ${String(club.name ?? clubId)}: ${description}`));
    await db.collection(ENTRIES).insertOne(entry("club", clubId, "expense", "exp-affiliation", o.associationId, `Affiliation from ${o.associationId}: ${description}`));
    await notifyClub(db, clubId, { kind: "affiliation", title: `${o.year} affiliation fee: ${money(baseCents)} due ${dueDate}`, message: `${description}. Pay by ${dueDate}. After that 5% is added, and 10% if it is more than 7 days late.`, link: "/admin/finance-summary", refId: `${invoiceId}-issued`, now });
    created.push({ clubId, clubName: String(club.name ?? clubId), baseCents });
  }
  return { ok: true, created, skipped };
}

/** Tell whoever was billed: the club's finance people, or the association's. */
async function notifyBilled(db: Db, inv: Doc, n: Notice): Promise<void> {
  if (inv.billedAssociationId) await notifyAssociation(db, String(inv.billedAssociationId), n);
  else await notifyClub(db, String(inv.billedClubId), n);
}

/**
 * One invoice per association directly below this one, for the year (those that already have one are skipped).
 * Counted per registered player, once each, across every club under that association; volunteers, club-only members and
 * other roles are not counted. Same fees, due date (30 June) and late charge as for clubs.
 */
export async function generateAssociationAffiliationInvoices(db: Db, o: { associationId: string; year: number; by: string; now?: Date }): Promise<GenerateResult> {
  const now = o.now ?? new Date();
  const { enabled, associationFees: fees, roleFees } = await loadFees(db, o.associationId);
  if (!enabled || !fees) return { ok: false, status: 409, error: "Turn on affiliation fees and set the three fees first" };
  const dueDate = dueDateFor(o.year);
  const all = (await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1, name: 1, status: 1 } }).toArray()) as Doc[];
  const children = all.filter((a) => String(a.parentAssociationId ?? "") === o.associationId && a.status !== "inactive");
  const created: { clubId: string; clubName: string; baseCents: number }[] = [], skipped: string[] = [];
  for (const child of children) {
    const childId = String(child.associationId ?? ""); if (!childId) continue;
    if (await db.collection(INVOICES_COL).findOne({ kind: "affiliation", issuerAssociationId: o.associationId, billedAssociationId: childId, year: o.year })) { skipped.push(childId); continue; }
    const refs = await clubRefsUnder(db, descendantAssociationIds(all as never, childId));
    const regs = refs.length ? ((await db.collection("registrations").find({ clubId: { $in: refs }, seasonYear: { $in: [o.year, String(o.year)] }, status: { $in: ["active", "financial", "Active", "Financial"] } }, { projection: { memberId: 1, roleIds: 1, roleId: 1, status: 1 } }).limit(100000).toArray()) as Doc[]) : [];
    const ids = [...new Set(regs.map((r) => String(r.memberId ?? "")).filter(Boolean))];
    const people = ids.length ? ((await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, personalInfo: 1 } }).toArray()) as Doc[]) : [];
    const counts = playerCounts(regs, new Map(people.map((m) => [String(m.memberId), (m.personalInfo as Doc | undefined)?.dateOfBirth])), ageDateFor(o.year));
    const roles = roleCounts(regs);
    const baseCents = baseFeeCents(counts, fees) + roleFeeCents(roles, roleFees);
    const invoiceId = `inv-${randomUUID()}`;
    const issuedAt = now.toISOString();
    const name = String(child.name ?? childId);
    const roleText = ROLE_KINDS.filter(({ kind }) => roles[kind] > 0).map(({ kind, label }) => `${label.toLowerCase()} ${roles[kind]}`).join(", ");
    const description = `${o.year} affiliation: ${counts.junior} junior, ${counts.senior} senior, ${counts.masters} masters players${roleText ? `, ${roleText}` : ""}`;
    await db.collection(INVOICES_COL).insertOne({ invoiceId, kind: "affiliation", issuerAssociationId: o.associationId, billedAssociationId: childId, year: o.year, dueDate, counts, roleCounts: roles, fees, roleFees, baseCents, amountCents: baseCents, description, status: "issued", issuedAt, issuedBy: o.by, remindersSent: 0 });
    const entry = (scopeId: string, direction: "income" | "expense", categoryId: string, payee: string, text: string) => ({ entryId: `fin-${randomUUID()}`, scopeType: "association", scopeId, direction, date: dueDate, grossCents: baseCents, gst: "FRE", categoryId, description: text.slice(0, 300), payee, reference: invoiceId, status: "pending", createdAt: issuedAt, createdBy: o.by });
    await db.collection(ENTRIES).insertOne(entry(o.associationId, "income", "inc-affiliation", name, `Affiliation invoiced to ${name}: ${description}`));
    await db.collection(ENTRIES).insertOne(entry(childId, "expense", "exp-affiliation", o.associationId, `Affiliation from ${o.associationId}: ${description}`));
    await notifyAssociation(db, childId, { kind: "affiliation", title: `${o.year} affiliation fee: ${money(baseCents)} due ${dueDate}`, message: `${description}. Pay by ${dueDate}. After that 5% is added, and 10% if it is more than 7 days late.`, link: "/admin/finance-summary", refId: `${invoiceId}-issued`, now: o.now });
    created.push({ clubId: childId, clubName: name, baseCents });
  }
  return { ok: true, created, skipped };
}

export type SettleResult = { ok: true; amountCents: number; surchargePct: number } | { ok: false; status: number; error: string };

/** Mark an affiliation invoice paid (with any late surcharge for the paid date) or waived (with a reason). */
export async function settleAffiliation(db: Db, o: { invoiceId: string; issuerAssociationId: string; action: "paid" | "waived"; by: string; paidDate?: string; note?: string; now?: Date }): Promise<SettleResult> {
  const now = o.now ?? new Date();
  const inv = (await db.collection(INVOICES_COL).findOne({ invoiceId: o.invoiceId, kind: "affiliation" })) as Doc | null;
  if (!inv || inv.issuerAssociationId !== o.issuerAssociationId) return { ok: false, status: 404, error: "Invoice not found" };
  if (inv.status !== "issued") return { ok: false, status: 409, error: `This invoice is already ${String(inv.status)}.` };
  const note = (o.note ?? "").trim().slice(0, 300);
  if (o.action === "waived" && !note) return { ok: false, status: 400, error: "Give a reason for waiving it." };
  const today = dayOf(now);
  const paidDate = o.paidDate && /^\d{4}-\d{2}-\d{2}$/.test(o.paidDate) && o.paidDate <= today ? o.paidDate : today;
  const { amountCents, pct } = amountDueCents(Number(inv.baseCents ?? 0), String(inv.dueDate), paidDate);
  const claimed = await db.collection(INVOICES_COL).updateOne({ invoiceId: o.invoiceId, status: "issued" }, { $set: o.action === "paid" ? { status: "paid", paidAt: now.toISOString(), paidDate, paidBy: o.by, amountCents, surchargePct: pct, ...(note ? { note } : {}) } : { status: "waived", waivedAt: now.toISOString(), waivedBy: o.by, note } });
  if (!claimed.matchedCount) return { ok: false, status: 409, error: "This invoice has already been settled." };
  await db.collection(ENTRIES).updateMany({ reference: o.invoiceId, status: { $in: ["pending", "active"] } }, { $set: o.action === "paid" ? { status: "active", date: paidDate, grossCents: amountCents } : { status: "voided", voidedAt: now.toISOString(), voidedBy: o.by } });
  await notifyBilled(db, inv, o.action === "paid"
    ? { kind: "affiliation", title: `Affiliation fee of ${money(amountCents)} marked paid`, message: String(inv.description ?? ""), link: "/admin/finance-summary", refId: `${o.invoiceId}-paid`, now }
    : { kind: "affiliation", title: `Affiliation fee waived`, message: `${String(inv.description ?? "")}: ${note}`, link: "/admin/finance-summary", refId: `${o.invoiceId}-waived`, now });
  return { ok: true, amountCents, surchargePct: pct };
}

/** Sends the 30 days before, 7 days before and 7 days after reminders, once each. */
export async function sendAffiliationReminders(db: Db, now = new Date(), dryRun = false): Promise<{ scanned: number; sent: number; ids: string[] }> {
  const open = (await db.collection(INVOICES_COL).find({ kind: "affiliation", status: "issued" }).limit(5000).toArray()) as Doc[];
  const today = dayOf(now);
  let sent = 0; const ids: string[] = [];
  for (const inv of open) {
    const prior = Number(inv.remindersSent ?? 0);
    const n = reminderStage(String(inv.dueDate), today, prior);
    if (!n) continue;
    ids.push(String(inv.invoiceId));
    if (dryRun) continue;
    const claimed = await db.collection(INVOICES_COL).updateOne({ invoiceId: inv.invoiceId, status: "issued", remindersSent: prior }, { $set: { remindersSent: n, lastReminderAt: now.toISOString() }, $push: { reminderHistory: { n, at: now.toISOString() } } as never });
    if (!claimed.modifiedCount) continue;
    const { amountCents, pct } = amountDueCents(Number(inv.baseCents ?? 0), String(inv.dueDate), today);
    const late = pct > 0;
    const title = n === 1 ? `Affiliation fee due in 30 days: ${money(amountCents)}` : n === 2 ? `Affiliation fee due in 7 days: ${money(amountCents)}` : `Affiliation fee overdue: ${money(amountCents)} now owing`;
    const message = `${String(inv.description ?? "Affiliation fee")}. Due ${String(inv.dueDate)}.${late ? ` A ${pct}% late charge has been added.` : " After the due date 5% is added, and 10% if it is more than 7 days late."}`;
    await notifyBilled(db, inv, { kind: "affiliation", title, message, link: "/admin/finance-summary", refId: `${inv.invoiceId}-reminder-${n}`, now });
    sent++;
  }
  return { scanned: open.length, sent, ids };
}
