import "./load-env";

/**
 * scripts/privacy-coverage.ts
 *
 * Lists collections that hold member-style ids but are not in lib/privacy/dataMap.ts, so a new feature that
 * stores personal data cannot slip past exports and erasure. Read-only.
 *
 *   npm run privacy:coverage
 */

import { MongoClient } from "mongodb";
import { unmappedCollections } from "../lib/privacy/service";

const uri = process.env.MONGODB_URI;
if (!uri) { console.error("MONGODB_URI is not set (.env or .env.local)"); process.exit(1); }

async function main() {
  const client = new MongoClient(uri!);
  try {
    await client.connect();
    const db = client.db(process.env.DB_NAME ?? "hockey-app");
    const rows = await unmappedCollections(db);
    if (!rows.length) { console.log("\nEvery collection with member ids is in the privacy data map.\n"); return; }
    console.log("\nNot in the privacy data map (add each to lib/privacy/dataMap.ts):\n");
    for (const r of rows) console.log(`  ${r.collection}  (field: ${r.field})`);
    console.log("");
    process.exitCode = 1;
  } finally {
    await client.close();
  }
}
main();
