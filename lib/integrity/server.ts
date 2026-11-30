// lib/integrity/server.ts — database helpers shared by the integrity case routes.
import type { Db } from "mongodb";
import { createHash, randomBytes } from "crypto";
import { newRef, type Case, type Level } from "@/lib/integrity/rules";
import { automaticFlags } from "@/lib/integrity/rules";

export const CASES = "integrity_cases";
export const hashKey = (k: string) => createHash("sha256").update(k).digest("hex");
export const newKey = () => randomBytes(9).toString("hex");
export const strip = <T extends object>(d: T) => { const { _id, ...rest } = d as T & { _id?: unknown }; void _id; return rest as Omit<T, "_id">; };

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The club, its association, and whether anyone who could manage the case at club level is a party to it. */
export async function placeCase(db: Db, clubId: string | undefined, associationId: string | undefined, partyIds: string[]): Promise<{ level: Level; clubId?: string; associationId?: string }> {
  let assoc = associationId;
  if (clubId) {
    const club = (await db.collection("clubs").findOne({ $or: [{ id: clubId }, { slug: clubId }] })) as Doc | null;
    if (club?.parentAssociationId) assoc = String(club.parentAssociationId);
    const admins = (await db.collection("users").find({ clubId, role: "club-admin" }).project({ memberId: 1, userId: 1 }).toArray()) as Doc[];
    const conflicted = admins.length > 0 && admins.every((a) => partyIds.includes(String(a.memberId ?? "")) || partyIds.includes(String(a.userId ?? "")));
    if (!conflicted && admins.length) return { level: "club", clubId, associationId: assoc };
    return { level: "association", clubId, associationId: assoc };
  }
  return { level: "association", associationId: assoc };
}

export function buildCase(o: { channel: Case["channel"]; complainantId?: string | null; lodgedBy?: string; category: Case["category"]; summary: string; description: string; incidentDate?: string; respondentId?: string | null; respondentName?: string; place: { level: Level; clubId?: string; associationId?: string }; accessKeyHash?: string }): Case & { accessKeyHash?: string } {
  const now = new Date().toISOString();
  return {
    caseId: `case-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, ref: newRef(), ...o.place, channel: o.channel,
    complainantId: o.complainantId ?? null, ...(o.lodgedBy ? { lodgedBy: o.lodgedBy } : {}), category: o.category,
    summary: o.summary.trim().slice(0, 200), description: o.description.trim().slice(0, 6000), ...(o.incidentDate ? { incidentDate: o.incidentDate } : {}),
    respondentId: o.respondentId ?? null, ...(o.respondentName ? { respondentName: o.respondentName.trim().slice(0, 120) } : {}),
    status: "lodged", flags: automaticFlags(o.category).map((kind) => ({ kind, raisedAt: now, raisedBy: "system" })),
    timeline: [{ at: now, by: o.channel === "anonymous" ? "anonymous" : o.lodgedBy ?? "unknown", kind: "lodged" }],
    createdAt: now, updatedAt: now, ...(o.accessKeyHash ? { accessKeyHash: o.accessKeyHash } : {}),
  };
}
