// lib/teamEntries.ts — clubs entering teams in an association's competition. The association opens an entry window for
// a season competition (closing date, entry fee); each club nominates teams with a division, venue and times, a contact,
// and confirms the fee; the association approves, declines or waitlists each one. Approving places the team in the
// division and invoices the club.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { notifyClub } from "@/lib/finance/clubNotices";
import { notifyAssociation } from "@/lib/finance/fines";

type Doc = Record<string, unknown>;
export const WINDOWS = "competition_entry_windows";
export const ENTRIES = "competition_team_entries";
const INVOICES = "association_invoices";
const FINANCE = "finance_entries";

export type EntryStatus = "submitted" | "approved" | "declined" | "waitlisted" | "withdrawn";
export type Decision = "approve" | "decline" | "waitlist";

const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const text = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);
const isDay = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Whether clubs may enter right now. */
export function windowOpen(w: Record<string, unknown> | null | undefined, now = new Date()): { open: boolean; reason?: string } {
  if (!w) return { open: false, reason: "Entries aren't open for this competition" };
  if (w.status !== "open") return { open: false, reason: "Entries are closed for this competition" };
  const day = now.toISOString().slice(0, 10);
  if (isDay(w.opensAt) && day < String(w.opensAt)) return { open: false, reason: `Entries open on ${String(w.opensAt)}` };
  if (isDay(w.closesAt) && day > String(w.closesAt)) return { open: false, reason: `Entries closed on ${String(w.closesAt)}` };
  return { open: true };
}

export interface WindowInput { seasonCompetitionId: string; opensAt: string | null; closesAt: string | null; entryFeeCents: number; note: string; status: "open" | "closed" }

export function cleanWindow(body: unknown): { ok: true; value: WindowInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Doc;
  const seasonCompetitionId = text(b.seasonCompetitionId, 80);
  if (!seasonCompetitionId) return { ok: false, error: "Choose the competition" };
  const opensAt = b.opensAt ? String(b.opensAt) : null, closesAt = b.closesAt ? String(b.closesAt) : null;
  if ((opensAt && !isDay(opensAt)) || (closesAt && !isDay(closesAt))) return { ok: false, error: "Dates must look like 2027-02-14" };
  if (opensAt && closesAt && closesAt < opensAt) return { ok: false, error: "Entries can't close before they open" };
  const fee = Number(b.entryFeeCents ?? 0);
  if (!Number.isInteger(fee) || fee < 0 || fee > 10_000_000) return { ok: false, error: "The entry fee must be a whole number of cents" };
  return { ok: true, value: { seasonCompetitionId, opensAt, closesAt, entryFeeCents: fee, note: text(b.note, 500), status: b.status === "closed" ? "closed" : "open" } };
}

export interface EntryInput {
  teamId: string; divisionId: string; grade: string; venue: string; preferredTimes: string; unavailableDates: string[];
  contactName: string; contactEmail: string; contactPhone: string; feeAcknowledged: boolean;
}

export function cleanEntry(body: unknown): { ok: true; value: EntryInput } | { ok: false; error: string } {
  const b = (body ?? {}) as Doc;
  const teamId = text(b.teamId, 80), divisionId = text(b.divisionId, 80);
  if (!teamId) return { ok: false, error: "Choose a team" };
  if (!divisionId) return { ok: false, error: "Choose a division" };
  const contactName = text(b.contactName, 120), contactEmail = text(b.contactEmail, 200);
  if (!contactName) return { ok: false, error: "Add a contact name for the team" };
  if (contactEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) return { ok: false, error: "That contact email doesn't look right" };
  if (b.feeAcknowledged !== true) return { ok: false, error: "Confirm you accept the entry fee" };
  const unavailable = Array.isArray(b.unavailableDates) ? b.unavailableDates.map(String).filter(isDay).slice(0, 40) : [];
  return { ok: true, value: { teamId, divisionId, grade: text(b.grade, 60), venue: text(b.venue, 120), preferredTimes: text(b.preferredTimes, 300), unavailableDates: unavailable, contactName, contactEmail, contactPhone: text(b.contactPhone, 40), feeAcknowledged: true } };
}

export type SubmitResult = { ok: true; entryId: string } | { ok: false; error: string; status: number };

/** A club nominates one of its teams. One live entry per team per competition. */
export async function submitEntry(db: Db, o: { clubId: string; seasonCompetitionId: string; input: EntryInput; by: string; now?: Date }): Promise<SubmitResult> {
  const now = o.now ?? new Date();
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: o.seasonCompetitionId })) as Doc | null;
  if (!sc) return { ok: false, error: "Competition not found", status: 404 };
  const w = (await db.collection(WINDOWS).findOne({ seasonCompetitionId: o.seasonCompetitionId })) as Doc | null;
  const state = windowOpen(w, now);
  if (!state.open) return { ok: false, error: state.reason ?? "Entries are closed", status: 409 };
  const team = (await db.collection("teams").findOne({ teamId: o.input.teamId, clubId: o.clubId })) as Doc | null;
  if (!team) return { ok: false, error: "That team isn't in your club", status: 400 };
  const divisions = Array.isArray(sc.divisions) ? (sc.divisions as Doc[]) : [];
  if (!divisions.some((d) => String(d.divisionId) === o.input.divisionId)) return { ok: false, error: "That division isn't part of this competition", status: 400 };
  const dup = await db.collection(ENTRIES).findOne({ seasonCompetitionId: o.seasonCompetitionId, teamId: o.input.teamId, status: { $in: ["submitted", "approved", "waitlisted"] } });
  if (dup) return { ok: false, error: "That team already has an entry in this competition", status: 409 };
  const entryId = `ent-${randomUUID()}`;
  const associationId = String(sc.owningAssociationId ?? w?.associationId ?? "");
  await db.collection(ENTRIES).insertOne({ entryId, seasonCompetitionId: o.seasonCompetitionId, associationId, clubId: o.clubId, ...o.input, teamName: String(team.displayName || team.name || o.input.teamId), status: "submitted", feeCents: Number(w?.entryFeeCents ?? 0), submittedAt: now.toISOString(), submittedBy: o.by });
  if (associationId) await notifyAssociation(db, associationId, { kind: "competition-entry", title: "New team entry", message: `${String(team.displayName || team.name)} has been entered in ${String(sc.name ?? o.seasonCompetitionId)}.`, link: `/admin/associations/${associationId}/entries`, refId: entryId, now }).catch(() => undefined);
  return { ok: true, entryId };
}

export type DecideResult = { ok: true; status: EntryStatus; invoiceId?: string } | { ok: false; error: string; status: number };

/**
 * The association decides an entry. Approving places the team in the division and invoices the club the entry fee (once).
 * Declining or waitlisting needs a reason. The club is told either way.
 */
export async function decideEntry(db: Db, o: { associationId: string; entryId: string; decision: Decision; note?: string; divisionId?: string; by: string; now?: Date }): Promise<DecideResult> {
  const now = (o.now ?? new Date()).toISOString();
  const e = (await db.collection(ENTRIES).findOne({ entryId: o.entryId, associationId: o.associationId })) as Doc | null;
  if (!e) return { ok: false, error: "Entry not found", status: 404 };
  if (e.status === "withdrawn") return { ok: false, error: "The club has withdrawn this entry", status: 409 };
  if (e.status === "approved" && o.decision !== "approve") return { ok: false, error: "This entry is already approved and invoiced; contact the club to withdraw it", status: 409 };
  const note = text(o.note, 400);
  if (o.decision !== "approve" && !note) return { ok: false, error: "Give a reason", status: 400 };
  const next: EntryStatus = o.decision === "approve" ? "approved" : o.decision === "decline" ? "declined" : "waitlisted";
  const clubId = String(e.clubId), teamName = String(e.teamName ?? e.teamId), scId = String(e.seasonCompetitionId);
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: scId }, { projection: { name: 1, divisions: 1 } })) as Doc | null;
  const compName = String(sc?.name ?? scId);
  let invoiceId: string | undefined;

  if (next === "approved") {
    const divisionId = text(o.divisionId, 80) || String(e.divisionId);
    const divisions = Array.isArray(sc?.divisions) ? (sc!.divisions as Doc[]) : [];
    if (!divisions.some((d) => String(d.divisionId) === divisionId)) return { ok: false, error: "That division isn't part of this competition", status: 400 };
    if (e.status === "approved") return { ok: true, status: "approved", invoiceId: String(e.invoiceId ?? "") || undefined };
    const claimed = await db.collection(ENTRIES).updateOne({ entryId: o.entryId, status: { $in: ["submitted", "waitlisted", "declined"] } }, { $set: { status: "approved", divisionId, decidedAt: now, decidedBy: o.by, decisionNote: note } });
    if (!claimed.matchedCount) return { ok: false, error: "This entry was just decided by someone else", status: 409 };
    await db.collection("teams").updateOne({ teamId: String(e.teamId), clubId }, { $set: { seasonCompetitionId: scId, competitionDivisionId: divisionId, updatedAt: now } });
    const fee = Number(e.feeCents ?? 0);
    if (fee > 0) {
      invoiceId = `inv-${randomUUID()}`;
      const description = `${compName} entry: ${teamName}`;
      await db.collection(INVOICES).insertOne({ invoiceId, kind: "competition-entry", issuerAssociationId: o.associationId, billedClubId: clubId, seasonCompetitionId: scId, entryId: o.entryId, amountCents: fee, description, status: "issued", issuedAt: now, issuedBy: o.by });
      const entry = (scopeType: "association" | "club", scopeId: string, direction: "income" | "expense", categoryId: string, payee: string, t: string) => ({ entryId: `fin-${randomUUID()}`, scopeType, scopeId, direction, date: now.slice(0, 10), grossCents: fee, categoryId, payee, description: t, reference: invoiceId, status: "pending", createdAt: now, createdBy: o.by });
      await db.collection(FINANCE).insertOne(entry("association", o.associationId, "income", "inc-competition", clubId, `Entry invoiced to ${clubId}: ${description}`));
      await db.collection(FINANCE).insertOne(entry("club", clubId, "expense", "exp-affiliation", o.associationId, `Entry fee to ${o.associationId}: ${description}`));
      await db.collection(ENTRIES).updateOne({ entryId: o.entryId }, { $set: { invoiceId } });
    }
  } else {
    const res = await db.collection(ENTRIES).updateOne({ entryId: o.entryId, status: { $in: ["submitted", "waitlisted", "declined"] } }, { $set: { status: next, decidedAt: now, decidedBy: o.by, decisionNote: note } });
    if (!res.matchedCount) return { ok: false, error: "This entry was just decided by someone else", status: 409 };
  }

  const verb = next === "approved" ? "approved" : next === "declined" ? "declined" : "waitlisted";
  await notifyClub(db, clubId, { kind: "competition-entry", title: `${teamName}: entry ${verb}`, message: `${teamName} in ${compName}: ${verb}.${note ? ` ${note}` : ""}${invoiceId ? ` The entry fee of ${money(Number(e.feeCents ?? 0))} has been invoiced to your club.` : ""}`, link: "/admin/team-entries", refId: `${o.entryId}-${next}`, now: o.now }).catch(() => undefined);
  return { ok: true, status: next, invoiceId };
}

/** The club takes an entry back, until the association has approved it. */
export async function withdrawEntry(db: Db, o: { clubId: string; entryId: string; now?: Date }): Promise<{ ok: boolean; error?: string; status?: number }> {
  const res = await db.collection(ENTRIES).updateOne({ entryId: o.entryId, clubId: o.clubId, status: { $in: ["submitted", "waitlisted", "declined"] } }, { $set: { status: "withdrawn", withdrawnAt: (o.now ?? new Date()).toISOString() } });
  if (res.matchedCount) return { ok: true };
  const e = await db.collection(ENTRIES).findOne({ entryId: o.entryId, clubId: o.clubId });
  return e ? { ok: false, error: "This entry is already approved; ask the association to remove it", status: 409 } : { ok: false, error: "Entry not found", status: 404 };
}

/** Place in the queue for each waitlisted entry: 1 is first, counted within the same competition and division, by when it was waitlisted. */
export function waitlistPositions(all: Record<string, unknown>[]): Map<string, number> {
  const out = new Map<string, number>();
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const e of all) {
    if (e.status !== "waitlisted") continue;
    const k = `${String(e.seasonCompetitionId)}|${String(e.divisionId)}`;
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  for (const g of groups.values()) {
    g.sort((a, b) => String(a.decidedAt ?? a.submittedAt ?? "").localeCompare(String(b.decidedAt ?? b.submittedAt ?? "")));
    g.forEach((e, i) => out.set(String(e.entryId), i + 1));
  }
  return out;
}
