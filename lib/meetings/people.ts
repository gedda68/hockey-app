// Look up members of a meeting's club (or of an association's clubs) for the nominee, nominator and seconder pickers.
import type { Db } from "mongodb";
import { audienceRefs } from "@/lib/meetings/server";

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Every club id a meeting's organisation covers: the club itself, or all clubs of an association. */
export async function clubRefsFor(db: Db, orgId: string): Promise<string[]> {
  const refs = new Set<string>();
  const clubs = await db.collection("clubs").find({ $or: [{ id: orgId }, { clubId: orgId }, { slug: orgId }, { associationId: orgId }, { parentAssociationId: orgId }] }, { projection: { id: 1, clubId: 1, slug: 1 } }).limit(500).toArray();
  for (const c of clubs) for (const v of [c.id, c.clubId, c.slug]) if (v) refs.add(String(v));
  refs.add(orgId);
  return [...refs];
}

export async function searchClubMembers(db: Db, clubRefs: string[], q: string) {
  const text = q.trim().slice(0, 60);
  if (text.length < 2 || clubRefs.length === 0) return [];
  const parts = text.split(/\s+/).filter(Boolean).map((p) => new RegExp(esc(p), "i"));
  const docs = await db.collection("members").find({
    $or: [{ clubId: { $in: clubRefs } }, { "membership.clubId": { $in: clubRefs } }],
    $and: parts.map((re) => ({ $or: [{ "personalInfo.firstName": re }, { "personalInfo.lastName": re }, { "personalInfo.displayName": re }, { memberId: re }] })),
  }, { projection: { memberId: 1, personalInfo: 1, membership: 1 } }).sort({ "personalInfo.lastName": 1, "personalInfo.firstName": 1 }).limit(10).toArray();
  return docs.map((m) => {
    const status = String(m.membership?.status ?? "").toLowerCase();
    return {
      memberId: String(m.memberId),
      name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() || String(m.memberId),
      status: status || "unknown",
      current: status === "financial" || status === "active",
    };
  });
}

export { audienceRefs };

/** Every id must be a current, active member of the club(s); returns their names or says who isn't. */
export async function activeClubMembers(db: Db, clubRefs: string[], ids: string[]): Promise<{ ok: true; names: Map<string, string> } | { ok: false; error: string }> {
  const unique = [...new Set(ids.filter(Boolean))];
  const docs = await db.collection("members").find({ memberId: { $in: unique }, $or: [{ clubId: { $in: clubRefs } }, { "membership.clubId": { $in: clubRefs } }] }, { projection: { memberId: 1, personalInfo: 1, membership: 1 } }).toArray();
  const names = new Map<string, string>();
  const notActive: string[] = [];
  for (const m of docs) {
    const name = `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() || String(m.memberId);
    const st = String(m.membership?.status ?? "").toLowerCase();
    if (st === "financial" || st === "active") names.set(String(m.memberId), name); else notActive.push(name);
  }
  if (notActive.length) return { ok: false, error: `Not a current, active member: ${notActive.slice(0, 5).join(", ")}${notActive.length > 5 ? "…" : ""}` };
  const missing = unique.filter((id) => !docs.some((m) => m.memberId === id));
  if (missing.length) return { ok: false, error: `Not a member of this club: ${missing.slice(0, 5).join(", ")}` };
  return { ok: true, names };
}
