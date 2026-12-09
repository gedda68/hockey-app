/**
 * scripts/assign-club-association.ts
 *
 * Gives clubs that belong to no association a home. Clubs made by the Altius import for visiting teams start with none.
 *
 *   npm run assign:clubs                                   # lists clubs with no association (changes nothing)
 *   npm run assign:clubs -- --set club-altius-mhc=gha      # dry run: shows what it would change
 *   npm run assign:clubs -- --set club-altius-mhc=gha --apply
 *
 * It warns when the association already has a club with the same name, which usually means two records for one club.
 */
import "./load-env";
import { MongoClient } from "mongodb";

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const sets = args.flatMap((a, i) => (args[i - 1] === "--set" ? [a] : [])).map((s) => s.split("=") as [string, string]);
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  const db = client.db(process.env.DB_NAME || "hockey-app");
  const clubs = db.collection("clubs");

  const orphans = await clubs.find({ $and: [{ $or: [{ parentAssociationId: null }, { parentAssociationId: "" }, { parentAssociationId: { $exists: false } }] }, { $or: [{ associationId: null }, { associationId: "" }, { associationId: { $exists: false } }] }] }, { projection: { id: 1, name: 1, shortName: 1 } }).toArray();
  console.log(`${orphans.length} club(s) belong to no association:`);
  for (const c of orphans) console.log(`  ${c.id}  ${c.name ?? ""} (${c.shortName ?? ""})`);
  if (!sets.length) { console.log("\nUse --set <clubId>=<associationId> to assign one."); await client.close(); return; }

  for (const [clubId, associationId] of sets) {
    const club = await clubs.findOne({ id: clubId });
    const assoc = await db.collection("associations").findOne({ associationId }, { projection: { name: 1 } });
    if (!club) { console.log(`✗ No club "${clubId}".`); continue; }
    if (!assoc) { console.log(`✗ No association "${associationId}".`); continue; }
    const twin = await clubs.findOne({ id: { $ne: clubId }, name: club.name, $or: [{ parentAssociationId: associationId }, { associationId }] }, { projection: { id: 1 } });
    if (twin) console.log(`! ${assoc.name} already has a club called "${club.name}" (${twin.id}). Check these aren't the same club before applying.`);
    console.log(`${apply ? "→" : "would set"} ${clubId} (${club.name}) → ${assoc.name} (${associationId})`);
    if (apply) await clubs.updateOne({ id: clubId }, { $set: { parentAssociationId: associationId, associationId, updatedAt: new Date().toISOString() } });
  }
  if (!apply) console.log("\nDry run. Add --apply to save.");
  await client.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
