// lib/fantasy/moderation.ts — reporting and hiding offensive nicknames on fantasy league boards.
// A fan reports a nickname they see on a board. The association that runs the league reviews its own reports and can hide
// that fan from its league's boards (the fan keeps their account; other leagues are unaffected) or dismiss the report.
import type { Db } from "mongodb";
import { randomUUID } from "crypto";
import { nicknameKey } from "@/lib/fan/rules";
import { JOINS, LEAGUES } from "@/lib/fantasy/service";

type Doc = Record<string, unknown>;
export const REPORTS = "fantasy_reports";
export const HIDDEN = "fantasy_hidden";
const str = (v: unknown) => String(v ?? "");
export const REPORT_REASONS = ["offensive", "impersonation", "other"] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];
export const MAX_OPEN_PER_FAN = 20;

type R = { ok: true } | { ok: false; error: string; status: number };

/** A fan reports a nickname on a league board. One report per fan per person per league; reporters stay private. */
export async function reportNickname(db: Db, o: { reporterFanId: string; leagueId: string; nickname: unknown; reason: unknown; now?: Date }): Promise<R> {
  const reason = (REPORT_REASONS as readonly string[]).includes(str(o.reason)) ? (str(o.reason) as ReportReason) : null;
  if (!reason) return { ok: false, error: "Choose a reason.", status: 400 };
  if (!(await db.collection(LEAGUES).findOne({ leagueId: o.leagueId, enabled: true }, { projection: { _id: 1 } }))) return { ok: false, error: "That league isn't open.", status: 404 };
  const target = (await db.collection("fan_accounts").findOne({ nicknameKey: nicknameKey(o.nickname), status: "active" }, { projection: { fanId: 1 } })) as Doc | null;
  // same reply whether or not the nickname exists or is in the league, so this can't be used to look people up
  const done: R = { ok: true };
  if (!target || target.fanId === o.reporterFanId) return done;
  const targetFanId = str(target.fanId);
  if (!(await db.collection(JOINS).findOne({ leagueId: o.leagueId, fanId: targetFanId }))) return done;
  if (await db.collection(REPORTS).findOne({ leagueId: o.leagueId, reporterFanId: o.reporterFanId, targetFanId })) return done;
  if ((await db.collection(REPORTS).countDocuments({ reporterFanId: o.reporterFanId, status: "open" })) >= MAX_OPEN_PER_FAN) return { ok: false, error: "You have a lot of reports waiting. Please try again later.", status: 429 };
  await db.collection(REPORTS).insertOne({ reportId: `fr-${randomUUID()}`, leagueId: o.leagueId, reporterFanId: o.reporterFanId, targetFanId, reason, status: "open", createdAt: (o.now ?? new Date()).toISOString() });
  return done;
}

export interface ReportRow { reportId: string; leagueId: string; league: string; nickname: string; reportedBy: number; reasons: string[]; status: string; hidden: boolean; lastAt: string }

/** Reports for an association's own leagues, one row per reported person per league, newest first. Reporters are never named. */
export async function reportsForAssociation(db: Db, associationId: string): Promise<ReportRow[]> {
  const leagues = (await db.collection(LEAGUES).find({ associationId }, { projection: { leagueId: 1, name: 1 } }).limit(200).toArray()) as Doc[];
  if (!leagues.length) return [];
  const ids = leagues.map((l) => str(l.leagueId));
  const rows = (await db.collection(REPORTS).find({ leagueId: { $in: ids } }).limit(2000).toArray()) as Doc[];
  const fans = (await db.collection("fan_accounts").find({ fanId: { $in: [...new Set(rows.map((r) => str(r.targetFanId)))] } }, { projection: { fanId: 1, nickname: 1 } }).limit(2000).toArray()) as Doc[];
  const hidden = (await db.collection(HIDDEN).find({ leagueId: { $in: ids } }).limit(5000).toArray()) as Doc[];
  const grouped = new Map<string, Doc[]>();
  for (const r of rows) { const k = `${r.leagueId}|${r.targetFanId}`; grouped.set(k, [...(grouped.get(k) ?? []), r]); }
  const out: ReportRow[] = [];
  for (const [, g] of grouped) {
    const open = g.filter((r) => r.status === "open");
    const use = open.length ? open : g;
    const nick = str(fans.find((f) => f.fanId === g[0].targetFanId)?.nickname);
    if (!nick) continue;
    out.push({
      reportId: str(use[0].reportId), leagueId: str(g[0].leagueId), league: str(leagues.find((l) => l.leagueId === g[0].leagueId)?.name), nickname: nick,
      reportedBy: g.length, reasons: [...new Set(g.map((r) => str(r.reason)))], status: open.length ? "open" : str(g[g.length - 1].status),
      hidden: hidden.some((h) => h.leagueId === g[0].leagueId && h.fanId === g[0].targetFanId), lastAt: g.map((r) => str(r.createdAt)).sort().pop() ?? "",
    });
  }
  return out.sort((a, b) => (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1) || b.lastAt.localeCompare(a.lastAt));
}

/** The association's decision on a reported person: hide them from this league's boards, put them back, or dismiss the reports. */
export async function decideReport(db: Db, o: { associationId: string; reportId: string; action: "hide" | "unhide" | "dismiss"; by: string; now?: Date }): Promise<R> {
  const rep = (await db.collection(REPORTS).findOne({ reportId: o.reportId })) as Doc | null;
  const league = rep ? ((await db.collection(LEAGUES).findOne({ leagueId: rep.leagueId, associationId: o.associationId }, { projection: { _id: 1 } })) as Doc | null) : null;
  if (!rep || !league) return { ok: false, error: "Report not found.", status: 404 };
  const { leagueId, targetFanId } = rep as { leagueId: string; targetFanId: string };
  const now = (o.now ?? new Date()).toISOString();
  if (o.action === "hide") {
    if (!(await db.collection(HIDDEN).findOne({ leagueId, fanId: targetFanId }))) await db.collection(HIDDEN).insertOne({ leagueId, fanId: targetFanId, by: o.by, at: now });
  } else if (o.action === "unhide") {
    await db.collection(HIDDEN).deleteMany({ leagueId, fanId: targetFanId });
  }
  await db.collection(REPORTS).updateMany({ leagueId, targetFanId, status: "open" }, { $set: { status: o.action === "hide" ? "hidden" : o.action === "dismiss" ? "dismissed" : "open", decidedBy: o.by, decidedAt: now } });
  return { ok: true };
}

export async function hiddenFans(db: Db, leagueId: string): Promise<Set<string>> {
  return new Set(((await db.collection(HIDDEN).find({ leagueId }).limit(5000).toArray()) as Doc[]).map((h) => str(h.fanId)));
}

/** Deleting a fan account removes their reports, in both directions, and any hiding. */
export async function removeFanFromModeration(db: Db, fanId: string): Promise<void> {
  await db.collection(REPORTS).deleteMany({ $or: [{ reporterFanId: fanId }, { targetFanId: fanId }] });
  await db.collection(HIDDEN).deleteMany({ fanId });
}
