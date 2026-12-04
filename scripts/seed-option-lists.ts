// Seeds the platform drop-down lists into the database (collection club_option_lists, clubId "platform"):
// salutation, gender, relationship, state, membership type, membership role, membership status and insurers.
// Safe to run again: lists already stored are left alone. Run:  npm run seed:lists
// Use --force to overwrite the stored platform lists with the built-in and older-collection values.
import "./load-env";
import { getDatabase } from "../lib/mongodb";
import { OPTION_LISTS, PLATFORM_ID, seedPlatformLists } from "../lib/registration/clubLists";

async function main() {
  const db = await getDatabase();
  if (process.argv.includes("--force")) {
    const r = await db.collection(OPTION_LISTS).deleteMany({ clubId: PLATFORM_ID });
    console.log(`Removed ${r.deletedCount} stored platform list(s).`);
  }
  const added = await seedPlatformLists(db);
  await db.collection(OPTION_LISTS).createIndex({ clubId: 1, key: 1 }, { unique: true });
  const total = await db.collection(OPTION_LISTS).countDocuments({ clubId: PLATFORM_ID });
  console.log(`Database "${db.databaseName}": added ${added} platform list(s); ${total} stored in ${OPTION_LISTS}.`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
