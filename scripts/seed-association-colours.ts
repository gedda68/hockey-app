/**
 * scripts/seed-association-colours.ts
 *
 *   npm run seed:association-colours            # give Hockey Australia, Hockey Queensland, Rockhampton and Gold Coast their colours
 *   npm run seed:association-colours -- --dry   # show what would change
 *   npm run seed:association-colours -- --force # also overwrite colours someone has already chosen
 *
 * Only fills in associations that still have no colours (or the default navy), unless --force is given.
 * Brisbane (and any association you've styled yourself) is left alone.
 */
import "./load-env";
import { MongoClient } from "mongodb";
import { ASSOCIATION_COLOURS } from "../lib/brand/associationColours";

const DEFAULT_PRIMARY = "#06054e";

async function main() {
  const dry = process.argv.includes("--dry");
  const force = process.argv.includes("--force");
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || "hockey-app");
    for (const [associationId, c] of Object.entries(ASSOCIATION_COLOURS)) {
      const doc = await db.collection("associations").findOne({ associationId }, { projection: { branding: 1, name: 1 } });
      if (!doc) { console.log(`- ${associationId}: not found, skipped`); continue; }
      const current = String(doc.branding?.primaryColor ?? "").toLowerCase();
      if (!force && current && current !== DEFAULT_PRIMARY) { console.log(`- ${associationId}: already styled (${current}), skipped`); continue; }
      console.log(`${dry ? "would set" : "set"} ${associationId}: ${c.label}`);
      if (!dry) {
        await db.collection("associations").updateOne({ associationId }, { $set: {
          "branding.primaryColor": c.primaryColor, "branding.secondaryColor": c.secondaryColor,
          "branding.tertiaryColor": c.tertiaryColor, "branding.accentColor": c.accentColor, updatedAt: new Date(),
        } });
      }
    }
  } finally {
    await client.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
