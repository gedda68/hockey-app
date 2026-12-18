/**
 * scripts/check-affiliation-invoices.ts   (READ-ONLY — it never writes anything)
 *
 * Lists the affiliation invoices for a year and flags any that were worked out from too few people. Before the
 * registrations fix, invoices were counted from an older collection that held nobody, so they came out at $0 or low.
 *
 *   npm run check:affiliation-invoices -- [--year 2026]
 *
 * For each invoice it shows what was billed (people counted, amount, status) against how many people are
 * registered under that association today, and marks it CHECK when it counted fewer than half of them.
 * What to do about a flagged invoice is a decision for the issuing association; this only shows them.
 */
import "./load-env";
import { MongoClient } from "mongodb";
import { findActiveRegistrations, seasonKeys } from "../lib/registrations/activeRegistrations";
import { clubRefsUnder, descendantAssociationIds } from "../lib/surveys/audience";

const DB_NAME = process.env.DB_NAME || "hockey-app";
const arg = (n: string) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : undefined; };
type Doc = Record<string, any>;
const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2 })}`;

async function main() {
  const year = parseInt(arg("year") ?? String(new Date().getFullYear()), 10);
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  const db = client.db(DB_NAME);

  const invoices = (await db.collection("association_invoices").find({ kind: "affiliation", year }).toArray()) as Doc[];
  const assocs = (await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1, name: 1 } }).toArray()) as Doc[];
  const name = new Map(assocs.map((a) => [String(a.associationId), String(a.name ?? a.associationId)]));
  console.log(`Affiliation invoices for ${year}: ${invoices.length}\n`);
  if (!invoices.length) { console.log("Nothing to check."); await client.close(); return; }

  let flagged = 0, billed = 0;
  for (const inv of invoices.sort((a, b) => String(a.billedAssociationId).localeCompare(String(b.billedAssociationId)))) {
    const billedId = String(inv.billedAssociationId);
    const counts = inv.counts ?? {};
    const counted = Number(counts.junior ?? 0) + Number(counts.senior ?? 0) + Number(counts.masters ?? 0);
    const refs = await clubRefsUnder(db, descendantAssociationIds(assocs as never, billedId));
    const regs = refs.length ? await findActiveRegistrations(db, { clubId: { $in: refs }, seasonYear: { $in: seasonKeys(year) } }, { memberId: 1 }) : [];
    const now = new Set(regs.map((r) => String(r.memberId))).size;
    const bad = now > 0 && counted < now / 2;
    if (bad) flagged++;
    billed += Number(inv.amountCents ?? 0);
    console.log(`${bad ? "CHECK " : "ok    "} ${name.get(billedId) ?? billedId}: billed ${money(Number(inv.amountCents ?? 0))} for ${counted} players (${inv.status}); ${now} registered now`);
  }
  console.log(`\n${invoices.length} invoices, ${money(billed)} billed in total, ${flagged} marked CHECK.`);
  if (flagged) console.log("A CHECK invoice counted fewer than half of today's registered people. Review it with the issuing association before it is paid.");
  await client.close();
}
main().catch((e) => { console.error(e.message ?? e); process.exit(1); });
