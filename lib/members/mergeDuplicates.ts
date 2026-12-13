// lib/members/mergeDuplicates.ts
// Administrator-driven merge of two member records that are the same person, with an undo window.
// The pure matching and merging rules live in dedupe.ts / possibleDuplicates.ts; this file applies ONE chosen merge
// to the database, inside the association the administrator manages, and keeps what is needed to undo it.

import type { Db, ObjectId } from "mongodb";
import { collectIds, findDuplicateGroups, mergeMemberDocs, rewriteIds, type Doc, type MemberLite } from "./dedupe";
import { findPossibleDuplicates, type Confidence } from "./possibleDuplicates";
import { modernizeMemberFields } from "./modernize";
import { LEFT_AS_IS } from "./dedupeRunner";
import { recordMemberChange, type ChangeActor } from "./changeHistory";

export const UNDO_DAYS = 30;
export const UNDO_COLLECTION = "member_merge_undo";

/** Every club id at or below an association (follows parent links; guards against loops). */
export async function clubIdsUnder(db: Db, associationId: string): Promise<string[]> {
  const assocs = (await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1 } }).toArray()) as { associationId?: string; parentAssociationId?: string | null }[];
  const ids = new Set<string>([associationId]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const a of assocs) if (a.associationId && a.parentAssociationId && ids.has(a.parentAssociationId) && !ids.has(a.associationId)) { ids.add(a.associationId); grew = true; }
  }
  const clubs = (await db.collection("clubs").find({ parentAssociationId: { $in: [...ids] } }, { projection: { id: 1 } }).toArray()) as { id?: string }[];
  return clubs.map((c) => String(c.id ?? "")).filter(Boolean);
}

const clubOf = (d: Doc): string => String((d.membership as Doc | undefined)?.clubId ?? d.clubId ?? "");
const nameOf = (d: Doc): string => { const p = (d.personalInfo as Doc | undefined) ?? {}; return `${String(p.firstName ?? "")} ${String(p.lastName ?? "")}`.trim(); };

export interface CandidateMember { memberId: string; name: string; clubId: string; dateOfBirth: string; email: string; status: string; hasLogin: boolean }
export interface Candidate { key: string; confidence: Confidence; reason: string; members: CandidateMember[] }

const lite = (d: Doc): CandidateMember => {
  const p = (d.personalInfo as Doc | undefined) ?? {};
  const c = (d.contact as Doc | undefined) ?? {};
  return {
    memberId: String(d.memberId ?? ""), name: nameOf(d), clubId: clubOf(d),
    dateOfBirth: String(p.dateOfBirth ?? "").slice(0, 10),
    email: String(c.primaryEmail ?? c.email ?? ""),
    status: String((d.membership as Doc | undefined)?.status ?? d.status ?? ""),
    hasLogin: !!(d.auth as Doc | undefined)?.username,
  };
};

/** People in the association's clubs who look like the same person. Read-only. */
export async function findCandidates(db: Db, clubIds: string[]): Promise<Candidate[]> {
  if (!clubIds.length) return [];
  const docs = (await db.collection("members").find({ $or: [{ "membership.clubId": { $in: clubIds } }, { clubId: { $in: clubIds } }] }).toArray()) as Doc[];
  const withId = docs.filter((d) => typeof d.memberId === "string" && d.memberId);
  const byId = new Map(withId.map((d) => [String(d.memberId), d]));
  const out = new Map<string, Candidate>();
  const put = (ids: string[], confidence: Confidence, reason: string) => {
    const sorted = [...new Set(ids)].filter((i) => byId.has(i)).sort();
    if (sorted.length < 2) return;
    const key = sorted.join("|");
    if (!out.has(key)) out.set(key, { key, confidence, reason, members: sorted.map((i) => lite(byId.get(i)!)) });
  };
  const members: MemberLite[] = withId.map((d) => ({ memberId: String(d.memberId), doc: d }));
  for (const g of findDuplicateGroups(members)) put(g.memberIds, g.tier === "auto" ? "high" : "medium", g.reason);
  for (const p of findPossibleDuplicates(withId)) put(p.memberIds, p.confidence, p.reason);
  const rank = { high: 0, medium: 1, low: 2 };
  return [...out.values()].sort((a, b) => rank[a.confidence] - rank[b.confidence]).slice(0, 200);
}

interface Rewritten { collection: string; _id: unknown; before: Doc }

export type MergeResult = { ok: true; mergeId: string; referencesRewritten: number; undoUntil: string } | { ok: false; status: number; error: string };

export async function mergePair(db: Db, o: { survivorId: string; loserId: string; clubIds: string[]; actor?: ChangeActor | null; now?: Date }): Promise<MergeResult> {
  const now = o.now ?? new Date();
  if (!o.survivorId || !o.loserId || o.survivorId === o.loserId) return { ok: false, status: 400, error: "Choose two different records" };
  const survivor = (await db.collection("members").findOne({ memberId: o.survivorId })) as Doc | null;
  const loser = (await db.collection("members").findOne({ memberId: o.loserId })) as Doc | null;
  if (!survivor || !loser) return { ok: false, status: 404, error: "One of those records no longer exists" };
  // Both records must sit inside this administrator's association.
  if (!o.clubIds.includes(clubOf(survivor)) || !o.clubIds.includes(clubOf(loser))) return { ok: false, status: 403, error: "Both records must belong to clubs in your association" };
  const login = (d: Doc) => !!(d.auth as Doc | undefined)?.username;
  const linked = async (d: Doc) => (await db.collection("users").countDocuments({ memberId: String(d._id) })) > 0;
  if ((login(survivor) || (await linked(survivor))) && (login(loser) || (await linked(loser)))) {
    return { ok: false, status: 409, error: "Both records have their own login. Merge these by hand so no account is lost." };
  }

  // Find every record that mentions the removed id (history and audit data keep the old id on purpose).
  const ids = new Set([o.loserId]);
  const idMap = new Map([[o.loserId, o.survivorId]]);
  const rewritten: Rewritten[] = [];
  let count = 0;
  const names = (await db.listCollections().toArray()).map((c) => c.name).sort();
  for (const name of names) {
    if (name === "members" || name.startsWith("system.") || name === UNDO_COLLECTION || LEFT_AS_IS.test(name)) continue;
    const col = db.collection(name);
    for await (const doc of col.find({})) {
      const found = new Map<string, number>();
      collectIds(doc as Doc, ids, found);
      if (!found.size) continue;
      const { value, replaced } = rewriteIds(doc, idMap);
      if (replaced > 0) {
        rewritten.push({ collection: name, _id: doc._id, before: doc as Doc });
        await col.replaceOne({ _id: doc._id }, value as Doc);
        count += replaced;
      }
    }
  }

  const iso = now.toISOString();
  const merged = mergeMemberDocs(modernizeMemberFields(survivor), [modernizeMemberFields(loser)], iso);
  let finalDoc: Doc = merged;
  const loserAuth = loser.auth as Doc | undefined;
  if (!login(merged) && loserAuth?.username) finalDoc = { ...merged, auth: loserAuth };
  await db.collection("members").replaceOne({ _id: survivor._id as ObjectId }, finalDoc);

  // A staff login on the removed record now points at the surviving one.
  const users = await db.collection("users").find({ memberId: String(loser._id) }).toArray();
  for (const u of users) {
    rewritten.push({ collection: "users", _id: u._id, before: u as Doc });
    await db.collection("users").replaceOne({ _id: u._id }, { ...u, memberId: String(survivor._id) });
    count++;
  }

  await db.collection("members_merged_backup").insertOne({ ...loser, mergedInto: o.survivorId, mergedAt: iso });
  await db.collection("members").deleteOne({ _id: loser._id as ObjectId });

  const undoUntil = new Date(now.getTime() + UNDO_DAYS * 86400000).toISOString();
  const mergeId = `merge-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`;
  await db.collection(UNDO_COLLECTION).insertOne({
    mergeId, survivorId: o.survivorId, loserId: o.loserId, survivorBefore: survivor, loser, rewritten,
    mergedAt: iso, mergedStamp: String(finalDoc.updatedAt ?? iso), undoUntil,
    by: o.actor?.userId || o.actor?.email || "unknown",
  });
  await db.collection("member_merge_log").insertOne({ survivorId: o.survivorId, removedIds: [o.loserId], reason: "chosen by an administrator", at: iso, mergeId });

  const reason = `Merged duplicate record ${o.loserId} into ${o.survivorId}`;
  await recordMemberChange(db, { memberId: o.survivorId, clubId: clubOf(survivor), action: "update", before: survivor, after: finalDoc, actor: o.actor, reason });
  await recordMemberChange(db, { memberId: o.loserId, clubId: clubOf(loser), action: "delete", before: loser, actor: o.actor, reason });
  return { ok: true, mergeId, referencesRewritten: count, undoUntil };
}

export type UndoResult = { ok: true } | { ok: false; status: number; error: string };

export async function undoMerge(db: Db, o: { mergeId: string; clubIds: string[]; actor?: ChangeActor | null; now?: Date }): Promise<UndoResult> {
  const now = o.now ?? new Date();
  const rec = (await db.collection(UNDO_COLLECTION).findOne({ mergeId: o.mergeId })) as Doc | null;
  if (!rec) return { ok: false, status: 404, error: "Merge not found" };
  if (rec.undoneAt) return { ok: false, status: 409, error: "Already undone" };
  if (new Date(String(rec.undoUntil)) < now) return { ok: false, status: 410, error: `The ${UNDO_DAYS}-day undo window has passed` };
  const before = rec.survivorBefore as Doc;
  const loser = rec.loser as Doc;
  if (!o.clubIds.includes(clubOf(before)) || !o.clubIds.includes(clubOf(loser))) return { ok: false, status: 403, error: "Not in your association" };
  const current = (await db.collection("members").findOne({ memberId: String(rec.survivorId) })) as Doc | null;
  if (!current) return { ok: false, status: 409, error: "The kept record no longer exists" };
  if (String(current.updatedAt ?? "") !== String(rec.mergedStamp)) return { ok: false, status: 409, error: "The kept record has been edited since the merge, so it can't be undone safely" };
  if (await db.collection("members").findOne({ memberId: String(rec.loserId) })) return { ok: false, status: 409, error: "A record with that id exists again" };

  await db.collection("members").replaceOne({ _id: before._id as ObjectId }, before);
  await db.collection("members").insertOne(loser);
  for (const r of (rec.rewritten as Rewritten[]) ?? []) {
    if (await db.collection(r.collection).findOne({ _id: r._id as ObjectId })) await db.collection(r.collection).replaceOne({ _id: r._id as ObjectId }, r.before);
  }
  await db.collection("members_merged_backup").deleteOne({ memberId: String(rec.loserId), mergedInto: String(rec.survivorId) });
  await db.collection(UNDO_COLLECTION).updateOne({ mergeId: o.mergeId }, { $set: { undoneAt: now.toISOString(), undoneBy: o.actor?.userId || o.actor?.email || "unknown" } });
  const reason = `Merge of ${String(rec.loserId)} into ${String(rec.survivorId)} undone`;
  await recordMemberChange(db, { memberId: String(rec.survivorId), clubId: clubOf(before), action: "update", before: current, after: before, actor: o.actor, reason });
  await recordMemberChange(db, { memberId: String(rec.loserId), clubId: clubOf(loser), action: "create", actor: o.actor, reason });
  return { ok: true };
}

/** Recent merges in the association, newest first, with whether each can still be undone. */
export async function recentMerges(db: Db, clubIds: string[], now = new Date()) {
  const rows = (await db.collection(UNDO_COLLECTION).find({}).sort({ mergedAt: -1 }).limit(100).toArray()) as Doc[];
  return rows
    .filter((r) => clubIds.includes(clubOf(r.survivorBefore as Doc)))
    .slice(0, 20)
    .map((r) => ({ mergeId: String(r.mergeId), survivorId: String(r.survivorId), loserId: String(r.loserId), loserName: nameOf(r.loser as Doc), mergedAt: String(r.mergedAt), undoUntil: String(r.undoUntil), undone: !!r.undoneAt, canUndo: !r.undoneAt && new Date(String(r.undoUntil)) >= now }));
}
