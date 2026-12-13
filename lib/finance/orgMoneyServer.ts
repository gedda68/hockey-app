// lib/finance/orgMoneyServer.ts — loads an association's or club's open invoices and works out who owes what.
import type { Db } from "mongodb";
import { INVOICES_COL } from "@/lib/finance/fines";
import { byOrganisation, orgMoney, type InvoiceLike, type Party } from "@/lib/finance/orgMoney";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const dayOf = (d: Date) => new Date(d.getTime() + 10 * 3600_000).toISOString().slice(0, 10);

export interface OrgMoneyView {
  owedToYou: { totalCents: number; overdueCents: number; count: number; byOrg: { id: string; name: string; cents: number; overdueCents: number; count: number }[] };
  youOwe: { totalCents: number; overdueCents: number; count: number; byOrg: { id: string; name: string; cents: number; overdueCents: number; count: number }[] };
}

export async function loadOrgMoney(db: Db, me: Party, now: Date = new Date()): Promise<OrgMoneyView> {
  const ids = [me.id, ...(me.refs ?? [])];
  const q = me.type === "association" ? { $or: [{ issuerAssociationId: { $in: ids } }, { billedAssociationId: { $in: ids } }] } : { billedClubId: { $in: ids } };
  const invoices = (await db.collection(INVOICES_COL).find({ status: "issued", ...q }, { projection: { _id: 0 } }).limit(2000).toArray()) as Doc[];
  const m = orgMoney(invoices as InvoiceLike[], me, dayOf(now));
  const clubIds = [...m.owedToYou.lines, ...m.youOwe.lines].filter((l) => l.otherType === "club").map((l) => l.otherId);
  const assocIds = [...m.owedToYou.lines, ...m.youOwe.lines].filter((l) => l.otherType === "association").map((l) => l.otherId);
  const [clubs, assocs] = await Promise.all([
    clubIds.length ? (db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { id: 1, clubId: 1, name: 1 } }).toArray() as Promise<Doc[]>) : [],
    assocIds.length ? (db.collection("associations").find({ associationId: { $in: assocIds } }, { projection: { associationId: 1, name: 1 } }).toArray() as Promise<Doc[]>) : [],
  ]);
  const names = new Map<string, string>([...clubs.flatMap((c) => [[String(c.id), String(c.name)], [String(c.clubId), String(c.name)]] as [string, string][]), ...assocs.map((a) => [String(a.associationId), String(a.name)] as [string, string])]);
  const view = (s: typeof m.owedToYou) => ({ totalCents: s.totalCents, overdueCents: s.overdueCents, count: s.count, byOrg: byOrganisation(s.lines, names).slice(0, 10) });
  return { owedToYou: view(m.owedToYou), youOwe: view(m.youOwe) };
}
