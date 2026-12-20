// lib/associations/dashboardServer.ts — gathers the facts for an association's dashboard (the association and everything below it).
import { countActiveRegistered, seasonKeys } from "@/lib/registrations/activeRegistrations";
import type { Db } from "mongodb";
import { clubRefsUnder, descendantAssociationIds } from "@/lib/surveys/audience";
import { MEETINGS } from "@/lib/meetings/server";
import { loadOrgMoney } from "@/lib/finance/orgMoneyServer";
import type { AssocFacts } from "@/lib/associations/dashboard";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const DAY = 86_400_000;
const dayOf = (iso: string) => new Date(Date.parse(iso) + 10 * 3600_000).toISOString().slice(0, 10);
const between = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);

export async function loadAssocFacts(db: Db, associationId: string, now: Date = new Date()): Promise<AssocFacts> {
  const today = dayOf(now.toISOString());
  const year = String(new Date(now.getTime() + 10 * 3600_000).getUTCFullYear());
  const all = (await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1 } }).limit(5000).toArray()) as Doc[];
  const under = descendantAssociationIds(all as never, associationId);
  const clubRefs = await clubRefsUnder(db, under);
  const inFortnight = dayOf(new Date(now.getTime() + 14 * DAY).toISOString());

  const [windows, closedWindows, tournaments, meetings, events, comps, owed] = await Promise.all([
    db.collection("nomination_windows").find({ scopeId: associationId, status: "open", closeDate: { $gte: today, $lte: inFortnight } }, { projection: { windowId: 1, title: 1, closeDate: 1 } }).sort({ closeDate: 1 }).limit(20).toArray() as Promise<Doc[]>,
    db.collection("nomination_windows").find({ scopeId: associationId, status: "closed" }, { projection: { windowId: 1 } }).limit(100).toArray() as Promise<Doc[]>,
    db.collection("rep_tournaments").find({ $or: [{ hostId: associationId }, { brandingAssociationId: associationId }], startDate: { $gte: today, $lte: dayOf(new Date(now.getTime() + 90 * DAY).toISOString()) } }, { projection: { tournamentId: 1, title: 1, startDate: 1, location: 1 } }).sort({ startDate: 1 }).limit(10).toArray() as Promise<Doc[]>,
    db.collection(MEETINGS).find({ orgType: "association", orgId: associationId, status: { $in: ["draft", "noticed"] }, meetingAt: { $gte: now.toISOString() } }, { projection: { meetingId: 1, title: 1, meetingAt: 1, kind: 1, status: 1 } }).sort({ meetingAt: 1 }).limit(5).toArray() as Promise<Doc[]>,
    db.collection("events").find({ deleted: { $ne: true }, "organization.type": "association", "organization.id": associationId, startDate: { $gte: now, $lte: new Date(now.getTime() + 30 * DAY) } }, { projection: { eventId: 1, id: 1, name: 1, startDate: 1 } }).sort({ startDate: 1 }).limit(6).toArray() as Promise<Doc[]>,
    db.collection("season_competitions").find({ owningAssociationId: { $in: under } }, { projection: { season: 1 } }).limit(5000).toArray() as Promise<Doc[]>,
    db.collection("member_tournament_fees").find({ tournamentId: { $in: await hostedTournamentIds(db, associationId) }, outstandingCents: { $gt: 0 } }, { projection: { clubId: 1, outstandingCents: 1 } }).limit(5000).toArray() as Promise<Doc[]>,
  ]);

  const closedIds = closedWindows.map((w) => String(w.windowId));
  const waiting = closedIds.length ? await db.collection("nominations").countDocuments({ windowId: { $in: closedIds }, status: "pending" }) : 0;
  const pendingByWindow = windows.length ? await db.collection("nominations").aggregate([{ $match: { windowId: { $in: windows.map((w) => String(w.windowId)) }, status: "pending" } }, { $group: { _id: "$windowId", n: { $sum: 1 } } }]).toArray() : [];
  const pend = new Map(pendingByWindow.map((p) => [String(p._id), Number(p.n)]));

  const byClub = new Map<string, number>();
  for (const o of owed) byClub.set(String(o.clubId ?? ""), (byClub.get(String(o.clubId ?? "")) ?? 0) + Number(o.outstandingCents ?? 0));
  const clubDocs = byClub.size ? ((await db.collection("clubs").find({ $or: [{ id: { $in: [...byClub.keys()] } }, { clubId: { $in: [...byClub.keys()] } }] }, { projection: { id: 1, clubId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const clubName = new Map(clubDocs.flatMap((c) => [[String(c.id), String(c.name)], [String(c.clubId), String(c.name)]] as [string, string][]));

  const clubFilter = clubRefs.length ? { clubId: { $in: clubRefs } } : { clubId: "__none__" };
  const [clubs, teams, membersNow, membersAllTime, matchesNow, matchesAll] = await Promise.all([
    db.collection("clubs").countDocuments({ parentAssociationId: { $in: under }, active: { $ne: false } }),
    db.collection("teams").countDocuments({ ...clubFilter, status: { $ne: "archived" } }),
    db.collection("members").countDocuments({ ...clubFilter, "membership.status": { $in: ["active", "Active", "financial", "Financial"] } }),
    db.collection("members").countDocuments(clubFilter),
    db.collection("league_fixtures").countDocuments({ owningAssociationId: { $in: under }, status: "completed", scheduledStart: { $gte: `${year}-01-01` } }),
    db.collection("league_fixtures").countDocuments({ owningAssociationId: { $in: under }, status: "completed" }),
  ]);
  const seasons = new Set(comps.map((c) => String(c.season ?? "")).filter(Boolean));

  const openDisputes = (await db.collection("result_disputes").find({ associationId: { $in: under }, status: "open" }, { projection: { createdAt: 1 } }).limit(500).toArray()) as Doc[];
  const oldest = openDisputes.reduce((m, d) => Math.max(m, Math.floor((now.getTime() - Date.parse(String(d.createdAt))) / DAY)), 0);
  const regCount = (y: string) => countActiveRegistered(db, { ...clubFilter, seasonYear: { $in: seasonKeys(y) } });
  const [registrationsNow, registrationsLastSeason] = await Promise.all([regCount(year), regCount(String(Number(year) - 1))]);
  const invoices = await loadOrgMoney(db, { type: "association", id: associationId }, now);
  return {
    associationId,
    invoices,
    closingWindows: windows.map((w) => ({ windowId: String(w.windowId), title: String(w.title), closeDate: String(w.closeDate), daysLeft: between(today, String(w.closeDate).slice(0, 10)), pending: pend.get(String(w.windowId)) ?? 0 })),
    waitingNominations: waiting,
    disputes: { waiting: openDisputes.length, oldestDays: Math.max(0, oldest) },
    tournaments: tournaments.map((t) => ({ tournamentId: String(t.tournamentId), title: String(t.title), startDate: String(t.startDate), daysAway: between(today, String(t.startDate).slice(0, 10)), location: String(t.location ?? "") })),
    meetings: meetings.map((m) => ({ meetingId: String(m.meetingId), title: String(m.title || (m.kind === "agm" ? "Annual General Meeting" : "Special meeting")), at: String(m.meetingAt), daysAway: between(today, dayOf(String(m.meetingAt))), kind: String(m.kind), status: String(m.status) })),
    events: events.map((e) => ({ id: String(e.eventId ?? e.id), name: String(e.name), at: new Date(e.startDate).toISOString(), daysAway: between(today, dayOf(new Date(e.startDate).toISOString())) })),
    owedByClubs: [...byClub].map(([id, cents]) => ({ clubId: id, clubName: clubName.get(id) ?? id, cents })).sort((a, b) => b.cents - a.cents).slice(0, 10),
    stats: {
      season: year, registrationsNow, registrationsLastSeason, clubs, teams, membersNow, membersAllTime,
      competitionsNow: comps.filter((c) => String(c.season) === year).length, competitionsAllTime: comps.length,
      matchesPlayedNow: matchesNow, matchesPlayedAllTime: matchesAll, seasonsRun: seasons.size,
    },
  };
}

async function hostedTournamentIds(db: Db, associationId: string): Promise<string[]> {
  const ts = (await db.collection("rep_tournaments").find({ $or: [{ hostId: associationId }, { brandingAssociationId: associationId }] }, { projection: { tournamentId: 1 } }).limit(500).toArray()) as Doc[];
  return ts.map((t) => String(t.tournamentId));
}
