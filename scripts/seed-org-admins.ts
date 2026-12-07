/**
 * scripts/seed-org-admins.ts
 *
 *   npm run seed:org-admins            # create an admin login for every association and club that has none
 *   npm run seed:org-admins -- --dry   # show who would be created
 *
 * Existing administrators are never touched. Each new login gets a random temporary password that must be
 * changed at first sign-in. The list is printed once and written to org-admin-logins.csv (keep it private,
 * hand each password to the right person, then delete the file).
 */
import "./load-env";
import { writeFileSync } from "node:fs";
import { MongoClient } from "mongodb";
import { ensureOrgAdmins } from "../lib/auth/orgAdmins";

async function main() {
  const dry = process.argv.includes("--dry");
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || "hockey-app");
    const { created, alreadyHad } = await ensureOrgAdmins(db, { userId: "seed-org-admins", username: "seed-org-admins", role: "super-admin" }, { dryRun: dry });
    console.log(`${alreadyHad} organisation(s) already had an administrator.`);
    console.log(`${created.length} ${dry ? "would be created" : "created"}:`);
    for (const c of created) console.log(`  ${c.kind.padEnd(11)} ${c.orgName.padEnd(36)} ${c.username}${dry ? "" : "  " + c.tempPassword}`);
    if (!dry && created.length) {
      const csv = ["type,organisation,username,role,temporary_password", ...created.map((c) => [c.kind, `"${c.orgName.replace(/"/g, '""')}"`, c.username, c.role, c.tempPassword].join(","))].join("\n");
      writeFileSync("org-admin-logins.csv", csv);
      console.log("\nWritten to org-admin-logins.csv — keep it private and delete it once handed over.");
    }
  } finally {
    await client.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
