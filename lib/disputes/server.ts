// lib/disputes/server.ts — the database side of result disputes (rules: rules.ts). Collection `result_disputes`.
import { randomUUID } from "node:crypto";
import type { Db } from "mongodb";
import { notifyMember } from "@/lib/exemptions/notify";
import { afterResultChange } from "@/lib/competitions/afterResultChange";
import { canDecide, canRaise, nextStatus, reasonProblem, statusLabel, type DisputeAction, type DisputeStatus, type Person } from "@/lib/disputes/rules";

export const DISPUTES = "result_disputes";
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
export type Actor = Person & { userId: string; name?: string; memberId?: string | null };
export type Result<T = Record<string, unknown>> = ({ ok: true } & T) | { ok: false; status: number; error: string };
export interface Dispute {
  disputeId: string; fixtureId: string; seasonCompetitionId: string; associationId: string; clubId: string; clubName?: string;
  matchLabel: string; status: DisputeStatus; reason: string; raisedBy: string; raisedByName?: string; createdAt: string;
  resultAtRaise: { homeScore: number | null; awayScore: number | null };
  thread: { at: string; by: string; byName?: string; kind: "raised" | "question" | "reply" | "decision" | "withdrawn"; text: string }[];
  decidedAt?: string; decidedBy?: string; correctedTo?: { homeScore: number; awayScore: number };
}
const strip = (d: Doc) => { const { _id, ...rest } = d; void _id; return rest as Dispute; };
const score = (f: Doc) => ({ homeScore: typeof f.result?.homeScore === "number" ? f.result.homeScore : null, awayScore: typeof f.result?.awayScore === "number" ? f.result.awayScore : null });

async function teamClubs(db: Db, f: Doc): Promise<string[]> {
  const ids = [f.homeTeamId, f.awayTeamId].filter(Boolean).map(String);
  if (!ids.length) return [];
  const teams = (await db.collection("teams").find({ teamId: { $in: ids } }, { projection: { clubId: 1 } }).toArray()) as Doc[];
  return teams.map((t) => String(t.clubId ?? "")).filter(Boolean);
}
const label = (f: Doc) => `${f.homeTeamName ?? f.homeTeamId ?? "Home"} v ${f.awayTeamName ?? f.awayTeamId ?? "Away"}${f.round ? ` (round ${f.round})` : ""}`;

/** Members to tell: club and association officials who can act on the dispute. */
async function officials(db: Db, q: Doc): Promise<string[]> {
  const us = (await db.collection("users").find({ ...q, status: { $ne: "disabled" } }, { projection: { memberId: 1 } }).limit(100).toArray()) as Doc[];
  return us.map((u) => String(u.memberId ?? "")).filter(Boolean);
}
async function tell(db: Db, ids: string[], d: Dispute, title: string, message: string, key: string): Promise<void> {
  for (const id of new Set(ids)) await notifyMember(db, id, { key: `${d.disputeId}:${key}`, type: "result-dispute", title, message, link: "/admin/result-disputes" });
}

export async function raiseDispute(db: Db, actor: Actor, i: { seasonCompetitionId: string; fixtureId: string; reason: string }, now = new Date()): Promise<Result<{ dispute: Dispute }>> {
  const bad = reasonProblem(i.reason);
  if (bad) return { ok: false, status: 400, error: bad };
  const f = (await db.collection("league_fixtures").findOne({ seasonCompetitionId: i.seasonCompetitionId, fixtureId: i.fixtureId })) as Doc | null;
  if (!f) return { ok: false, status: 404, error: "Match not found." };
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: i.seasonCompetitionId })) as Doc | null;
  const can = canRaise(actor, f, await teamClubs(db, f), now);
  if (!can.ok) return { ok: false, status: 403, error: can.error ?? "Not allowed" };
  const at = now.toISOString();
  const d: Dispute = {
    disputeId: `rd-${randomUUID()}`, fixtureId: i.fixtureId, seasonCompetitionId: i.seasonCompetitionId, associationId: String(sc?.owningAssociationId ?? ""), clubId: String(actor.clubId),
    matchLabel: label(f), status: "open", reason: i.reason.trim(), raisedBy: actor.userId, raisedByName: actor.name, createdAt: at, resultAtRaise: score(f),
    thread: [{ at, by: actor.userId, byName: actor.name, kind: "raised", text: i.reason.trim() }],
  };
  await db.collection(DISPUTES).insertOne({ ...d });
  await db.collection("league_fixtures").updateOne({ seasonCompetitionId: i.seasonCompetitionId, fixtureId: i.fixtureId }, { $set: { disputeOpen: true, disputeId: d.disputeId } });
  const comp = await officials(db, { associationId: d.associationId, role: { $in: ["association-admin", "assoc-competition"] } });
  await tell(db, comp, d, "A match result has been disputed", `${d.matchLabel}: ${actor.name ?? "a club official"} says the recorded result is wrong. Please review it.`, "raised");
  return { ok: true, dispute: d };
}

export async function actOnDispute(db: Db, actor: Actor, disputeId: string, action: DisputeAction, i: { text?: string; correctedTo?: { homeScore: number; awayScore: number }; ancestors?: string[] } = {}, now = new Date()): Promise<Result<{ dispute: Dispute }>> {
  const doc = (await db.collection(DISPUTES).findOne({ disputeId })) as Doc | null;
  if (!doc) return { ok: false, status: 404, error: "Dispute not found." };
  const d = strip(doc);
  const decider = canDecide(actor, d.associationId, i.ancestors ?? []);
  const raiserSide = !!actor.clubId && actor.clubId === d.clubId && ["club-admin", "club-committee", "coach", "team-manager"].includes(actor.role);
  const needsDecider = action === "request_info" || action === "uphold" || action === "dismiss";
  if (needsDecider ? !decider : !(raiserSide || decider)) return { ok: false, status: 403, error: "You can't do that on this dispute." };
  if (action === "withdraw" && !raiserSide && !decider) return { ok: false, status: 403, error: "Only the club that raised it can withdraw it." };
  const n = nextStatus(d.status, action);
  if (!n.ok) return { ok: false, status: 409, error: n.error };
  const text = (i.text ?? "").trim();
  if ((action === "request_info" || action === "reply" || action === "dismiss" || action === "uphold") && text.length < 5) return { ok: false, status: 400, error: "Please add a short note." };
  const at = now.toISOString();
  const kind = action === "request_info" ? "question" : action === "reply" ? "reply" : action === "withdraw" ? "withdrawn" : "decision";
  const $set: Doc = { status: n.status };
  if (n.status === "upheld" || n.status === "dismissed") { $set.decidedAt = at; $set.decidedBy = actor.userId; }
  const fx = { seasonCompetitionId: d.seasonCompetitionId, fixtureId: d.fixtureId };
  if (action === "uphold" && i.correctedTo) {
    const { homeScore, awayScore } = i.correctedTo;
    if (!Number.isInteger(homeScore) || !Number.isInteger(awayScore) || homeScore < 0 || awayScore < 0) return { ok: false, status: 400, error: "Enter the corrected scores as whole numbers." };
    await db.collection("league_fixtures").updateOne(fx, { $set: { "result.homeScore": homeScore, "result.awayScore": awayScore, updatedAt: at, updatedBy: actor.userId } });
    $set.correctedTo = { homeScore, awayScore };
  }
  const entry = { at, by: actor.userId, byName: actor.name, kind, text: text || (kind === "withdrawn" ? "Dispute withdrawn." : "") };
  await db.collection(DISPUTES).updateOne({ disputeId }, { $set, $push: { thread: entry } as never });
  if (n.status !== "open" && n.status !== "info_requested") {
    await db.collection("league_fixtures").updateOne(fx, { $set: { disputeOpen: false }, $unset: { disputeId: "" } });
    if (action === "uphold") { const sc = await db.collection("season_competitions").findOne({ seasonCompetitionId: d.seasonCompetitionId }); if (sc) await afterResultChange(db, sc as Doc); }
  }
  const updated = { ...d, ...$set, thread: [...d.thread, entry] } as Dispute;
  const clubSide = await officials(db, { clubId: d.clubId, role: { $in: ["club-admin", "club-committee"] } });
  const raiser = (await db.collection("users").findOne({ userId: d.raisedBy })) as Doc | null;
  if (action === "request_info" || action === "uphold" || action === "dismiss") await tell(db, [...clubSide, ...(raiser?.memberId ? [String(raiser.memberId)] : [])], updated, `Result dispute: ${statusLabel(n.status)}`, `${d.matchLabel}: ${text}`, `${action}:${at}`);
  else if (action === "reply") await tell(db, await officials(db, { associationId: d.associationId, role: { $in: ["association-admin", "assoc-competition"] } }), updated, "A club has replied to your question", `${d.matchLabel}: ${text}`, `reply:${at}`);
  return { ok: true, dispute: updated };
}

export async function listDisputes(db: Db, actor: Actor, ancestorOf: (assocId: string) => boolean = () => false): Promise<Dispute[]> {
  const rows = (await db.collection(DISPUTES).find(actor.role === "super-admin" ? {} : actor.clubId ? { clubId: actor.clubId } : { associationId: actor.associationId }).sort({ createdAt: -1 }).limit(200).toArray()) as Doc[];
  return rows.map(strip).filter((d) => actor.role === "super-admin" || (actor.clubId ? d.clubId === actor.clubId : canDecide(actor, d.associationId, ancestorOf(d.associationId) ? [String(actor.associationId)] : [])));
}
