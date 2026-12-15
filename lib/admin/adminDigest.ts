// lib/admin/adminDigest.ts
// The weekly admin digest: one email to an association's administrators listing what needs their attention this week.
// The pure part (items + email) is separate from the database part so it is easy to test.

import type { Db } from "mongodb";
import { reportDueFrom } from "@/lib/officiating/matchReport";

export type DigestCounts = {
  resultsToApprove: number;
  resultsMissing: number;
  matchesWithoutUmpires: number;
  declinedUmpireSlots: number;
  umpireReportsOverdue: number;
};

export type DigestItem = { key: keyof DigestCounts; label: string; count: number; href: string };

const ROWS: { key: keyof DigestCounts; one: string; many: string; path: (a: string) => string }[] = [
  { key: "resultsToApprove", one: "result waiting for approval", many: "results waiting for approval", path: (a) => `/admin/associations/${a}/match-events` },
  { key: "resultsMissing", one: "recent match with no result entered", many: "recent matches with no result entered", path: (a) => `/admin/associations/${a}/match-events` },
  { key: "matchesWithoutUmpires", one: "match in the next 7 days with no umpires", many: "matches in the next 7 days with no umpires", path: (a) => `/admin/associations/${a}/officiating-report` },
  { key: "declinedUmpireSlots", one: "declined umpire slot to fill in the next 7 days", many: "declined umpire slots to fill in the next 7 days", path: (a) => `/admin/associations/${a}/officiating-report` },
  { key: "umpireReportsOverdue", one: "umpire match report overdue", many: "umpire match reports overdue", path: (a) => `/admin/associations/${a}/match-reports` },
];

/** The things that need attention, most pressing first. Anything at zero is left out. */
export function digestItems(counts: DigestCounts, associationId: string): DigestItem[] {
  return ROWS.filter((r) => counts[r.key] > 0).map((r) => ({ key: r.key, label: counts[r.key] === 1 ? r.one : r.many, count: counts[r.key], href: r.path(associationId) }));
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function buildAdminDigestEmail(o: { associationName: string; weekLabel: string; items: DigestItem[]; appUrl: string }): { subject: string; html: string; text: string } {
  const subject = `Admin digest: ${o.associationName} (${o.weekLabel})`;
  const rows = o.items.map((i) => `<tr><td style="padding:10px 0;border-bottom:1px solid #e2e8f0;"><span style="font-size:22px;font-weight:900;color:#06054e;">${i.count}</span> <a href="${esc(o.appUrl + i.href)}" style="color:#0f172a;font-weight:700;text-decoration:none;">${esc(i.label)}</a></td></tr>`).join("");
  const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px 12px;background:#f1f5f9;font-family:Arial,sans-serif;"><table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center"><table width="560" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;"><tr><td style="background:#06054e;padding:22px 26px;color:#fff;"><div style="font-weight:900;font-size:18px;">Admin digest</div><div style="color:#c7d2fe;font-size:13px;margin-top:4px;">${esc(o.weekLabel)} · ${esc(o.associationName)}</div></td></tr><tr><td style="padding:18px 26px 8px;">${o.items.length ? `<p style="margin:0 0 6px;color:#334155;font-size:14px;">What needs your attention:</p><table width="100%" cellpadding="0" cellspacing="0">${rows}</table>` : `<p style="margin:0;color:#334155;font-size:14px;">Nothing needs your attention this week.</p>`}</td></tr><tr><td style="padding:14px 26px 24px;color:#64748b;font-size:12px;">You get this because you can manage officials or competitions for ${esc(o.associationName)}. An administrator can switch it off in the communications settings.</td></tr></table></td></tr></table></body></html>`;
  const text = [`Admin digest: ${o.associationName} (${o.weekLabel})`, "", ...(o.items.length ? o.items.map((i) => `- ${i.count} ${i.label}: ${o.appUrl}${i.href}`) : ["Nothing needs your attention this week."])].join("\n");
  return { subject, html, text };
}

const DAY = 86_400_000;

/** Counts for one association, from its fixtures and match reports. */
export async function loadDigestCounts(db: Db, associationId: string, now: Date): Promise<DigestCounts> {
  const fixtures = db.collection("league_fixtures");
  const iso = (ms: number) => new Date(ms).toISOString();
  const t = now.getTime();
  const live = { status: { $nin: ["cancelled", "postponed"] } };

  const [resultsToApprove, resultsMissing, upcoming, past] = await Promise.all([
    fixtures.countDocuments({ owningAssociationId: associationId, resultStatus: "submitted" }),
    fixtures.countDocuments({ owningAssociationId: associationId, published: true, ...live, scheduledStart: { $gte: iso(t - 14 * DAY), $lte: iso(t - 3 * 3_600_000) }, "result.homeScore": { $not: { $type: "number" } }, resultStatus: { $in: [null, "draft"] } }),
    fixtures.find({ owningAssociationId: associationId, published: true, ...live, scheduledStart: { $gte: iso(t), $lte: iso(t + 7 * DAY) } }).project({ umpires: 1 }).limit(500).toArray(),
    fixtures.find({ owningAssociationId: associationId, ...live, scheduledStart: { $gte: iso(t - 14 * DAY), $lte: iso(t) }, "umpires.0": { $exists: true } }).project({ fixtureId: 1, scheduledStart: 1, umpires: 1 }).limit(500).toArray(),
  ]);

  type Slot = { umpireId?: string; isStandby?: boolean; allocationStatus?: string };
  const slotsOf = (f: { umpires?: unknown }) => ((f.umpires as Slot[] | undefined) ?? []).filter((s) => s?.umpireId);
  const matchesWithoutUmpires = upcoming.filter((f) => slotsOf(f).filter((s) => s.allocationStatus !== "declined").length === 0).length;
  const declinedUmpireSlots = upcoming.reduce((n, f) => n + slotsOf(f).filter((s) => s.allocationStatus === "declined").length, 0);

  const ended = past.filter((f) => { const due = reportDueFrom(f.scheduledStart as string | null); return due != null && due <= t; });
  const reports = ended.length ? await db.collection("match_reports").find({ owningAssociationId: associationId, status: "submitted", fixtureId: { $in: ended.map((f) => String(f.fixtureId)) } }, { projection: { fixtureId: 1, authorUmpireId: 1 } }).toArray() : [];
  const done = new Set(reports.map((r) => `${r.fixtureId}:${r.authorUmpireId}`));
  const umpireReportsOverdue = ended.reduce((n, f) => n + slotsOf(f).filter((s) => !s.isStandby && s.allocationStatus !== "declined" && !done.has(`${f.fixtureId}:${s.umpireId}`)).length, 0);

  return { resultsToApprove, resultsMissing, matchesWithoutUmpires, declinedUmpireSlots, umpireReportsOverdue };
}
