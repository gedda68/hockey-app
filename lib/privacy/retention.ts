// lib/privacy/retention.ts
// Members whose membership ended long enough ago that the record is no longer needed (APP 11.2, GDPR Art 5(1)(e)).
// This only proposes them. A person reviews the list, and each one goes through the same erasure request, plan and
// second-administrator approval as a request from the member.

import type { Db } from "mongodb";
import { RETENTION_YEARS } from "@/lib/privacy/rules";
import { erasureBlockers } from "@/lib/privacy/service";
import { REQUESTS } from "@/lib/privacy/store";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface Candidate { memberId: string; name: string; clubId?: string; lastPeriodEnd: string; blockers: string[]; openRequest: boolean }

export async function retentionCandidates(db: Db, o: { years?: number; now?: Date; limit?: number; clubIds?: string[] | null } = {}): Promise<Candidate[]> {
  const now = o.now ?? new Date();
  const years = o.years ?? RETENTION_YEARS;
  const cutoff = new Date(now.getTime() - years * 365 * 86_400_000).toISOString().slice(0, 10);
  const filter: Doc = { "membership.currentPeriodEnd": { $lt: cutoff }, erasedAt: { $exists: false } };
  if (o.clubIds) filter.clubId = { $in: o.clubIds };
  const rows = (await db.collection("members").find(filter).limit(o.limit ?? 200).toArray()) as Doc[];
  const open = new Set(((await db.collection(REQUESTS).find({ type: "erasure" }).limit(5000).toArray()) as Doc[]).filter((r) => ["received", "in_progress", "awaiting_approval"].includes(String(r.status))).map((r) => String(r.subjectMemberId)));
  const out: Candidate[] = [];
  for (const m of rows) {
    const id = String(m.memberId);
    out.push({
      memberId: id, name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() || id, clubId: m.clubId,
      lastPeriodEnd: String(m.membership?.currentPeriodEnd ?? ""), blockers: await erasureBlockers(db, id, now.toISOString().slice(0, 10)), openRequest: open.has(id),
    });
  }
  return out.sort((a, b) => a.lastPeriodEnd.localeCompare(b.lastPeriodEnd));
}
