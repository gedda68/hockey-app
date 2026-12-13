// Seeds the few records the public club and association pages need, in a throwaway database (CI only).
// Refuses to run unless MONGODB_URI points at localhost, so it can never touch a real database.
import { MongoClient } from "mongodb";

const uri = process.env.MONGODB_URI || "";
if (!/^mongodb:\/\/(localhost|127\.0\.0\.1)[:/]/.test(uri)) {
  console.error("seed.mjs only runs against a local MongoDB. Nothing done.");
  process.exit(1);
}
const client = new MongoClient(uri);
await client.connect();
const db = client.db(process.env.DB_NAME || "hockey-ci");
const now = new Date();
await db.collection("associations").deleteMany({ associationId: "ci-assoc" });
await db.collection("clubs").deleteMany({ id: "ci-club" });
await db.collection("associations").insertOne({
  associationId: "ci-assoc", name: "CI Hockey Association", code: "CIA", slug: "ci-assoc", level: 1, status: "active",
  branding: { primaryColor: "#06054e", secondaryColor: "#1a1870", accentColor: "#ffd700" }, createdAt: now, updatedAt: now,
});
await db.collection("clubs").insertOne({
  id: "ci-club", clubId: "ci-club", slug: "ci-club", name: "CI Hockey Club", shortName: "CIHC", status: "active", active: true,
  parentAssociationId: "ci-assoc", associationId: "ci-assoc",
  colors: { primary: "#06054e", secondary: "#ffd700", accent: "#ffd700" }, createdAt: now, updatedAt: now,
});
console.log("seeded ci-assoc and ci-club");
await client.close();
