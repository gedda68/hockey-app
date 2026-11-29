/**
 * scripts/migrate-member-audit-log.ts
 *
 * The member audit log used to be written to a database literally named "hockey" while the rest of
 * the app (and the page that shows it) uses DB_NAME. This copies any entries from the old place into
 * the app database. Matches on auditId, so it is safe to re-run.
 *
 *   npm run migrate:member-audit            # dry run: counts only
 *   npm run migrate:member-audit -- --apply
 */
import "./load-env";
import { MongoClient } from "mongodb";

const OLD_DB = "hockey";

async function main() {
  const apply = process.argv.includes("--apply");
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI is not set");
  const target = process.env.DB_NAME?.trim() || "hockey-app";
  if (target === OLD_DB) {
    console.log(`DB_NAME is already "${OLD_DB}", nothing to migrate.`);
    return;
  }
  const client = await new MongoClient(uri).connect();
  try {
    const from = client.db(OLD_DB).collection("member_audit_log");
    const to = client.db(target).collection("member_audit_log");
    const docs = await from.find({}).toArray();
    const have = new Set((await to.find({}, { projection: { auditId: 1 } }).toArray()).map((d) => d.auditId));
    const missing = docs.filter((d) => d.auditId && !have.has(d.auditId));
    console.log(`${docs.length} entries in "${OLD_DB}", ${missing.length} not yet in "${target}".`);
    if (!apply) return console.log("Dry run. Re-run with --apply to copy them.");
    if (missing.length) {
      await to.insertMany(missing.map(({ _id, ...rest }) => rest));
    }
    console.log(`Copied ${missing.length}. The old collection was left in place.`);
  } finally {
    await client.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
