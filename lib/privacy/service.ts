// lib/privacy/service.ts
// Builds a person's data export and carries out erasure, from the data map. Database work only; the rules for
// who may ask and who may approve are in rules.ts and the routes.

import type { Db } from "mongodb";
import { SOURCES, filterFor, sourceByCollection, stripFields, type Source } from "@/lib/privacy/dataMap";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const MAX_EXPORT_DOCS = 5000;

export interface Ids { memberId: string; userIds: string[]; /** The member id plus the record's database id, since some collections hold one and some the other. */ keys: string[] }

export async function subjectIds(db: Db, memberId: string): Promise<Ids> {
  // Logins may hold the member's own id ("MBR-...") or the record's database id; look for both.
  const rec = (await db.collection("members").findOne({ memberId }, { projection: { _id: 1 } })) as Doc | null;
  const keys = [memberId, ...(rec?._id ? [String(rec._id)] : [])];
  const users = (await db.collection("users").find({ memberId: { $in: keys } }, { projection: { userId: 1 } }).toArray()) as Doc[];
  return { memberId, keys, userIds: users.map((u) => String(u.userId ?? "")).filter(Boolean) };
}

/** The Mongo filter for a source, reaching child collections (evidence) through their parent. */
export async function resolveFilter(db: Db, s: Source, ids: Ids): Promise<Record<string, unknown>> {
  if (s.via) {
    const parent = sourceByCollection(s.via.from);
    if (!parent) return { _id: { $exists: false } };
    const rows = (await db.collection(parent.collection).find(await resolveFilter(db, parent, ids), { projection: { [s.via.foreignField]: 1 } }).toArray()) as Doc[];
    const values = rows.map((r) => String(r[s.via!.foreignField] ?? "")).filter(Boolean);
    return filterFor(s, values);
  }
  return filterFor(s, s.keyedBy === "user" ? ids.userIds : ids.keys);
}

export interface ExportSection { collection: string; label: string; category: string; sensitive: boolean; count: number; truncated?: boolean; records: Record<string, unknown>[] }
export interface ExportBundle {
  format: "hockey-app-privacy-export"; version: 1; generatedAt: string; subject: { memberId: string };
  sections: ExportSection[]; withheld: { collection: string; label: string; reason: string }[]; notes: string[];
}

export const EXPORT_NOTES = [
  "This file is a copy of the personal information we hold about you, in JSON so you can open it or move it elsewhere.",
  "Uploaded certificates and medical letters are listed but not embedded; you can open your own files from the screen where you uploaded them.",
  "Opinions that selectors and administrators recorded about you, and conduct or safety reports, are checked by a person before release. If something is held back it is listed under 'withheld' with the reason.",
  "Information that also identifies other people has been left out.",
];

export async function buildExport(db: Db, memberId: string, now = new Date()): Promise<ExportBundle> {
  const ids = await subjectIds(db, memberId);
  const sections: ExportSection[] = [];
  const withheld: ExportBundle["withheld"] = [];
  for (const s of SOURCES) {
    if (s.export === false) continue;
    if (s.export === "review") {
      const n = await db.collection(s.collection).countDocuments(await resolveFilter(db, s, ids));
      if (n) withheld.push({ collection: s.collection, label: s.label, reason: s.retain?.reason ?? s.manualReview ?? "Held back for a person to check before release." });
      continue;
    }
    const filter = await resolveFilter(db, s, ids);
    const rows = (await db.collection(s.collection).find(filter).limit(MAX_EXPORT_DOCS + 1).toArray()) as Doc[];
    if (!rows.length) continue;
    const truncated = rows.length > MAX_EXPORT_DOCS;
    sections.push({
      collection: s.collection, label: s.label, category: s.category, sensitive: !!s.sensitive, count: Math.min(rows.length, MAX_EXPORT_DOCS), ...(truncated ? { truncated: true } : {}),
      records: rows.slice(0, MAX_EXPORT_DOCS).map((r) => stripFields(r, s.stripFromExport)),
    });
  }
  return { format: "hockey-app-privacy-export", version: 1, generatedAt: now.toISOString(), subject: { memberId }, sections, withheld, notes: EXPORT_NOTES };
}

export interface PlanLine {
  collection: string; label: string; count: number; action: "delete" | "anonymise" | "retain";
  /** What stays, and why (anonymise and retain). */
  reason?: string; ground?: string; manualReview?: string;
}
export interface ErasurePlan { memberId: string; generatedAt: string; lines: PlanLine[]; blockers: string[]; reviews: string[] }

/** What would stop an erasure going ahead right now. */
export async function erasureBlockers(db: Db, memberId: string, today = new Date().toISOString().slice(0, 10)): Promise<string[]> {
  const out: string[] = [];
  const sus = (await db.collection("member_suspensions").find({ memberId, status: "active" }).toArray()) as Doc[];
  if (sus.some((x) => !x.to || String(x.to) >= today)) out.push("There is a suspension in force. It has to end or be lifted first, or the request refused on safety grounds.");
  const owing = await db.collection("payments").countDocuments({ memberId, status: "pending" });
  if (owing) out.push(`There ${owing === 1 ? "is 1 unpaid payment" : `are ${owing} unpaid payments`}. Settle or cancel them first, or refuse on legal grounds.`);
  return out;
}

export async function planErasure(db: Db, memberId: string, now = new Date()): Promise<ErasurePlan> {
  const ids = await subjectIds(db, memberId);
  const lines: PlanLine[] = [];
  const reviews: string[] = [];
  for (const s of SOURCES) {
    const count = await db.collection(s.collection).countDocuments(await resolveFilter(db, s, ids));
    if (s.manualReview) reviews.push(`${s.label}: ${s.manualReview}`);
    if (!count) continue;
    lines.push({ collection: s.collection, label: s.label, count, action: s.onErasure, ...(s.retain ? { reason: s.retain.reason, ground: s.retain.ground } : {}), ...(s.manualReview ? { manualReview: s.manualReview } : {}) });
  }
  return { memberId, generatedAt: now.toISOString(), lines, blockers: await erasureBlockers(db, memberId), reviews };
}

export interface ErasureResult { memberId: string; at: string; done: { collection: string; action: string; count: number }[]; filesRemoved: number }

function valuesAt(doc: Doc, path: string): string[] {
  let cur: unknown = doc;
  for (const k of path.split(".")) cur = cur && typeof cur === "object" ? (cur as Doc)[k] : undefined;
  return typeof cur === "string" && cur ? [cur] : [];
}

/**
 * Carries out the erasure. Children (evidence) go first, the member record last, so a failure part way
 * leaves a state that can be run again: everything here is idempotent.
 */
export async function executeErasure(db: Db, memberId: string, o: { requestId: string; removeFile?: (url: string) => Promise<boolean>; now?: Date }): Promise<ErasureResult> {
  const now = o.now ?? new Date();
  const ids = await subjectIds(db, memberId);
  const order = [...SOURCES.filter((s) => s.via), ...SOURCES.filter((s) => !s.via && s.collection !== "members"), ...SOURCES.filter((s) => s.collection === "members")];
  const done: ErasureResult["done"] = [];
  let filesRemoved = 0;
  for (const s of order) {
    if (s.onErasure === "retain") continue;
    const filter = await resolveFilter(db, s, ids);
    const col = db.collection(s.collection);
    let urls: string[] = [];
    if (s.files?.length) {
      const rows = (await col.find(filter).limit(10000).toArray()) as Doc[];
      urls = rows.flatMap((r) => s.files!.flatMap((f) => valuesAt(r, f)));
    }
    let count = 0;
    if (s.onErasure === "delete") {
      count = (await col.deleteMany(filter)).deletedCount ?? 0;
    } else {
      const set = { ...(s.anonymise?.set ?? {}), ...(s.collection === "members" ? { erasedAt: now.toISOString(), erasureRequestId: o.requestId } : {}) };
      const unset = Object.fromEntries((s.anonymise?.unset ?? []).map((f) => [f, ""]));
      const update: Doc = {};
      if (Object.keys(set).length) update.$set = set;
      if (Object.keys(unset).length) update.$unset = unset;
      count = Object.keys(update).length ? (await col.updateMany(filter, update)).modifiedCount ?? 0 : 0;
    }
    if (count) done.push({ collection: s.collection, action: s.onErasure, count });
    if (o.removeFile) for (const u of urls) if (await o.removeFile(u)) filesRemoved++;
  }
  return { memberId, at: now.toISOString(), done, filesRemoved };
}

/**
 * Collections whose documents carry a member-id style field but are not in the data map. Run by the coverage
 * script so a new feature that stores personal data cannot be missed by export and erasure.
 */
export async function unmappedCollections(db: Db, fields = ["memberId", "playerId", "userId", "nomineeId", "subjectMemberId"]): Promise<{ collection: string; field: string }[]> {
  const known = new Set(SOURCES.map((s) => s.collection));
  const IGNORE = new Set(["system.indexes", "privacy_requests"]);
  const out: { collection: string; field: string }[] = [];
  const names = (await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  for (const name of names) {
    if (known.has(name) || IGNORE.has(name)) continue;
    const sample = (await db.collection(name).find({}).limit(25).toArray()) as Doc[];
    for (const f of fields) if (sample.some((d) => d[f] !== undefined)) { out.push({ collection: name, field: f }); break; }
  }
  return out.sort((a, b) => a.collection.localeCompare(b.collection));
}
