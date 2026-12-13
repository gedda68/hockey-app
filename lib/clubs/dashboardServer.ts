// lib/clubs/dashboardServer.ts — gathers the facts for a club's dashboard.
import type { Db } from "mongodb";
import { loadOutlook } from "@/lib/teams/outlookServer";
import { daysUntil } from "@/lib/teams/squadStatus";
import { activeRosterMemberIds } from "@/lib/officiating/umpireCoiAndAvailability";
import { PLANS } from "@/lib/fees/service";
import { notFinancial } from "@/lib/teams/financialCheck";
import { loadOrgMoney } from "@/lib/finance/orgMoneyServer";
import { buildClubHealth } from "@/lib/health/clubReport";
import type { ClubFacts } from "@/lib/clubs/dashboard";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function loadClubFacts(db: Db, club: { clubId: string; slug: string; refs?: string[] }, now: Date = new Date()): Promise<ClubFacts> {
  const today = now.toISOString().slice(0, 10);
  const [outlook, teams, planRequests, activeSquads] = await Promise.all([
    loadOutlook(db, club.clubId, { days: 7, now }),
    db.collection("teams").find({ clubId: club.clubId, status: { $ne: "archived" } }, { projection: { roster: 1 } }).toArray() as Promise<Doc[]>,
    db.collection(PLANS).countDocuments({ clubId: club.clubId, status: "requested" }),
    db.collection("squad_pools").countDocuments({ scopeType: "club", scopeId: club.clubId, status: "active" }),
  ]);
  const ids = new Set<string>();
  for (const t of teams) for (const id of activeRosterMemberIds(t)) ids.add(id);
  const bad = ids.size ? await notFinancial(db, [...ids], now) : [];
  // The health check reads every member record, so a failure there must not take the dashboard down.
  const health = await buildClubHealth(db, club.clubId).then((h) => ({ score: h.score, issues: h.checks.filter((c) => c.count > 0).map((c) => ({ id: c.id, title: c.title, severity: c.severity, count: c.count })) })).catch(() => null);
  const money = await loadOrgMoney(db, { type: "club", id: club.clubId, refs: club.refs ?? [club.slug] }, now);
  return {
    clubSlug: club.slug,
    owesAssociation: { totalCents: money.youOwe.totalCents, overdueCents: money.youOwe.overdueCents, count: money.youOwe.count, names: money.youOwe.byOrg.map((o) => o.name) },
    matches: outlook.map((m) => ({ teamName: m.teamName, opponent: m.opponent, when: m.when, daysAway: daysUntil(m.start.slice(0, 10), today), level: m.outlook.level, named: m.outlook.named, waiting: m.outlook.answers?.waiting ?? 0 })),
    rosteredNotFinancial: bad.length,
    health,
    planRequests,
    activeSquads,
    teams: teams.length,
  };
}
