// lib/privacy/store.ts — creating, reading and notifying about privacy requests.
import type { Db } from "mongodb";
import { loadPrefs, storeCandidates } from "@/lib/notifications/engine";
import { dueAtFor, messageFor, type Channel, type Relation, type Req, type RequestType, type Step } from "@/lib/privacy/rules";

export const REQUESTS = "privacy_requests";
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const newRequestId = () => `pr-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export interface CreateInput {
  type: RequestType; subjectMemberId: string; subjectName?: string; clubId?: string; associationId?: string;
  requesterRelation: Relation; requesterUserId?: string; requesterName?: string; channel: Channel; details?: string;
  receivedAt?: string; selfService?: boolean; identityVerified?: boolean; identityMethod?: Req["identityMethod"];
  actor: { userId: string; name?: string };
}

export function buildRequest(i: CreateInput, now = new Date()): Req {
  const receivedAt = i.receivedAt ?? now.toISOString();
  const step: Step = { action: "received", by: i.actor.userId, ...(i.actor.name ? { byName: i.actor.name } : {}), at: now.toISOString(), note: `via ${i.channel}` };
  return {
    requestId: newRequestId(), type: i.type, status: i.identityVerified ? "in_progress" : "received",
    subjectMemberId: i.subjectMemberId, ...(i.subjectName ? { subjectName: i.subjectName } : {}), ...(i.clubId ? { clubId: i.clubId } : {}), ...(i.associationId ? { associationId: i.associationId } : {}),
    requesterRelation: i.requesterRelation, ...(i.requesterUserId ? { requesterUserId: i.requesterUserId } : {}), ...(i.requesterName ? { requesterName: i.requesterName } : {}),
    channel: i.channel, ...(i.details?.trim() ? { details: i.details.trim().slice(0, 4000) } : {}),
    receivedAt, dueAt: dueAtFor(receivedAt), ...(i.identityVerified ? { identityVerified: true, identityMethod: i.identityMethod } : {}),
    ...(i.selfService ? { selfService: true } : {}), steps: [step], createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
}

/** Tells the person about a change, in the app and on whatever channels they have on. Never throws. */
export async function notifySubject(db: Db, r: Pick<Req, "subjectMemberId" | "requestId" | "type" | "dueAt" | "refusal" | "extensionReason" | "clubId">, kind: Parameters<typeof messageFor>[0]): Promise<void> {
  if (!r.subjectMemberId) return;
  try {
    const m = await db.collection("members").findOne({ memberId: r.subjectMemberId }, { projection: { contact: 1 } });
    const now = new Date();
    const { prefs } = await loadPrefs(db, r.subjectMemberId);
    const { title, message } = messageFor(kind, r);
    await storeCandidates(db, r.subjectMemberId, [{
      dedupeKey: `privacy:${r.requestId}:${kind}`, level: "personal", category: "membership", type: "privacy", title, message, link: "/admin/my-privacy",
      eventAt: now.toISOString(), expiresAt: new Date(now.getTime() + 60 * 86_400_000).toISOString(), clubId: r.clubId,
    }], { email: (m as Doc | null)?.contact?.primaryEmail ?? (m as Doc | null)?.contact?.email ?? null, mobile: (m as Doc | null)?.contact?.mobile ?? (m as Doc | null)?.contact?.phone ?? null }, prefs, now);
  } catch (e) {
    console.error("privacy notify failed", e);
  }
}

/** What a member sees of their own request (no internal notes or plans). */
export function publicView(r: Doc) {
  const { _id, plan, preparedBy, steps, ...rest } = r;
  void _id; void plan; void preparedBy;
  return { ...rest, steps: (steps ?? []).map((s: Step) => ({ action: s.action, at: s.at })) };
}
