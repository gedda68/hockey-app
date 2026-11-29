// lib/audit/archiveDelete.ts
// "Delete" that can be traced and undone. Instead of removing a document outright, copy it into
// `deleted_records` (who, when, which collection, the full document), write an audit entry, then delete.
// Read paths are untouched, so nothing that lists the collection has to learn about a deleted flag, and
// restoreDeleted() puts the document back exactly as it was.
//
//   await archiveDelete(db.collection("clubs"), { id }, { reason: "Duplicate club" });

import type { Collection, Document, Filter } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";

export const DELETED_COLLECTION = "deleted_records";
/** Safety cap on how many documents one call will archive; beyond it the rest are still deleted but flagged. */
export const MAX_ARCHIVE = 2000;

export interface Actor { userId: string; email?: string; role?: string }
export interface ArchiveOptions {
  actor?: Actor;
  reason?: string;
  /** Organisation the record belongs to, so a club or association can see its own deletions. */
  scope?: { type: "association" | "club"; id: string };
  /** Pass a transaction/session through (only used for the delete itself). */
  mongoSession?: import("mongodb").ClientSession;
}
export interface ArchiveResult { deletedCount: number; archivedCount: number; truncated: boolean }

async function resolveActor(given?: Actor): Promise<Actor> {
  if (given) return given;
  try {
    const s = await getSession();
    if (s) return { userId: s.userId, email: s.email, role: s.role };
  } catch { /* no request context (cron, script) */ }
  return { userId: "system" };
}

function newId() {
  return `del-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function run(coll: Collection<Document>, filter: Filter<Document>, many: boolean, opts: ArchiveOptions): Promise<ArchiveResult> {
  const db = await getDatabase();
  const actor = await resolveActor(opts.actor);
  const docs = await coll.find(filter).limit(many ? MAX_ARCHIVE + 1 : 1).toArray();
  const truncated = docs.length > MAX_ARCHIVE;
  const toArchive = truncated ? docs.slice(0, MAX_ARCHIVE) : docs;

  if (toArchive.length > 0) {
    const at = new Date().toISOString();
    await db.collection(DELETED_COLLECTION).insertMany(
      toArchive.map((d) => ({
        deletedId: newId(),
        collection: coll.collectionName,
        document: d,
        originalId: d._id,
        deletedAt: at,
        deletedBy: actor,
        ...(opts.reason ? { reason: opts.reason } : {}),
        ...(opts.scope ? { scope: opts.scope } : {}),
        restoredAt: null,
      })),
    );
  }

  const res = many
    ? await coll.deleteMany(filter, opts.mongoSession ? { session: opts.mongoSession } : undefined)
    : await coll.deleteOne(filter, opts.mongoSession ? { session: opts.mongoSession } : undefined);

  if (res.deletedCount > 0) {
    await logPlatformAudit({
      userId: actor.userId,
      userEmail: actor.email,
      category: "deletion",
      action: many ? "delete_many" : "delete",
      resourceType: coll.collectionName,
      resourceId: String(toArchive[0]?.["_id"] ?? ""),
      summary: `Deleted ${res.deletedCount} from ${coll.collectionName}${opts.reason ? `: ${opts.reason}` : ""}`,
      metadata: { filter: JSON.stringify(filter).slice(0, 500), archived: toArchive.length, truncated, ...(opts.scope ? { scope: opts.scope } : {}) },
    });
  }
  return { deletedCount: res.deletedCount, archivedCount: toArchive.length, truncated };
}

export function archiveDelete(coll: Collection<Document>, filter: Filter<Document>, opts: ArchiveOptions = {}) {
  return run(coll, filter, false, opts);
}
export function archiveDeleteMany(coll: Collection<Document>, filter: Filter<Document>, opts: ArchiveOptions = {}) {
  return run(coll, filter, true, opts);
}

/** Puts an archived document back in its collection. Fails if something now occupies its _id. */
export async function restoreDeleted(deletedId: string, actor?: Actor): Promise<{ ok: true } | { ok: false; error: string }> {
  const db = await getDatabase();
  const rec = await db.collection(DELETED_COLLECTION).findOne({ deletedId });
  if (!rec) return { ok: false, error: "No such deleted record" };
  if (rec.restoredAt) return { ok: false, error: "Already restored" };
  try {
    await db.collection(String(rec.collection)).insertOne(rec.document as Document);
  } catch {
    return { ok: false, error: "Something with the same id already exists in the collection" };
  }
  const who = await resolveActor(actor);
  const at = new Date().toISOString();
  await db.collection(DELETED_COLLECTION).updateOne({ deletedId }, { $set: { restoredAt: at, restoredBy: who } });
  await logPlatformAudit({
    userId: who.userId, userEmail: who.email, category: "deletion", action: "restore",
    resourceType: String(rec.collection), resourceId: String(rec.originalId ?? ""),
    summary: `Restored ${String(rec.collection)} record ${deletedId}`,
  });
  return { ok: true };
}
