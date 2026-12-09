/**
 * scripts/scope-rosters.ts
 *
 * Representative rosters now belong to one association, so each association's site shows only its own teams.
 * This gives the rosters you already have an owner and lets two associations each have, say, an "Open Men" roster.
 *
 *   npm run scope:rosters -- --association bha            # show what would change
 *   npm run scope:rosters -- --association bha --apply    # do it
 *
 * 1. Rosters with no association get the one you name (only those; rosters that already have one are left alone).
 * 2. The "one roster per age group" index is replaced with one per association, age group and season.
 */
import "./load-env";
import { MongoClient } from "mongodb";

async function main() {
  const i = process.argv.indexOf("--association");
  const association = i > 0 ? process.argv[i + 1] : "";
  const apply = process.argv.includes("--apply");
  if (!association) throw new Error("Give --association <associationId>, the association that owns the existing rosters.");
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || "hockey-app");
    if (!(await db.collection("associations").findOne({ associationId: association }))) throw new Error(`Association "${association}" not found.`);
    const rosters = db.collection("rosters");
    const unowned = await rosters.countDocuments({ $or: [{ associationId: { $exists: false } }, { associationId: null }, { associationId: "" }] });
    console.log(`${unowned} roster(s) have no association; ${apply ? "assigning them to" : "would assign them to"} ${association}.`);
    // A database that has never held a roster has no collection yet: there is nothing to migrate.
    const exists = (await db.listCollections({ name: "rosters" }, { nameOnly: true }).toArray()).length > 0;
    if (!exists) console.log("There is no rosters collection yet, so there are no existing rosters to assign.");
    const idx = exists ? await rosters.indexes() : [];
    const old = idx.filter((x) => x.unique && x.name !== "_id_" && Object.keys(x.key).join() !== "associationId,ageGroup,season");
    for (const x of old) console.log(`${apply ? "dropping" : "would drop"} index ${x.name} ${JSON.stringify(x.key)}`);
    if (!apply) { console.log("Dry run: nothing changed. Add --apply."); return; }
    await rosters.updateMany({ $or: [{ associationId: { $exists: false } }, { associationId: null }, { associationId: "" }] }, { $set: { associationId: association } });
    for (const x of old) await rosters.dropIndex(x.name!);
    await rosters.createIndex({ associationId: 1, ageGroup: 1, season: 1 }, { unique: true });
    console.log("Done.");
  } finally { await client.close(); }
}
main().catch((e) => { console.error(e); process.exit(1); });
