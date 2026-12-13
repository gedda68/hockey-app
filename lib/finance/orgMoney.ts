// lib/finance/orgMoney.ts — what an association or club is owed by, and owes to, other associations and clubs: its open (issued) invoices.
// Affiliation fees fall due on the invoice's due date with the late surcharge added; fines have no due date, so they count as overdue
// once they pass the first reminder (14 days). Pure; amounts in cents.
import { amountDueCents } from "@/lib/finance/affiliation";

export interface InvoiceLike {
  invoiceId: string; kind: string; status: string;
  issuerAssociationId?: string; billedAssociationId?: string; billedClubId?: string;
  amountCents?: number; baseCents?: number; dueDate?: string; issuedAt?: string; description?: string;
}
export type Party = { type: "association" | "club"; id: string; refs?: string[] };
export interface Line { invoiceId: string; kind: string; otherId: string; otherType: "association" | "club"; amountCents: number; overdue: boolean; dueDate: string | null; description: string }
export interface Side { totalCents: number; overdueCents: number; count: number; lines: Line[] }
export interface OrgMoney { owedToYou: Side; youOwe: Side }

export const FINE_OVERDUE_DAYS = 14;
const DAY = 86_400_000;
const empty = (): Side => ({ totalCents: 0, overdueCents: 0, count: 0, lines: [] });

export function invoiceAmount(inv: InvoiceLike, today: string): number {
  if (inv.kind === "affiliation" && inv.dueDate) return amountDueCents(Number(inv.baseCents ?? inv.amountCents ?? 0), inv.dueDate, today).amountCents;
  return Number(inv.amountCents ?? 0);
}
export function isOverdue(inv: InvoiceLike, today: string): boolean {
  if (inv.dueDate) return inv.dueDate < today;
  if (inv.kind === "fine" && inv.issuedAt) return (Date.parse(`${today}T00:00:00Z`) - Date.parse(inv.issuedAt)) / DAY >= FINE_OVERDUE_DAYS;
  return false;
}

/** Open invoices from this party's side: what others owe it, and what it owes others. */
export function orgMoney(invoices: InvoiceLike[], me: Party, today: string): OrgMoney {
  const out: OrgMoney = { owedToYou: empty(), youOwe: empty() };
  const mine = new Set([me.id, ...(me.refs ?? [])]);
  for (const inv of invoices) {
    if (inv.status !== "issued") continue;
    const amount = invoiceAmount(inv, today), overdue = isOverdue(inv, today);
    const issuedByMe = me.type === "association" && mine.has(String(inv.issuerAssociationId ?? ""));
    const billedMe = me.type === "association" ? mine.has(String(inv.billedAssociationId ?? "")) : mine.has(String(inv.billedClubId ?? ""));
    // A fine an association issues to itself is not money owed to anyone else.
    if (issuedByMe && billedMe) continue;
    const side = issuedByMe ? out.owedToYou : billedMe ? out.youOwe : null;
    if (!side) continue;
    const other = issuedByMe
      ? (inv.billedClubId ? { type: "club" as const, id: String(inv.billedClubId) } : { type: "association" as const, id: String(inv.billedAssociationId ?? "") })
      : { type: "association" as const, id: String(inv.issuerAssociationId ?? "") };
    side.lines.push({ invoiceId: inv.invoiceId, kind: inv.kind, otherId: other.id, otherType: other.type, amountCents: amount, overdue, dueDate: inv.dueDate ?? null, description: String(inv.description ?? "") });
    side.totalCents += amount; side.count++;
    if (overdue) side.overdueCents += amount;
  }
  for (const s of [out.owedToYou, out.youOwe]) s.lines.sort((a, b) => Number(b.overdue) - Number(a.overdue) || b.amountCents - a.amountCents);
  return out;
}

/** Collapse lines to one per organisation. */
export function byOrganisation(lines: Line[], names: Map<string, string>): { id: string; name: string; cents: number; overdueCents: number; count: number }[] {
  const m = new Map<string, { id: string; name: string; cents: number; overdueCents: number; count: number }>();
  for (const l of lines) {
    const k = `${l.otherType}:${l.otherId}`;
    const r = m.get(k) ?? { id: l.otherId, name: names.get(l.otherId) ?? l.otherId, cents: 0, overdueCents: 0, count: 0 };
    r.cents += l.amountCents; r.count++; if (l.overdue) r.overdueCents += l.amountCents;
    m.set(k, r);
  }
  return [...m.values()].sort((a, b) => b.overdueCents - a.overdueCents || b.cents - a.cents || a.name.localeCompare(b.name));
}
