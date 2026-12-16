/**
 * Moves existing member photos from public storage to private storage.
 *
 *   npx tsx scripts/move-member-photos-private.ts            # dry run: lists what would move
 *   npx tsx scripts/move-member-photos-private.ts --apply    # does it
 *
 * For each member whose personalInfo.photoUrl is a public file (a /member-photos, /uploads/players or /avatars path, or a
 * public Blob address) the file is copied into private storage, the member record is pointed at the private copy,
 * and the public copy is removed only when the copy and the update both succeeded.
 * Reads MONGODB_URI (and BLOB_READ_WRITE_TOKEN when Blob is used). Run it against a backup first.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { MongoClient } from "mongodb";
import { isBlobUrl, storePrivate, deleteStored } from "../lib/uploads/storage";
import { sniffPublicFile, extensionFor } from "../lib/uploads/safeUpload";

const LOCAL = /^\/(member-photos|uploads\/players|avatars)\//;

async function bytesOf(url: string): Promise<Buffer | null> {
  if (isBlobUrl(url)) { const r = await fetch(url); return r.ok ? Buffer.from(await r.arrayBuffer()) : null; }
  if (!LOCAL.test(url) || url.includes("..")) return null;
  try { return await readFile(path.join(process.cwd(), "public", ...url.split("/").filter(Boolean))); } catch { return null; }
}

async function main() {
  const apply = process.argv.includes("--apply");
  const client = new MongoClient(process.env.MONGODB_URI ?? "");
  await client.connect();
  const members = client.db(process.env.MONGODB_DB || undefined).collection("members");
  let seen = 0, moved = 0, skipped = 0;
  for await (const m of members.find({ "personalInfo.photoUrl": { $type: "string", $ne: "" } }, { projection: { memberId: 1, "personalInfo.photoUrl": 1 } })) {
    const url = String(m.personalInfo.photoUrl);
    if (!(isBlobUrl(url) || LOCAL.test(url))) continue;
    seen++;
    if (!apply) { console.log(`would move ${m.memberId}: ${url}`); continue; }
    const buf = await bytesOf(url);
    const real = buf && sniffPublicFile(buf);
    if (!buf || !real || real === "application/pdf") { console.log(`skip ${m.memberId}: can't read a photo at ${url}`); skipped++; continue; }
    const ref = await storePrivate(`members/${Date.now()}-${m.memberId}.${extensionFor(real)}`, buf, real);
    const r = await members.updateOne({ _id: m._id, "personalInfo.photoUrl": url }, { $set: { "personalInfo.photoUrl": ref } });
    if (r.modifiedCount === 1) { moved++; await deleteStored(url); console.log(`moved ${m.memberId}`); }
  }
  console.log(`${apply ? "Done" : "Dry run"}: ${seen} public photos found, ${moved} moved, ${skipped} skipped.`);
  await client.close();
}
main().catch((e) => { console.error(e); process.exit(1); });
