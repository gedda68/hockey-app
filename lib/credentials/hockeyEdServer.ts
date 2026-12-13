// lib/credentials/hockeyEdServer.ts — database side of the HockeyEd accreditation import (rules: hockeyEdImport.ts).
import type { Db } from "mongodb";
import { associationChain, type OrgTree } from "@/lib/auth/accountRules";
import { loadLadder } from "@/lib/credentials/access";
import { KIND_LABEL, SAFETY_SCHEMES, type Kind, type Ladder } from "@/lib/credentials/rules";
import { parseDate, planImport, SAVES, summarise, unmappedCourses, type CourseMap, type Existing, type MemberLite, type PlannedRow, type Row } from "@/lib/credentials/hockeyEdImport";

export const COURSE_MAP = "credential_course_map";
export const MAX_ROWS = 5000;
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function loadLadders(db: Db, associationId: string): Promise<Partial<Record<Kind, Ladder>>> {
  const [coach, umpire, technical] = await Promise.all((["coach", "umpire", "technical"] as Kind[]).map((k) => loadLadder(db, associationId, k)));
  return { coach, umpire, technical };
}

export async function loadCourseMap(db: Db, associationId: string): Promise<CourseMap[]> {
  const rows = (await db.collection(COURSE_MAP).find({ associationId }).limit(2000).toArray()) as Doc[];
  return rows.map((r) => ({ courseKey: r.courseKey, courseName: r.courseName, kind: r.kind, levelKey: r.levelKey, scheme: r.scheme, ignore: !!r.ignore }));
}

/** Members in this association's area (its clubs, and those of the associations below it). */
export async function membersInArea(db: Db, tree: OrgTree, associationId: string): Promise<MemberLite[]> {
  const clubIds = Object.entries(tree.clubAssociation).filter(([, a]) => a && associationChain(tree, a).includes(associationId)).map(([c]) => c);
  if (!clubIds.length) return [];
  const rows = (await db.collection("members").find({ $or: [{ "membership.clubId": { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { memberId: 1, membership: 1, clubId: 1, contact: 1, personalInfo: 1 } }).limit(60000).toArray()) as Doc[];
  return rows.map((m) => ({
    memberId: String(m.memberId), memberNumber: String(m.membership?.memberNumber ?? m.memberNumber ?? ""), email: String(m.contact?.primaryEmail ?? m.contact?.email ?? "").toLowerCase(),
    firstName: String(m.personalInfo?.firstName ?? ""), lastName: String(m.personalInfo?.lastName ?? ""), dob: m.personalInfo?.dateOfBirth ? parseDate(String(m.personalInfo.dateOfBirth)) ?? undefined : undefined,
    clubId: String(m.membership?.clubId ?? m.clubId ?? ""),
  }));
}

export interface Preview { rows: PlannedRow[]; counts: ReturnType<typeof summarise>; unmapped: ReturnType<typeof unmappedCourses>; ladders: Partial<Record<Kind, Ladder>>; schemes: { key: string; label: string }[]; total: number }

export async function previewImport(db: Db, tree: OrgTree, associationId: string, rows: Row[], role: string): Promise<Preview> {
  const [map, ladders, members] = await Promise.all([loadCourseMap(db, associationId), loadLadders(db, associationId), membersInArea(db, tree, associationId)]);
  const ids = members.map((m) => m.memberId);
  const existing = ids.length ? ((await db.collection("member_credentials").find({ memberId: { $in: ids }, status: { $in: ["verified", "pending"] } }).limit(100000).toArray()) as Doc[]).map((c): Existing => ({ memberId: c.memberId, kind: c.kind, levelKey: c.levelKey, scheme: c.scheme, issuedOn: c.issuedOn, expiresOn: c.expiresOn ?? null, status: c.status, credentialId: c.credentialId })) : [];
  const planned = planImport({ rows, map, members, existing, ladders, role });
  return { rows: planned, counts: summarise(planned), unmapped: unmappedCourses(rows, map, ladders), ladders, schemes: SAFETY_SCHEMES.map((s) => ({ key: s.key, label: s.label })), total: rows.length };
}

/** Saves the new and renewed accreditations. They count as verified: the importer is the verifying office and the source is the HockeyEd report. */
export async function saveImport(db: Db, associationId: string, planned: PlannedRow[], by: { userId: string; name?: string }, now = new Date()): Promise<{ created: number; renewed: number; importId: string }> {
  const importId = `imp-${now.getTime()}-${Math.random().toString(36).slice(2, 6)}`;
  const stamp = now.toISOString();
  const memberIds = [...new Set(planned.filter((p) => p.outcome === "new").map((p) => p.memberId!))];
  const names = new Map<string, { name: string; clubId: string }>();
  if (memberIds.length) for (const m of (await db.collection("members").find({ memberId: { $in: memberIds } }, { projection: { memberId: 1, personalInfo: 1, membership: 1, clubId: 1 } }).toArray()) as Doc[]) names.set(String(m.memberId), { name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim(), clubId: String(m.membership?.clubId ?? m.clubId ?? "") });
  let created = 0, renewed = 0;
  for (const p of planned) {
    if (!SAVES.includes(p.outcome)) continue;
    if (p.outcome === "update" && p.credentialId) {
      await db.collection("member_credentials").updateOne({ credentialId: p.credentialId }, { $set: { ...(p.expiresOn ? { expiresOn: p.expiresOn } : {}), updatedAt: stamp }, ...(p.expiresOn ? {} : { $unset: { expiresOn: "" } }), $push: { steps: { action: "renewal-update", via: "hockeyed-import", importId, by: by.userId, byName: by.name, at: stamp } } } as never);
      renewed++;
      continue;
    }
    const who = names.get(p.memberId!);
    const label = p.schemeLabel ?? `${KIND_LABEL[p.kind!]}: ${p.levelLabel}`;
    await db.collection("member_credentials").insertOne({
      credentialId: `cr-${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`, memberId: p.memberId, memberName: who?.name ?? p.person, clubId: who?.clubId ?? "", associationId, kind: p.kind,
      ...(p.levelKey ? { levelKey: p.levelKey, levelLabel: p.levelLabel, levelRank: p.levelRank } : {}), ...(p.scheme ? { scheme: p.scheme, schemeLabel: p.schemeLabel } : {}),
      basis: "accreditation", label, issuedOn: p.issuedOn, ...(p.expiresOn ? { expiresOn: p.expiresOn } : {}), evidence: [],
      source: "hockeyed-import", sourceCourse: p.course, importId, status: "verified",
      steps: [{ action: "lodge", via: "hockeyed-import", importId, by: by.userId, byName: by.name, at: stamp }, { action: "verify", via: "hockeyed-import", importId, by: by.userId, byName: by.name, at: stamp }],
      createdBy: by.userId, createdAt: stamp, updatedAt: stamp,
    });
    created++;
  }
  await db.collection("credential_imports").insertOne({ importId, associationId, by: by.userId, byName: by.name, at: stamp, created, renewed, rows: planned.length, counts: summarise(planned) });
  return { created, renewed, importId };
}
