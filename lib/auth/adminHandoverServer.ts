// lib/auth/adminHandoverServer.ts — the database side of an administrator handover (rules: adminHandover.ts).
import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { sendEmail } from "@/lib/email/client";
import { notifyMember } from "@/lib/exemptions/notify";
import { logAuthEvent, type AuthEventActor } from "@/lib/auth/authEvents";
import { bumpSessionVersion } from "@/lib/auth/sessionVersion";
import type { OrgTree, Person } from "@/lib/auth/accountRules";
import {
  adminRoleFor, applyHandoverAction, canStartHandover, checklistComplete, checklistDueOn, checklistOverdue, message, newChecklist, stepDownRoleFor, successorProblem,
  type AdminUser, type Handover, type HandoverAction, type OrgKind,
} from "@/lib/auth/adminHandover";

export const HANDOVERS = "admin_handovers";
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Actor = Person & { userId: string; name?: string; username?: string; email?: string; memberId?: string | null };
export type Result<T = Record<string, unknown>> = ({ ok: true } & T) | { ok: false; status: number; error: string };

const nameOfUser = (u: Doc) => `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.username ?? u.userId);
const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest as Handover; };
const adminUser = (u: Doc): AdminUser & { email?: string } => ({ userId: String(u.userId), role: String(u.role ?? ""), status: u.status, associationId: u.associationId ?? null, clubId: u.clubId ?? null, memberId: u.memberId ?? null, email: u.email });
const asEvent = (a: Actor): AuthEventActor => ({ userId: a.userId, username: a.username, name: a.name, email: a.email, role: a.role, clubId: a.clubId ?? null, associationId: a.associationId ?? null });

async function orgName(db: Db, kind: OrgKind, orgId: string): Promise<string | null> {
  if (kind === "association") { const a = await db.collection("associations").findOne({ $or: [{ associationId: orgId }, { id: orgId }] }, { projection: { name: 1 } }); return a ? String(a.name ?? orgId) : null; }
  const c = await db.collection("clubs").findOne({ $or: [{ id: orgId }, { clubId: orgId }] }, { projection: { name: 1 } });
  return c ? String(c.name ?? orgId) : null;
}

async function tell(db: Db, u: Doc | null, h: Handover, subject: string, text: string, key: string): Promise<void> {
  if (!u) return;
  if (u.memberId) await notifyMember(db, String(u.memberId), { key: `${h.handoverId}:${key}`, title: subject, message: text, link: "/admin/admin-handover", type: "admin-handover" });
  if (u.email && !String(u.email).endsWith("@example.invalid")) {
    await sendEmail({ to: String(u.email), subject, html: `<p>${text.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</p><p><a href="${process.env.NEXT_PUBLIC_APP_URL ?? ""}/admin/admin-handover">Open the handover</a></p>` }).catch(() => undefined);
  }
}

export async function startHandover(db: Db, tree: OrgTree, actor: Actor, i: { orgKind: OrgKind; orgId: string; toUserId: string; fromUserId?: string; reason?: string }): Promise<Result<{ handover: Handover }>> {
  const name = await orgName(db, i.orgKind, i.orgId);
  if (!name) return { ok: false, status: 404, error: "Organisation not found." };
  const fromId = i.fromUserId || actor.userId;
  const [from, to] = await Promise.all([db.collection("users").findOne({ userId: fromId }), db.collection("users").findOne({ userId: i.toUserId })]);
  if (!from) return { ok: false, status: 404, error: "The outgoing administrator wasn't found." };
  const can = canStartHandover(tree, actor, i.orgKind, i.orgId, adminUser(from), i.reason);
  if (!can.ok) return { ok: false, status: 403, error: can.error ?? "Not allowed" };
  const problem = successorProblem(to ? adminUser(to) : null, i.orgKind, i.orgId, fromId);
  if (problem) return { ok: false, status: 400, error: problem };
  if (await db.collection(HANDOVERS).findOne({ orgKind: i.orgKind, orgId: i.orgId, status: "awaiting_acceptance" })) return { ok: false, status: 409, error: "A handover is already waiting for this organisation." };
  const h: Handover = {
    handoverId: `ho-${randomUUID()}`, orgKind: i.orgKind, orgId: i.orgId, orgName: name, status: "awaiting_acceptance",
    fromUserId: fromId, fromName: nameOfUser(from), toUserId: i.toUserId, toName: nameOfUser(to!),
    startedBy: actor.userId, startedByName: actor.name ?? actor.username ?? actor.userId, forced: !!can.forced, ...(can.forced ? { reason: (i.reason ?? "").trim() } : {}),
    createdAt: new Date().toISOString(), checklist: newChecklist(),
  };
  await db.collection(HANDOVERS).insertOne({ ...h });
  await logAuthEvent(db, "role_change", { actor: asEvent(actor), target: { kind: "user", userId: h.toUserId, name: h.toName }, detail: { handover: "started", handoverId: h.handoverId, org: `${h.orgKind}:${h.orgId}`, forced: h.forced, reason: h.reason } });
  await tell(db, to, h, "Please take over as administrator", message(h, "asked") + (h.forced ? ` This was started by ${h.startedByName} because ${h.fromName} could not do it.` : ""), "asked");
  if (h.forced) await tell(db, from, h, "Administrator handover started", `${h.startedByName} has asked ${h.toName} to take over as administrator of ${h.orgName}.`, "forced");
  return { ok: true, handover: h };
}

async function switchAccess(db: Db, h: Handover, actor: Actor): Promise<void> {
  const now = new Date();
  const role = adminRoleFor(h.orgKind), down = stepDownRoleFor(h.orgKind);
  const scope = { scopeType: h.orgKind, scopeId: h.orgId };
  // Promote first so the organisation never has no administrator, then step the outgoing one down.
  await db.collection("users").updateOne({ userId: h.toUserId }, { $set: { role, updatedAt: now, updatedBy: actor.userId }, $push: { roles: { role, ...scope, grantedAt: now.toISOString(), grantedBy: actor.userId, active: true } } as never });
  await bumpSessionVersion(db, "user", { userId: h.toUserId });
  const out = await db.collection("users").findOne({ userId: h.fromUserId });
  if (out && out.role === role) {
    const kept = (Array.isArray(out.roles) ? out.roles : []).filter((r: { role: string }) => r.role !== role);
    await db.collection("users").updateOne({ userId: h.fromUserId }, { $set: { role: down, roles: [...kept, { role: down, ...scope, grantedAt: now.toISOString(), grantedBy: actor.userId, active: true }], updatedAt: now, updatedBy: actor.userId } });
    await bumpSessionVersion(db, "user", { userId: h.fromUserId });
  }
  await logAuthEvent(db, "role_change", { actor: asEvent(actor), target: { kind: "user", userId: h.toUserId, name: h.toName, role }, detail: { handover: "completed", handoverId: h.handoverId, org: `${h.orgKind}:${h.orgId}`, from: h.fromUserId, stepDownTo: down, forced: h.forced } });
}

export async function respondToHandover(db: Db, actor: Actor, handoverId: string, action: HandoverAction): Promise<Result<{ handover: Handover }>> {
  const doc = await db.collection(HANDOVERS).findOne({ handoverId });
  if (!doc) return { ok: false, status: 404, error: "Handover not found." };
  const h = strip(doc);
  const t = applyHandoverAction(h, action, actor, actor.role === "super-admin");
  if (!t.ok || !t.status) return { ok: false, status: 403, error: t.error ?? "Not allowed" };
  const now = new Date();
  const set: Record<string, unknown> = { status: t.status, decidedAt: now.toISOString(), decidedBy: actor.userId };
  if (t.switchesAccess) set.checklistDue = checklistDueOn(now);
  // Only one decision wins if two arrive together.
  const res = await db.collection(HANDOVERS).updateOne({ handoverId, status: "awaiting_acceptance" }, { $set: set });
  if (!res.modifiedCount) return { ok: false, status: 409, error: "This handover has already been settled." };
  const next: Handover = { ...h, ...(set as Partial<Handover>) };
  if (t.switchesAccess) await switchAccess(db, next, actor);
  const [from, to] = await Promise.all([db.collection("users").findOne({ userId: h.fromUserId }), db.collection("users").findOne({ userId: h.toUserId })]);
  const ev = action === "accept" ? "accepted" : action === "decline" ? "declined" : "cancelled";
  const text = message(h, ev) + (action === "accept" ? " Please finish the handover checklist." : "");
  await tell(db, from, next, "Administrator handover " + ev, text, ev);
  await tell(db, to, next, "Administrator handover " + ev, text, ev + "-to");
  return { ok: true, handover: next };
}

export async function tickChecklist(db: Db, actor: Actor, handoverId: string, key: string, done: boolean): Promise<Result<{ handover: Handover }>> {
  const doc = await db.collection(HANDOVERS).findOne({ handoverId });
  if (!doc) return { ok: false, status: 404, error: "Handover not found." };
  const h = strip(doc);
  if (h.status !== "completed") return { ok: false, status: 409, error: "The checklist starts once the handover is accepted." };
  if (![h.fromUserId, h.toUserId].includes(actor.userId) && actor.role !== "super-admin") return { ok: false, status: 403, error: "Only the outgoing or incoming administrator can tick these off." };
  if (!h.checklist.some((c) => c.key === key)) return { ok: false, status: 400, error: "Unknown checklist item." };
  const now = new Date().toISOString();
  const checklist = h.checklist.map((c) => (c.key !== key ? c : done ? { ...c, done: true, doneAt: now, doneBy: actor.userId } : { key: c.key, label: c.label, done: false }));
  const finished = checklistComplete(checklist);
  await db.collection(HANDOVERS).updateOne({ handoverId }, { $set: { checklist, ...(finished ? { checklistDoneAt: now } : {}) }, ...(finished ? {} : { $unset: { checklistDoneAt: "" } }) } as never);
  return { ok: true, handover: { ...h, checklist, ...(finished ? { checklistDoneAt: now } : {}) } };
}

/** Handovers a person can see: ones they are part of, plus (for administrators) those in their scope. */
export async function listHandovers(db: Db, actor: Actor, inScope: (h: Handover) => boolean): Promise<Handover[]> {
  const all = (await db.collection(HANDOVERS).find({}).sort({ createdAt: -1 }).limit(300).toArray()).map(strip);
  return all.filter((h) => h.fromUserId === actor.userId || h.toUserId === actor.userId || actor.role === "super-admin" || inScope(h));
}

/** Reminds both people about handover checklists past their due date (at most once a week each). Used by the daily job. */
export async function remindOverdueHandovers(db: Db, now = new Date(), dryRun = false): Promise<{ overdue: number; reminded: number }> {
  const today = new Date(now.getTime() + 10 * 3_600_000).toISOString().slice(0, 10); // Brisbane day
  const open = (await db.collection(HANDOVERS).find({ status: "completed", checklistDoneAt: { $exists: false } }).limit(500).toArray()).map(strip);
  const due = open.filter((h) => checklistOverdue(h, today) && (!h.overdueNoticeAt || now.getTime() - new Date(h.overdueNoticeAt).getTime() >= 7 * 86_400_000));
  if (!dryRun) {
    for (const h of due) {
      const [from, to] = await Promise.all([db.collection("users").findOne({ userId: h.fromUserId }), db.collection("users").findOne({ userId: h.toUserId })]);
      const stamp = today;
      await tell(db, from, h, "Handover checklist overdue", message(h, "overdue"), `overdue-${stamp}`);
      await tell(db, to, h, "Handover checklist overdue", message(h, "overdue"), `overdue-to-${stamp}`);
      await db.collection(HANDOVERS).updateOne({ handoverId: h.handoverId }, { $set: { overdueNoticeAt: now.toISOString() } });
    }
  }
  return { overdue: due.length, reminded: dryRun ? 0 : due.length };
}
