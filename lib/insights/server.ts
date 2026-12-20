// lib/insights/server.ts — who may see an organisation's reports, how each report is loaded, and the archive.
import { namablePlayerIds } from "@/lib/analytics/namedPlayers";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { getDatabase } from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { dueDateOf, dayOf } from "@/lib/fees/overdue";
import { isCurrent, type CredentialLike } from "@/lib/credentials/rules";
import { loadRows, loadBudget, type Scope } from "@/lib/finance/server";
import { CATEGORIES } from "@/lib/finance/books";
import { profitAndLoss } from "@/lib/finance/books";
import { loadRegsAndPeople } from "@/lib/reports/service";
import { roleKinds } from "@/lib/reports/groups";
import { descendantAssociationIds } from "@/lib/surveys/audience";
import { countsHistory } from "@/lib/insights/counts";
import { clubLeague, leagueSummary, MIN_SQUAD_DEFAULT, type ClubFacts } from "@/lib/insights/league";
import { moneyReport, teamCostReport } from "@/lib/insights/money";
import { salesReport } from "@/lib/insights/sales";
import { cashForecast, collectionRate, type Owed } from "@/lib/insights/cash";
import { forecastAges } from "@/lib/insights/forecast";
import { officialsReport } from "@/lib/insights/officials";
import { squadReport } from "@/lib/insights/squads";
import { groupCounts, targetsReport, type Baseline } from "@/lib/insights/targets";
import { channelsReport, leavingReport, lapsedPeople } from "@/lib/insights/journey";
import { fineSheets, reminderSheets, channelSheets, leavingSheets } from "@/lib/insights/files";
import { assocMoneyReport, competitionReport, officiatingCover } from "@/lib/insights/assoc";
import { countGames, mostGamesReport, topMemberIds } from "@/lib/insights/mostgames";
import { fairnessReport } from "@/lib/insights/fairness";
import { privacyClockReport } from "@/lib/insights/privacyClock";
import { checkoutReport } from "@/lib/insights/checkouts";
import { reminderReport } from "@/lib/insights/reminders";
import { finesReport } from "@/lib/insights/fines";
import { reachReport } from "@/lib/insights/reach";
import { volunteerReport } from "@/lib/insights/volunteers";
import { KIND_LABELS } from "@/lib/volunteers/logic";
import { playerLoadReport } from "@/lib/insights/playerload";
import { trendsReport } from "@/lib/insights/trends";
import { siteStatsReport } from "@/lib/insights/sitestats";
import { SITE_STATS_COLLECTION } from "@/lib/analytics/siteStats";
import { roleMayOpen, type AudienceOverrides } from "@/lib/insights/audience";
import { PARTNER_STRIP_CLICK_COLLECTION } from "@/lib/analytics/partnerStripClick";
import { matchStatsReport } from "@/lib/insights/matchstats";
import { namesFor } from "@/lib/awards/service";
import { mostGamesSheets, fairnessSheets, privacyClockSheets, checkoutSheets, reachSheets, volunteerSheets, playerLoadSheets, trendsSheets, siteStatsSheets, matchStatsSheets, competitionSheets, assocMoneySheets, officiatingSheets } from "@/lib/insights/files";
import { catchmentReport, engagementReport, familyReport, safetyReport, type AddressPerson, type FamilyPerson } from "@/lib/insights/community";
import { catchmentSheets, engagementSheets, familySheets, safetySheets, forecastSheets, cashSheets, officialsSheets, squadSheets, targetsSheets } from "@/lib/insights/files";
import { countsSheets, leagueSheets, moneySheets, salesSheets, type Sheet } from "@/lib/insights/files";

export const SNAPSHOTS = "report_snapshots";
export const TARGETS = "report_targets";
export const LEAVING = "member_leaving";
export const KINDS = ["sales", "money", "cash", "counts", "targets", "forecast", "channels", "leaving", "families", "catchment", "engagement", "safety", "squads", "officials", "competition", "assocmoney", "officiating", "league", "matchstats", "sitestats", "playerload", "trends", "volunteers", "checkouts", "reach", "privacyclock", "fairness", "mostgames", "reminders", "fines"] as const;
export type Kind = (typeof KINDS)[number];
export const KIND_LABEL: Record<Kind, string> = { sales: "Sales and events", money: "Money by purpose", cash: "90-day cash forecast", counts: "Member and player counts", targets: "Growth targets", forecast: "Age forecast", channels: "Registration channels and dates", leaving: "Who did not come back", families: "Family groups", catchment: "Where members live", engagement: "Engagement", safety: "Safety and injury trends", squads: "Squad health", officials: "Officials and credentials", competition: "Competition health", assocmoney: "Association money", officiating: "Umpire cover", league: "Club league table", matchstats: "Match statistics", sitestats: "Site statistics", playerload: "Games played per player", trends: "Ladder and scoring trends", volunteers: "Volunteer shifts and hours", checkouts: "Online checkouts", reminders: "Overdue reminders", fines: "Fines and reminders", reach: "Notification reach", privacyclock: "Privacy deadlines", fairness: "Selection fairness", mostgames: "Most games in a year" };
/** Money and sales need treasurer-level access; counts and the league need report access. */
export const needsFinance = (k: Kind) => k === "sales" || k === "money" || k === "cash" || k === "assocmoney" || k === "reminders" || k === "fines";
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Params = { params: Promise<{ scopeType: string; scopeId: string }> };

export interface Access { scope: Scope; db: Db; userId: string; finance: boolean; reports: boolean; roles: string[]; overrides: AudienceOverrides }

/** The person's access to a club or association's reports: which kinds they may open. Call areaGuard in the route first. */
export async function insightAccess(request: NextRequest, params: Params["params"]): Promise<{ ok: true; a: Access } | { ok: false; res: NextResponse }> {
  const { scopeType, scopeId } = await params;
  if (scopeType !== "club" && scopeType !== "association") return { ok: false, res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const id = decodeURIComponent(scopeId).trim();
  if (!id) return { ok: false, res: NextResponse.json({ error: "Not found" }, { status: 404 }) };
  const access = await requireResourceAccess(request, scopeType, id);
  if (access.response) return { ok: false, res: access.response };
  const fin = await requireAnyPermission(request, ["club.fees", "association.fees", "reports.financial", "system.manage"]);
  const rep = await requireAnyPermission(request, ["reports.view", "system.manage"]);
  if (fin.response && rep.response) return { ok: false, res: fin.response };
  const senior = await requireAnyPermission(request, ["reports.financial", "system.manage"]); // people at this level are never held back by a report's role list
  const session = await getSession();
  const db = await getDatabase();
  const scoped = ((session as { scopedRoles?: { role: string; scopeType: string; scopeId?: string }[] } | null)?.scopedRoles ?? []).filter((r) => r.scopeType === "global" || r.scopeType === "association" || r.scopeId === id).map((r) => r.role);
  const roles = [...new Set([session?.role, ...scoped, ...(senior.response ? [] : ["association-admin"])].filter(Boolean).map(String))];
  const ov = await db.collection("report_audiences").findOne({ scopeType, scopeId: id }).catch(() => null);
  return { ok: true, a: { scope: { type: scopeType, id }, db, roles, overrides: ((ov as { audiences?: AudienceOverrides } | null)?.audiences ?? {}), userId: String(session?.userId ?? (rep.user ?? fin.user)?.userId ?? ""), finance: !fin.response, reports: !rep.response } };
}

export const ASSOC_ONLY: readonly Kind[] = ["league", "competition", "assocmoney", "officiating", "matchstats", "trends", "fairness", "fines"];
export const canOpen = (a: Access, k: Kind) => (needsFinance(k) ? a.finance : a.reports) && (!ASSOC_ONLY.includes(k) || a.scope.type === "association") && (needsFinance(k) || roleMayOpen(k, a.roles, a.overrides));

export interface ReportParams { from: string; to: string; year: number; season: string; minSquad: number; opening: number | null }
const dstr = (s: string | null, fb: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : fb);
export function paramsFrom(request: NextRequest, now = new Date()): ReportParams {
  const sp = request.nextUrl.searchParams;
  const fyEnd = now.getUTCMonth() >= 6 ? now.getUTCFullYear() + 1 : now.getUTCFullYear();
  const y = Number(sp.get("year")); const year = Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : fyEnd;
  const s = sp.get("season"); const season = s && /^\d{4}$/.test(s) ? s : String(year);
  const m = Number(sp.get("minSquad")); const minSquad = Number.isInteger(m) && m >= 1 && m <= 40 ? m : MIN_SQUAD_DEFAULT;
  const ob = sp.get("opening"); const ov = ob != null && ob.trim() !== "" ? Math.round(Number(ob) * 100) : NaN;
  return { year, season, minSquad, opening: Number.isFinite(ov) && Math.abs(ov) < 1e11 ? ov : null, from: dstr(sp.get("from"), `${year - 1}-07-01`), to: dstr(sp.get("to"), `${year}-06-30`) };
}

export async function countTeams(db: Db, scope: Scope, season: string): Promise<number> {
  const { refs } = await clubRefsOf(db, scope);
  return (await teamsFor(db, refs, season)).reduce((n, r) => n + r.teams, 0);
}

async function teamsFor(db: Db, refs: string[], season: string): Promise<{ teams: number; sizes: number[] }[]> {
  const rosters = refs.length ? await db.collection("teamRosters").find({ clubId: { $in: refs }, season: String(season) }).project({ clubId: 1, teams: 1 }).toArray() : [];
  return rosters.map((r) => { const t = (r.teams as Doc[] | undefined) ?? []; return { teams: t.length, sizes: t.map((x) => ((x.players as unknown[] | undefined) ?? []).length) }; });
}

async function clubRefsOf(db: Db, scope: Scope): Promise<{ refs: string[]; clubs: Doc[] }> {
  if (scope.type === "club") {
    const c = await db.collection("clubs").findOne({ $or: [{ id: scope.id }, { clubId: scope.id }, { slug: scope.id }] });
    return { refs: [...new Set([c?.id, c?.clubId, c?.slug, scope.id].filter(Boolean).map(String))], clubs: c ? [c] : [] };
  }
  const all = await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1 } }).limit(5000).toArray();
  const ids = descendantAssociationIds(all as never, scope.id);
  const clubs = await db.collection("clubs").find({ parentAssociationId: { $in: ids } }).toArray();
  return { refs: [...new Set(clubs.flatMap((c) => [c.id, c.clubId, c.slug]).filter(Boolean).map(String))], clubs };
}

export async function loadSales(db: Db, scope: Scope, p: ReportParams) {
  const q = { scopeType: scope.type, scopeId: scope.id };
  const [orders, tickets, products] = await Promise.all([
    db.collection("shop_orders").find(q).limit(20000).toArray(),
    db.collection("shop_tickets").find(q).limit(50000).toArray(),
    db.collection("shop_products").find(q).toArray(),
  ]);
  const ids = products.map((x) => String(x.productId));
  const stockDocs = ids.length ? await db.collection("shop_stock").find({ productId: { $in: ids } }).toArray() : [];
  const label = new Map<string, string>();
  for (const pr of products) for (const v of (pr.variants as Doc[] | undefined) ?? []) label.set(`${pr.productId}|${v.variantId}`, String(v.label ?? v.variantId));
  const stock = stockDocs.map((s) => ({ ...s, label: label.get(`${s.productId}|${s.variantId}`) }));
  return salesReport({ orders, tickets, stock, products, from: p.from, to: p.to });
}

export async function loadMoney(db: Db, scope: Scope, p: ReportParams) {
  const rows = await loadRows(db, scope, p.year);
  const { regs } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 0);
  const players = new Set(regs.filter((r) => r.season === p.season && roleKinds(r.roles).player).map((r) => r.memberId)).size;
  const { refs } = await clubRefsOf(db, scope);
  const teams = (await teamsFor(db, refs, p.season)).reduce((s, r) => s + r.teams, 0);
  const pl = profitAndLoss(rows, await loadBudget(db, scope, p.year));
  const base = moneyReport(rows, { players, teams });
  const teamCosts = scope.type === "club" ? await loadTeamCosts(db, refs, rows, base, p) : undefined;
  return { ...base, ...(teamCosts ? { teamCosts } : {}), budget: { incomeCents: pl.totals.budgetIncomeCents, expenseCents: pl.totals.budgetExpenseCents } };
}

/** A club's teams with the players who played for them in the financial year, for cost per team. */
async function loadTeamCosts(db: Db, refs: string[], rows: Doc[], money: ReturnType<typeof moneyReport>, p: ReportParams) {
  const teamDocs = refs.length ? await db.collection("teams").find({ clubId: { $in: refs } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).limit(500).toArray() : [];
  if (!teamDocs.length) return undefined;
  const ids = teamDocs.map((t) => String(t.teamId));
  const fixtures = await db.collection("league_fixtures").find({ status: "completed", scheduledStart: { $gte: p.from, $lte: `${p.to}T23:59:59.999Z` }, $or: [{ homeTeamId: { $in: ids } }, { awayTeamId: { $in: ids } }] }, { projection: { fixtureId: 1 } }).limit(20000).toArray();
  const lineups = fixtures.length ? await db.collection("fixture_lineups").find({ fixtureId: { $in: fixtures.map((f) => String(f.fixtureId)) }, teamId: { $in: ids } }, { projection: { teamId: 1, players: 1 } }).limit(40000).toArray() : [];
  const used = new Map<string, Set<string>>();
  for (const l of lineups) for (const pl of (l.players ?? []) as Doc[]) if (pl?.memberId && !pl.didNotPlay) (used.get(String(l.teamId)) ?? used.set(String(l.teamId), new Set()).get(String(l.teamId))!).add(String(pl.memberId));
  const teams = teamDocs.map((t) => ({ teamId: String(t.teamId), name: String(t.displayName || t.name || t.teamId), players: used.get(String(t.teamId))?.size ?? 0 }));
  const feeIncome = money.incomeByPurpose.find((x) => x.id === "Registration and fees")?.cents ?? 0;
  const totalPlayers = new Set([...used.values()].flatMap((s) => [...s])).size;
  return teamCostReport(rows as never, teams, { feeIncomeCents: feeIncome, players: totalPlayers });
}

export async function loadCounts(db: Db, scope: Scope, p: ReportParams, years = 8) {
  const { regs, people } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, years);
  const seasons = [...new Set(regs.map((r) => r.season))].filter((s) => /^\d{4}$/.test(s));
  return countsHistory(regs, people, seasons);
}

export async function loadLeague(db: Db, scope: Scope, p: ReportParams) {
  const prev = String(Number(p.season) - 1);
  const [{ regs }, { clubs }] = await Promise.all([loadRegsAndPeople(db, { scope: "association", scopeId: scope.id }, p.season, 1), clubRefsOf(db, scope)]);
  const canon = new Map<string, Doc>();
  for (const c of clubs) for (const k of [c.id, c.clubId, c.slug]) if (k) canon.set(String(k), c);
  const key = (c: Doc) => String(c.id ?? c.clubId ?? c.slug);

  const per = new Map<string, { cur: Map<string, Set<string>>; prev: Set<string> }>();
  for (const c of clubs) per.set(key(c), { cur: new Map(), prev: new Set() });
  for (const r of regs) {
    const c = r.clubId ? canon.get(r.clubId) : undefined; if (!c) continue;
    const e = per.get(key(c))!;
    if (r.season === p.season) { const s = e.cur.get(r.memberId) ?? new Set<string>(); r.roles.forEach((x) => s.add(x)); e.cur.set(r.memberId, s); }
    else if (r.season === prev) e.prev.add(r.memberId);
  }

  const allMembers = [...new Set([...per.values()].flatMap((e) => [...e.cur.keys()]))];
  const creds: Doc[] = [];
  for (let i = 0; i < allMembers.length; i += 1000) creds.push(...(await db.collection("member_credentials").find({ memberId: { $in: allMembers.slice(i, i + 1000) }, status: "verified", $or: [{ kind: "coach" }, { kind: "safety", scheme: "first-aid" }] }).toArray()));
  const now = new Date();
  const hasCoach = new Set(creds.filter((c) => c.kind === "coach" && isCurrent(c as CredentialLike, now)).map((c) => String(c.memberId)));
  const hasAid = new Set(creds.filter((c) => c.kind === "safety" && isCurrent(c as CredentialLike, now)).map((c) => String(c.memberId)));

  const today = dayOf(now.toISOString());
  const facts: ClubFacts[] = [];
  for (const c of clubs) {
    const e = per.get(key(c))!;
    const refs = [c.id, c.clubId, c.slug].filter(Boolean).map(String);
    const ros = await teamsFor(db, refs, p.season);
    const sizes = ros.flatMap((r) => r.sizes);
    const ids = [...e.cur.keys()];
    const kinds = ids.map((id) => ({ id, k: roleKinds([...e.cur.get(id)!]) }));
    const pays = await db.collection("payments").find({ clubId: { $in: refs }, createdAt: { $gte: `${p.season}-01-01` }, status: { $nin: ["cancelled", "void", "refunded"] } }).project({ amount: 1, status: 1, createdAt: 1, dueDate: 1 }).limit(20000).toArray();
    let billed = 0, collected = 0, overdue = 0;
    for (const x of pays) {
      const cents = Math.round(Number(x.amount ?? 0) * 100); billed += cents;
      if (x.status === "paid") collected += cents;
      else if (x.createdAt && dueDateOf({ createdAt: String(x.createdAt), dueDate: x.dueDate as string | undefined }, 30) < today) overdue += cents;
    }
    facts.push({
      clubId: key(c), name: String(c.name ?? key(c)), members: ids.length, membersPrevious: e.prev.size, players: kinds.filter((x) => x.k.player).length,
      teams: sizes.length, teamsUnderMinimum: sizes.filter((n) => n < p.minSquad).length, smallestSquad: sizes.length ? Math.min(...sizes) : null,
      coaches: kinds.filter((x) => x.k.coach).length, coachesAccredited: kinds.filter((x) => x.k.coach && hasCoach.has(x.id)).length,
      umpires: kinds.filter((x) => x.k.umpire).length, firstAiders: ids.filter((id) => hasAid.has(id)).length,
      billedCents: billed, collectedCents: collected, overdueCents: overdue,
    });
  }
  const rows = clubLeague(facts);
  return { season: p.season, minSquad: p.minSquad, rows, summary: leagueSummary(rows) };
}


export async function loadTargets(db: Db, scope: Scope, p: ReportParams) {
  const { regs, people } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 8);
  const h = countsHistory(regs, people, [...new Set(regs.map((r) => r.season))].filter((x) => /^\d{4}$/.test(x)));
  const doc = await db.collection(TARGETS).findOne({ scopeType: scope.type, scopeId: scope.id });
  return targetsReport({ history: h.seasons.map((s) => ({ season: s.season, counts: groupCounts(s.players) })), baseline: (doc?.baseline as Baseline | undefined) ?? null, season: p.season });
}

export async function loadForecast(db: Db, scope: Scope, p: ReportParams) {
  const { regs, people } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 4);
  return forecastAges(regs, people, p.season, 3);
}

export async function loadCash(db: Db, scope: Scope, p: ReportParams, now = new Date()) {
  const today = dayOf(now.toISOString());
  const since = new Date(now.getTime() - 365 * 86400000).toISOString().slice(0, 10);
  const q = scope.type === "club" ? { clubId: scope.id } : { "lineItems.associationId": scope.id };
  const [pays, plans, thisFy, lastFy] = await Promise.all([
    db.collection("payments").find({ ...q, createdAt: { $gte: since } }).project({ amount: 1, status: 1, createdAt: 1, dueDate: 1, onPlanId: 1 }).limit(20000).toArray(),
    scope.type === "club" ? db.collection("fee_plans").find({ clubId: scope.id, status: "active" }).toArray() : Promise.resolve([]),
    loadRows(db, scope, p.year), loadRows(db, scope, p.year - 1),
  ]);
  const owed: Owed[] = []; let paid = 0, unpaidPast = 0;
  for (const x of pays) {
    const cents = Math.round(Number(x.amount ?? 0) * 100);
    if (x.status === "paid") { paid += cents; continue; }
    if (x.status !== "pending") continue;
    const due = dueDateOf({ createdAt: String(x.createdAt), dueDate: x.dueDate as string | undefined }, 30);
    if (due < today) unpaidPast += cents;
    if (!x.onPlanId) owed.push({ amountCents: cents, dueDate: due });
  }
  for (const pl of plans) for (const i of (pl.instalments as Doc[] | undefined) ?? []) if (i.status !== "paid") owed.push({ amountCents: Number(i.amountCents ?? 0), dueDate: String(i.dueDate), onPlan: true });
  const costs = [...thisFy, ...lastFy].filter((r) => r.direction === "expense" && r.date >= since && r.date <= today).reduce((s, r) => s + (r.grossCents - r.gstCents), 0);
  return cashForecast({ today, owed, yearCostsCents: costs, collectRate: collectionRate(paid, unpaidPast), openingCents: p.opening });
}

export async function loadSquads(db: Db, scope: Scope, p: ReportParams) {
  const { refs, clubs } = await clubRefsOf(db, scope);
  const rosters = refs.length ? await db.collection("teamRosters").find({ clubId: { $in: refs }, season: String(p.season) }).toArray() : [];
  const names = new Map<string, string>();
  for (const c of clubs) for (const k of [c.id, c.clubId, c.slug]) if (k) names.set(String(k), String(c.name ?? ""));
  return squadReport(rosters, names, p.minSquad);
}

export async function loadOfficials(db: Db, scope: Scope, p: ReportParams) {
  const { regs, people } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 0);
  const roles = new Map<string, Set<string>>();
  for (const r of regs) if (r.season === p.season && r.memberId) { const s = roles.get(r.memberId) ?? new Set<string>(); r.roles.forEach((x) => s.add(x)); roles.set(r.memberId, s); }
  const ids = [...roles.keys()];
  const creds: Doc[] = [];
  for (let i = 0; i < ids.length; i += 1000) creds.push(...(await db.collection("member_credentials").find({ memberId: { $in: ids.slice(i, i + 1000) }, kind: { $in: ["coach", "umpire", "safety"] } }).toArray()));
  const names = new Map([...people].map(([id, x]) => [id, x.name ?? id]));
  return officialsReport({ credentials: creds, names, coachIds: ids.filter((id) => roleKinds([...roles.get(id)!]).coach), umpireIds: ids.filter((id) => roleKinds([...roles.get(id)!]).umpire), today: dayOf(new Date().toISOString()) });
}

const chunks = <T,>(xs: T[], n = 1000) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function peopleFor(db: Db, ids: string[]): Promise<Doc[]> {
  const out: Doc[] = [];
  for (const c of chunks(ids)) out.push(...(await db.collection("members").find({ memberId: { $in: c } }, { projection: { memberId: 1, family: 1, personalInfo: 1, address: 1 } }).toArray()));
  return out;
}

export async function loadFamilies(db: Db, scope: Scope, p: ReportParams) {
  const { regs } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 0);
  const player = new Map<string, boolean>();
  for (const r of regs) if (r.season === p.season && r.memberId) player.set(r.memberId, (player.get(r.memberId) ?? false) || roleKinds(r.roles).player);
  const docs = await peopleFor(db, [...player.keys()]);
  const people: FamilyPerson[] = docs.map((m) => ({ memberId: String(m.memberId), familyId: m.family?.familyId ? String(m.family.familyId) : undefined, links: ((m.personalInfo?.relatedMembers as Doc[] | undefined) ?? []).map((x) => String(x.memberId ?? "")).filter(Boolean), dob: m.personalInfo?.dateOfBirth, gender: m.personalInfo?.gender, player: player.get(String(m.memberId)) ?? false }));
  return familyReport(people, Number(p.season));
}

export async function loadCatchment(db: Db, scope: Scope, p: ReportParams) {
  const { regs } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 1);
  const idsOf = (season: string) => [...new Set(regs.filter((r) => r.season === season && r.memberId).map((r) => r.memberId))];
  const nowIds = idsOf(p.season), prevIds = idsOf(String(Number(p.season) - 1));
  const isPlayer = new Set(regs.filter((r) => r.season === p.season && roleKinds(r.roles).player).map((r) => r.memberId));
  const docs = await peopleFor(db, [...new Set([...nowIds, ...prevIds])]);
  const byId = new Map(docs.map((m) => [String(m.memberId), m]));
  const mk = (id: string): AddressPerson => { const m = byId.get(id); return { memberId: id, postcode: m?.address?.postcode, suburb: m?.address?.suburb, state: m?.address?.state, dob: m?.personalInfo?.dateOfBirth, player: isPlayer.has(id) }; };
  return catchmentReport(nowIds.map(mk), prevIds.map(mk), Number(p.season));
}

export async function loadSafety(db: Db, scope: Scope, p: ReportParams) {
  const { refs } = await clubRefsOf(db, scope);
  const since = `${Number(p.from.slice(0, 4)) - 1}${p.from.slice(4)}`;
  const q = { clubId: { $in: refs.length ? refs : ["__none__"] }, occurredAt: { $gte: since } };
  const [incidents, injuries, nPlayers] = await Promise.all([
    db.collection("club_incidents").find(q).project({ occurredAt: 1, category: 1, severity: 1, status: 1 }).limit(20000).toArray(),
    db.collection("member_injuries").find(q).project({ occurredAt: 1, bodyPart: 1, severity: 1, status: 1, teamId: 1 }).limit(20000).toArray(),
    loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 0).then(({ regs }) => new Set(regs.filter((r) => r.season === p.season && roleKinds(r.roles).player).map((r) => r.memberId)).size),
  ]);
  const t = (x: unknown) => String(x ?? "");
  const injTeamIds = [...new Set(injuries.map((x) => t(x.teamId)).filter(Boolean))];
  const teamDocs = injTeamIds.length ? await db.collection("teams").find({ teamId: { $in: injTeamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray() : [];
  const teamLabel = new Map(teamDocs.map((x) => [t(x.teamId), t(x.displayName || x.name || x.teamId)]));
  return safetyReport({ incidents: incidents.map((x) => ({ occurredAt: t(x.occurredAt), category: t(x.category), severity: t(x.severity), status: t(x.status) })), injuries: injuries.map((x) => ({ occurredAt: t(x.occurredAt), bodyPart: t(x.bodyPart) || "Unknown", severity: t(x.severity), status: t(x.status), ...(t(x.teamId) ? { teamId: t(x.teamId) } : {}) })), from: p.from, to: p.to, players: nPlayers, teamName: (id) => teamLabel.get(id) ?? id, today: dayOf(new Date().toISOString()) });
}

export async function loadEngagement(db: Db, scope: Scope, p: ReportParams) {
  const { regs } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 8);
  const { refs } = await clubRefsOf(db, scope);
  const cq = { clubId: { $in: refs.length ? refs : ["__none__"] } };
  const [sessions, reqs] = await Promise.all([
    db.collection("training_sessions").find({ ...cq, startAt: { $gte: p.from, $lte: `${p.to}T23:59:59.999Z` } }).project({ startAt: 1, status: 1, attendance: 1 }).limit(20000).toArray(),
    db.collection("rsvp_requests").find({ ...cq, matchDate: { $gte: p.from, $lte: p.to } }).project({ requestId: 1 }).limit(20000).toArray(),
  ]);
  const invites: Doc[] = [];
  for (const c of chunks(reqs.map((r) => String(r.requestId)))) invites.push(...(await db.collection("rsvp_invites").find({ requestId: { $in: c } }).project({ status: 1, response: 1 }).toArray()));
  return engagementReport({
    regs, season: p.season, kinds: roleKinds,
    sessions: sessions.map((x) => ({ startAt: String(x.startAt ?? ""), status: String(x.status ?? ""), attendance: ((x.attendance as Doc[] | undefined) ?? []).map((a) => ({ status: String(a.status ?? "") })) })),
    invites: invites.map((x) => ({ status: String(x.status ?? ""), response: x.response ? String(x.response) : undefined })),
  });
}

async function assocScope(db: Db, scope: Scope, p: ReportParams) {
  const all = await db.collection("associations").find({}, { projection: { associationId: 1, parentAssociationId: 1 } }).limit(5000).toArray();
  const ids = descendantAssociationIds(all as never, scope.id);
  const scs = await db.collection("season_competitions").find({ owningAssociationId: { $in: ids }, season: { $in: [p.season, Number(p.season)] } }).toArray();
  const comps = scs.length ? await db.collection("competitions").find({ competitionId: { $in: scs.map((x) => String(x.competitionId ?? "")).filter(Boolean) } }).toArray() : [];
  const compName = new Map(comps.map((c) => [String(c.competitionId), String(c.name ?? c.displayName ?? "")]));
  const names = new Map(scs.map((x) => [String(x.seasonCompetitionId), String(x.name ?? x.displayName ?? "") || compName.get(String(x.competitionId)) || String(x.seasonCompetitionId)]));
  const scIds = scs.map((x) => String(x.seasonCompetitionId));
  const fixtures = await db.collection("league_fixtures").find({ owningAssociationId: { $in: ids }, $or: [...(scIds.length ? [{ seasonCompetitionId: { $in: scIds } }] : []), { scheduledStart: { $gte: `${p.season}-01-01`, $lte: `${p.season}-12-31T23:59:59.999Z` } }] }).limit(30000).toArray();
  for (const f of fixtures) { const id = String(f.seasonCompetitionId ?? ""); if (id && !names.has(id)) names.set(id, id); }
  return { ids, fixtures, names };
}

export async function loadCompetition(db: Db, scope: Scope, p: ReportParams) {
  const { fixtures, names } = await assocScope(db, scope, p);
  return competitionReport({ fixtures, names, season: p.season });
}

export async function loadSiteStats(db: Db, scope: Scope, p: ReportParams) {
  const { clubs } = scope.type === "association" ? await clubRefsOf(db, scope) : { clubs: [] as Doc[] };
  const clubIds = new Map<string, string>();
  for (const c of clubs) for (const k of [c.id, c.clubId, c.slug]) if (k) clubIds.set(String(k), String(c.name ?? k));
  const scopes: { scopeType: string; scopeId: string }[] = [{ scopeType: scope.type, scopeId: scope.id }, ...[...clubIds.keys()].map((id) => ({ scopeType: "club", scopeId: id }))];
  const q = { $or: scopes.map((s) => ({ scopeType: s.scopeType, scopeId: s.scopeId })), day: { $gte: p.from, $lte: p.to } };
  const [rows, sponsorRows] = await Promise.all([
    db.collection(SITE_STATS_COLLECTION).find(q).limit(100000).toArray(),
    db.collection(PARTNER_STRIP_CLICK_COLLECTION).find(q).limit(100000).toArray(),
  ]);
  // Players are named only when they are known adults and not protected; earlier counts for anyone else are dropped from the report.
  const ok = await namablePlayerIds(db, rows.filter((r) => r.kind === "player").map((r) => String(r.ref)));
  const named = rows.filter((r) => r.kind !== "player" || ok.has(String(r.ref)));
  return siteStatsReport({ from: p.from, to: p.to, rows: named, sponsorRows, clubName: scope.type === "association" ? (id) => clubIds.get(id) ?? null : undefined });
}

export async function loadFairness(db: Db, scope: Scope, p: ReportParams) {
  const { clubs } = await clubRefsOf(db, scope);
  const clubName = new Map<string, string>();
  for (const c of clubs) for (const k of [c.id, c.clubId, c.slug]) if (k) clubName.set(String(k), String(c.name ?? k));
  const windows = await db.collection("nomination_windows").find({ category: "rep-team", seasonYear: p.season, scopeType: "association", scopeId: scope.id }, { projection: { windowId: 1 } }).limit(500).toArray();
  const nominations = windows.length ? await db.collection("rep_nominations").find({ windowId: { $in: windows.map((w) => String(w.windowId)) } }, { projection: { windowId: 1, clubId: 1, status: 1, isShadow: 1 } }).limit(20000).toArray() : [];
  const drafts = await db.collection("drafts").find({ associationId: scope.id, season: p.season }, { projection: { draftId: 1, picks: 1, lottery: 1 } }).limit(50).toArray();
  const ids = drafts.map((d) => String(d.draftId));
  const [entries, contracts, trades] = ids.length ? await Promise.all([
    db.collection("draft_entries").find({ draftId: { $in: ids } }, { projection: { status: 1 } }).limit(20000).toArray(),
    db.collection("draft_contracts").find({ draftId: { $in: ids } }, { projection: { clubId: 1, status: 1 } }).limit(20000).toArray(),
    db.collection("draft_trades").find({ draftId: { $in: ids } }, { projection: { fromClubId: 1, toClubId: 1 } }).limit(5000).toArray(),
  ]) : [[], [], []];
  return fairnessReport({ season: p.season, windows, nominations, drafts, entries, contracts, trades, clubName: (id) => clubName.get(id) ?? id });
}

export async function loadPrivacyClock(db: Db, scope: Scope, p: ReportParams) {
  const { refs } = await clubRefsOf(db, scope);
  const where = scope.type === "association" ? { $or: [{ associationId: scope.id }, { clubId: { $in: refs.length ? refs : ["__none__"] } }] } : { clubId: { $in: refs.length ? refs : ["__none__"] } };
  const [requests, incidents] = await Promise.all([
    db.collection("privacy_requests").find({ ...where, $or: [{ receivedAt: { $gte: p.from, $lte: `${p.to}T23:59:59` } }, { status: { $in: ["received", "in_progress", "awaiting_approval"] } }, { completedAt: { $gte: p.from, $lte: `${p.to}T23:59:59` } }] }).limit(5000).toArray(),
    db.collection("privacy_incidents").find(where).limit(500).toArray(),
  ]);
  return privacyClockReport({ from: p.from, to: p.to, now: new Date(), requests: requests as never, incidents: incidents as never });
}

export async function loadCheckouts(db: Db, scope: Scope, p: ReportParams) {
  const { refs } = await clubRefsOf(db, scope);
  const attempts = refs.length ? await db.collection("payment_attempts").find({ createdAt: { $gte: new Date(`${p.from}T00:00:00Z`), $lte: new Date(`${p.to}T23:59:59Z`) } }, { projection: { attemptId: 1, method: 1, totalCents: 1, status: 1, createdAt: 1, paymentIds: 1 } }).limit(20000).toArray() : [];
  const ids = [...new Set(attempts.flatMap((a) => (a.paymentIds as string[]) ?? []))];
  const pays: Doc[] = [];
  for (const c of chunks(ids)) pays.push(...(await db.collection("payments").find({ paymentId: { $in: c }, clubId: { $in: refs } }, { projection: { paymentId: 1, status: 1 } }).toArray()));
  const status = new Map(pays.map((x) => [String(x.paymentId), String(x.status)]));
  const mine = attempts.filter((a) => ((a.paymentIds as string[]) ?? []).some((i) => status.has(i)));
  return checkoutReport({ from: p.from, to: p.to, now: new Date(), paymentStatus: status, attempts: mine.map((a) => ({ attemptId: String(a.attemptId), method: String(a.method), totalCents: Number(a.totalCents ?? 0), status: String(a.status), createdAt: a.createdAt, paymentIds: (a.paymentIds as string[]) ?? [] })) });
}

export async function loadReminders(db: Db, scope: Scope, p: ReportParams) {
  const { refs } = await clubRefsOf(db, scope);
  if (!refs.length) return reminderReport({ from: p.from, to: p.to, items: [] });
  const rows = await db.collection("fee_reminders").find({ lastSentAt: { $gte: `${p.from}T00:00:00`, $lte: `${p.to}T23:59:59.999Z` } }, { projection: { key: 1, stages: 1, lastSentAt: 1, history: 1 } }).limit(30000).toArray();
  const payIds = rows.map((r) => String(r.key)).filter((k) => k.startsWith("pay:")).map((k) => k.slice(4));
  const planIds = [...new Set(rows.map((r) => String(r.key)).filter((k) => k.startsWith("inst:")).map((k) => k.split(":")[1]))];
  const pays = new Map<string, Doc>(), plans = new Map<string, Doc>();
  for (const c of chunks(payIds)) for (const x of await db.collection("payments").find({ paymentId: { $in: c }, clubId: { $in: refs } }, { projection: { paymentId: 1, status: 1, paidDate: 1, amount: 1, amountCents: 1 } }).toArray()) pays.set(String(x.paymentId), x);
  for (const c of chunks(planIds)) for (const x of await db.collection("fee_plans").find({ planId: { $in: c }, clubId: { $in: refs } }, { projection: { planId: 1, instalments: 1 } }).toArray()) plans.set(String(x.planId), x);
  const items = [] as { key: string; stages: number[]; lastSentAt: string; history: { stage: number; at: string }[]; amountCents: number; paidAt: string | null }[];
  const iso = (d: unknown) => (d instanceof Date ? d.toISOString() : d ? String(d) : null);
  for (const r of rows) {
    const key = String(r.key), stages = (r.stages as number[]) ?? [], lastSentAt = String(r.lastSentAt ?? ""), history = ((r.history as { stage: number; at: string }[]) ?? []).filter((h) => h && typeof h.at === "string");
    if (key.startsWith("pay:")) {
      const x = pays.get(key.slice(4)); if (!x) continue;
      const cents = Number.isFinite(x.amountCents) ? Math.round(x.amountCents as number) : Math.round(Number(x.amount ?? 0) * 100);
      items.push({ key, stages, lastSentAt, history, amountCents: cents, paidAt: x.status === "paid" ? (iso(x.paidDate) ?? lastSentAt) : null });
    } else {
      const [, planId, n] = key.split(":"); const pl = plans.get(planId); if (!pl) continue;
      const inst = ((pl.instalments as Doc[]) ?? []).find((i) => String(i.n) === n); if (!inst) continue;
      items.push({ key, stages, lastSentAt, history, amountCents: Number(inst.amountCents ?? 0), paidAt: inst.status === "paid" ? (iso(inst.paidAt) ?? lastSentAt) : null });
    }
  }
  return reminderReport({ from: p.from, to: p.to, items });
}

export async function loadFines(db: Db, scope: Scope, p: ReportParams) {
  const invoices = (await db.collection("association_invoices").find({ kind: "fine", $or: [{ issuerAssociationId: scope.id }, { billedAssociationId: scope.id }], issuedAt: { $gte: `${p.from}T00:00:00`, $lte: `${p.to}T23:59:59.999Z` } }, { projection: { invoiceId: 1, issuerAssociationId: 1, billedAssociationId: 1, amountCents: 1, status: 1, issuedAt: 1, paidAt: 1, remindersSent: 1, reminderHistory: 1 } }).limit(20000).toArray()) as unknown as import("@/lib/insights/fines").FineInvoice[];
  return finesReport({ from: p.from, to: p.to, assocId: scope.id, invoices });
}

export async function loadReach(db: Db, scope: Scope, p: ReportParams) {
  const { refs } = await clubRefsOf(db, scope);
  const club = { $in: refs.length ? refs : ["__none__"] };
  const [deliveries, inbox] = await Promise.all([
    db.collection("notification_deliveries").find({ clubId: club, at: { $gte: `${p.from}T00:00:00`, $lte: `${p.to}T23:59:59` } }, { projection: { memberId: 1, channel: 1, status: 1, at: 1, dedupeKey: 1, category: 1, error: 1 } }).limit(50000).toArray(),
    db.collection("member_notifications").find({ clubId: club, createdAt: { $gte: `${p.from}T00:00:00`, $lte: `${p.to}T23:59:59` } }, { projection: { type: 1, createdAt: 1, readAt: 1 } }).limit(50000).toArray(),
  ]);
  return reachReport({ from: p.from, to: p.to, deliveries: deliveries as never, inbox: inbox as never });
}

export async function loadVolunteers(db: Db, scope: Scope, p: ReportParams) {
  const { refs } = await clubRefsOf(db, scope);
  const shifts = refs.length ? await db.collection("volunteer_shifts").find({ clubId: { $in: refs }, date: { $gte: p.from, $lte: p.to } }, { projection: { shiftId: 1, kind: 1, label: 1, date: 1, startTime: 1, endTime: 1, slots: 1, status: 1 } }).limit(20000).toArray() : [];
  const signups: Doc[] = [];
  for (const c of chunks(shifts.map((s) => String(s.shiftId)))) signups.push(...(await db.collection("volunteer_signups").find({ shiftId: { $in: c }, status: { $in: ["confirmed", "swap_requested"] } }, { projection: { shiftId: 1, memberId: 1, status: 1 } }).toArray()));
  const names = await namesFor(db, [...new Set(signups.map((x) => String(x.memberId)))]);
  return volunteerReport({ from: p.from, to: p.to, today: dayOf(new Date().toISOString()), shifts, signups, kindLabel: (k) => (KIND_LABELS as Record<string, string>)[k] ?? k, memberName: (id) => names.get(id) ?? "Member" });
}

async function lineupsFor(db: Db, ids: string[], season: string) {
  const fixtures = ids.length ? await db.collection("league_fixtures").find({ status: "completed", scheduledStart: { $gte: `${season}-01-01`, $lte: `${season}-12-31T23:59:59.999Z` }, $or: [{ homeTeamId: { $in: ids } }, { awayTeamId: { $in: ids } }] }, { projection: { fixtureId: 1, status: 1, result: 1 } }).limit(40000).toArray() : [];
  const fxIds = fixtures.map((f) => String(f.fixtureId));
  const lineups: Doc[] = [];
  for (const c of chunks(fxIds, 2000)) lineups.push(...(await db.collection("fixture_lineups").find({ fixtureId: { $in: c }, teamId: { $in: ids } }, { projection: { fixtureId: 1, teamId: 1, "players.memberId": 1, "players.didNotPlay": 1 } }).toArray()));
  return { fixtures, lineups };
}

/** The 25 members with the most games in the calendar year (the report's season), with the year before for comparison. */
export async function loadMostGames(db: Db, scope: Scope, p: ReportParams) {
  const { refs, clubs } = await clubRefsOf(db, scope);
  const clubName = new Map<string, string>();
  for (const c of clubs) for (const k of [c.id, c.clubId, c.slug]) if (k) clubName.set(String(k), String(c.name ?? k));
  const teamDocs = refs.length ? await db.collection("teams").find({ clubId: { $in: refs } }, { projection: { teamId: 1, name: 1, displayName: 1, clubId: 1 } }).limit(8000).toArray() : [];
  const teams = new Map(teamDocs.map((t) => [String(t.teamId), { name: String(t.displayName || t.name || t.teamId), club: clubName.get(String(t.clubId)) ?? String(t.clubId ?? "") }]));
  const ids = [...teams.keys()];
  const [cur, prev] = await Promise.all([lineupsFor(db, ids, p.season), lineupsFor(db, ids, String(Number(p.season) - 1))]);
  const current = countGames({ ...cur, teams }), previous = countGames({ ...prev, teams });
  const names = await namesFor(db, topMemberIds(current));
  return mostGamesReport({ year: p.season, current, previous, memberName: (id) => names.get(id) ?? "Member" });
}

export async function loadPlayerLoad(db: Db, scope: Scope, p: ReportParams) {
  const { refs, clubs } = await clubRefsOf(db, scope);
  const clubName = new Map<string, string>();
  for (const c of clubs) for (const k of [c.id, c.clubId, c.slug]) if (k) clubName.set(String(k), String(c.name ?? k));
  const teamDocs = refs.length ? await db.collection("teams").find({ clubId: { $in: refs } }, { projection: { teamId: 1, name: 1, displayName: 1, clubId: 1 } }).limit(5000).toArray() : [];
  const teams = new Map(teamDocs.map((t) => [String(t.teamId), { name: String(t.displayName || t.name || t.teamId), club: clubName.get(String(t.clubId)) ?? String(t.clubId ?? "") }]));
  const ids = [...teams.keys()];
  const fixtures = ids.length ? await db.collection("league_fixtures").find({ status: "completed", scheduledStart: { $gte: `${p.season}-01-01`, $lte: `${p.season}-12-31T23:59:59.999Z` }, $or: [{ homeTeamId: { $in: ids } }, { awayTeamId: { $in: ids } }] }, { projection: { fixtureId: 1, status: 1, homeTeamId: 1, awayTeamId: 1, result: 1 } }).limit(30000).toArray() : [];
  const fxIds = fixtures.map((f) => String(f.fixtureId));
  const lineups = fxIds.length ? await db.collection("fixture_lineups").find({ fixtureId: { $in: fxIds }, teamId: { $in: ids } }, { projection: { fixtureId: 1, teamId: 1, players: 1 } }).limit(60000).toArray() : [];
  const names = await namesFor(db, [...new Set(lineups.flatMap((l) => ((l.players ?? []) as Doc[]).map((x) => String(x.memberId))))]);
  return playerLoadReport({ season: p.season, fixtures, lineups, teams, memberName: (id) => names.get(id) ?? "Player" });
}

export async function loadTrends(db: Db, scope: Scope, p: ReportParams) {
  const { ids, fixtures, names } = await assocScope(db, scope, p);
  const scIds = [...names.keys()];
  const scs = scIds.length ? await db.collection("season_competitions").find({ seasonCompetitionId: { $in: scIds } }, { projection: { seasonCompetitionId: 1, ladderRules: 1 } }).toArray() : [];
  const teamIds = [...new Set(fixtures.flatMap((f) => [String(f.homeTeamId ?? ""), String(f.awayTeamId ?? "")]).filter(Boolean))];
  const teamDocs = teamIds.length ? await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray() : [];
  const label = new Map(teamDocs.map((t) => [String(t.teamId), String(t.displayName || t.name || t.teamId)]));
  void ids;
  return trendsReport({ season: p.season, fixtures, names, teamName: (id) => label.get(id) ?? id, rules: new Map(scs.map((s) => [String(s.seasonCompetitionId), (s.ladderRules ?? {}) as Doc])) });
}

export async function loadMatchStats(db: Db, scope: Scope, p: ReportParams) {
  const { ids, fixtures, names } = await assocScope(db, scope, p);
  const scIds = [...names.keys()];
  const fxIds = fixtures.map((f) => String(f.fixtureId));
  const [teamStats, rounds, tournamentDocs] = await Promise.all([
    fxIds.length ? db.collection("fixture_team_stats").find({ fixtureId: { $in: fxIds } }).limit(60000).toArray() : [],
    scIds.length ? db.collection("match_vote_rounds").find({ seasonCompetitionId: { $in: scIds }, status: "closed" }, { projection: { seasonCompetitionId: 1, kind: 1, status: 1, tally: 1, teamName: 1, candidates: 1 } }).limit(20000).toArray() : [],
    db.collection("rep_tournaments").find({ $or: [{ hostType: "association", hostId: { $in: ids } }, { brandingAssociationId: { $in: ids } }] }).limit(300).toArray(),
  ]);
  const tournaments = tournamentDocs.filter((t) => String(t.startDate ?? t.startsAt ?? p.season).slice(0, 4) === p.season || !(t.startDate ?? t.startsAt));
  const repFx = tournaments.length ? await db.collection("rep_tournament_fixtures").find({ tournamentId: { $in: tournaments.map((t) => String(t.tournamentId)) } }).limit(30000).toArray() : [];
  const teamIds = [...new Set([...fixtures.flatMap((f) => [String(f.homeTeamId ?? ""), String(f.awayTeamId ?? "")]), ...teamStats.map((s) => String(s.teamId))].filter(Boolean))];
  const teamDocs = teamIds.length ? await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { teamId: 1, name: 1, displayName: 1 } }).toArray() : [];
  const teamLabel = new Map(teamDocs.map((t) => [String(t.teamId), String(t.displayName || t.name || t.teamId)]));
  const memberIds = new Set<string>();
  for (const f of fixtures) for (const e of (f.matchEvents ?? []) as Doc[]) if (e.memberId) memberIds.add(String(e.memberId));
  for (const r of rounds) for (const t of (r.tally ?? []) as Doc[]) memberIds.add(String(t.memberId));
  const memberLabel = await namesFor(db, [...memberIds]);
  return matchStatsReport({
    season: p.season, fixtures, teamStats, rounds, names, memberName: (id) => memberLabel.get(id) ?? "Player", teamName: (id) => teamLabel.get(id) ?? id,
    tournaments: tournaments.map((t) => ({ id: String(t.tournamentId), name: String(t.title ?? t.tournamentId), fixtures: repFx.filter((f) => String(f.tournamentId) === String(t.tournamentId)) })),
  });
}

export async function loadAssocMoney(db: Db, scope: Scope, p: ReportParams) {
  const { ids, fixtures, names } = await assocScope(db, scope, p);
  const { clubs } = await clubRefsOf(db, scope);
  const clubNames = new Map<string, string>();
  const refToId = new Map<string, string>();
  for (const c of clubs) for (const k of [c.id, c.clubId, c.slug]) if (k) { clubNames.set(String(k), String(c.name ?? "")); refToId.set(String(k), String(c.id ?? c.clubId ?? k)); }
  const from = p.from, to = `${p.to}T23:59:59.999Z`;
  const [pays, orders, rows, lines] = await Promise.all([
    db.collection("payments").find({ "lineItems.associationId": scope.id, createdAt: { $gte: from, $lte: to } }).limit(30000).toArray(),
    db.collection("shop_orders").find({ scopeType: "association", scopeId: scope.id, status: "paid", createdAt: { $gte: from, $lte: to } }).limit(20000).toArray(),
    loadRows(db, scope, p.year),
    db.collection("umpire_match_payment_lines").find({ associationId: { $in: ids } }).limit(30000).toArray(),
  ]);
  const fxIds = new Set(fixtures.map((f) => String(f.seasonCompetitionId)));
  const manual = new Map<string, number>();
  for (const r of rows) if (r.direction === "income" && r.source !== "fee_payment") { const l = CATEGORIES.find((c) => c.id === r.categoryId)?.label ?? r.categoryId; manual.set(l, (manual.get(l) ?? 0) + (r.grossCents - r.gstCents)); }
  const inSeason = lines.filter((l) => !fxIds.size || fxIds.has(String(l.seasonCompetitionId ?? "")));
  return assocMoneyReport({
    payments: pays, clubOf: (x) => refToId.get(String(x.clubId ?? "")) ?? String(x.clubId ?? ""), clubNames, today: dayOf(new Date().toISOString()),
    dueDateOf: (x) => dueDateOf({ createdAt: String(x.createdAt), dueDate: x.dueDate as string | undefined }, 30),
    shopCents: orders.reduce((s, o) => s + Number(o.totalCents ?? 0) - Number(o.gstCents ?? 0), 0), manualIncome: [...manual].map(([label, cents]) => ({ label, cents })),
    lines: inSeason, fixturesWithUmpires: new Map(), compNames: names, from: p.from, to: p.to,
  });
}

export async function loadOfficiating(db: Db, scope: Scope, p: ReportParams) {
  const { ids, fixtures, names } = await assocScope(db, scope, p);
  const registered = await db.collection("association_official_register").countDocuments({ associationId: { $in: ids }, isActive: { $ne: false } });
  return officiatingCover({ fixtures, names, registered, perGame: 2, today: dayOf(new Date().toISOString()) });
}

export async function loadLeavingData(db: Db, scope: Scope, p: ReportParams) {
  const { regs, people } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 8);
  const docs = await db.collection(LEAVING).find({ scopeType: scope.type, scopeId: scope.id, season: p.season }).toArray();
  const reasons = new Map(docs.map((d) => [String(d.memberId), { reason: String(d.reason), note: d.note ? String(d.note) : undefined }]));
  return { regs, people, reasons };
}
export async function loadChannels(db: Db, scope: Scope, p: ReportParams) {
  const { regs } = await loadRegsAndPeople(db, { scope: scope.type, scopeId: scope.id }, p.season, 8);
  return channelsReport(regs, p.season);
}
export async function loadLeaving(db: Db, scope: Scope, p: ReportParams) {
  const { regs, people, reasons } = await loadLeavingData(db, scope, p);
  return leavingReport(regs, people, p.season, reasons);
}
export async function loadLapsedList(db: Db, scope: Scope, p: ReportParams) {
  const { regs, people, reasons } = await loadLeavingData(db, scope, p);
  return lapsedPeople(regs, people, p.season, reasons);
}

export async function buildReport(db: Db, scope: Scope, kind: Kind, p: ReportParams): Promise<{ data: unknown; sheets: Sheet[] }> {
  if (kind === "sales") { const d = await loadSales(db, scope, p); return { data: d, sheets: salesSheets(d) }; }
  if (kind === "money") { const d = await loadMoney(db, scope, p); return { data: d, sheets: moneySheets(d, `Financial year ${p.year}, season ${p.season}`) }; }
  if (kind === "cash") { const d = await loadCash(db, scope, p); return { data: d, sheets: cashSheets(d) }; }
  if (kind === "targets") { const d = await loadTargets(db, scope, p); return { data: d, sheets: targetsSheets(d) }; }
  if (kind === "forecast") { const d = await loadForecast(db, scope, p); return { data: d, sheets: forecastSheets(d) }; }
  if (kind === "families") { const d = await loadFamilies(db, scope, p); return { data: d, sheets: familySheets(d) }; }
  if (kind === "catchment") { const d = await loadCatchment(db, scope, p); return { data: d, sheets: catchmentSheets(d) }; }
  if (kind === "safety") { const d = await loadSafety(db, scope, p); return { data: d, sheets: safetySheets(d) }; }
  if (kind === "engagement") { const d = await loadEngagement(db, scope, p); return { data: d, sheets: engagementSheets(d) }; }
  if (kind === "mostgames") { const d = await loadMostGames(db, scope, p); return { data: d, sheets: mostGamesSheets(d) }; }
  if (kind === "fairness") { const d = await loadFairness(db, scope, p); return { data: d, sheets: fairnessSheets(d) }; }
  if (kind === "privacyclock") { const d = await loadPrivacyClock(db, scope, p); return { data: d, sheets: privacyClockSheets(d) }; }
  if (kind === "checkouts") { const d = await loadCheckouts(db, scope, p); return { data: d, sheets: checkoutSheets(d) }; }
  if (kind === "fines") { const d = await loadFines(db, scope, p); return { data: d, sheets: fineSheets(d) }; }
  if (kind === "reminders") { const d = await loadReminders(db, scope, p); return { data: d, sheets: reminderSheets(d) }; }
  if (kind === "reach") { const d = await loadReach(db, scope, p); return { data: d, sheets: reachSheets(d) }; }
  if (kind === "volunteers") { const d = await loadVolunteers(db, scope, p); return { data: d, sheets: volunteerSheets(d) }; }
  if (kind === "playerload") { const d = await loadPlayerLoad(db, scope, p); return { data: d, sheets: playerLoadSheets(d) }; }
  if (kind === "trends") { const d = await loadTrends(db, scope, p); return { data: d, sheets: trendsSheets(d) }; }
  if (kind === "sitestats") { const d = await loadSiteStats(db, scope, p); return { data: d, sheets: siteStatsSheets(d) }; }
  if (kind === "matchstats") { const d = await loadMatchStats(db, scope, p); return { data: d, sheets: matchStatsSheets(d) }; }
  if (kind === "competition") { const d = await loadCompetition(db, scope, p); return { data: d, sheets: competitionSheets(d) }; }
  if (kind === "assocmoney") { const d = await loadAssocMoney(db, scope, p); return { data: d, sheets: assocMoneySheets(d) }; }
  if (kind === "officiating") { const d = await loadOfficiating(db, scope, p); return { data: d, sheets: officiatingSheets(d) }; }
  if (kind === "channels") { const d = await loadChannels(db, scope, p); return { data: d, sheets: channelSheets(d) }; }
  if (kind === "leaving") { const d = await loadLeaving(db, scope, p); return { data: d, sheets: leavingSheets(d) }; }
  if (kind === "squads") { const d = await loadSquads(db, scope, p); return { data: d, sheets: squadSheets(d) }; }
  if (kind === "officials") { const d = await loadOfficials(db, scope, p); return { data: d, sheets: officialsSheets(d) }; }
  if (kind === "league") { const d = await loadLeague(db, scope, p); return { data: d, sheets: leagueSheets(d.rows) }; }
  const d = await loadCounts(db, scope, p); return { data: d, sheets: countsSheets(d) };
}

export const orgName = async (db: Db, scope: Scope): Promise<string> => {
  const doc = scope.type === "club"
    ? await db.collection("clubs").findOne({ $or: [{ id: scope.id }, { clubId: scope.id }, { slug: scope.id }] }, { projection: { name: 1 } })
    : await db.collection("associations").findOne({ associationId: scope.id }, { projection: { name: 1 } });
  return String(doc?.name ?? scope.id);
};

/** Whether this person may open this kind: the right permission and the matching matrix area. */
export async function kindAllowed(a: Access, kind: Kind, method: string, areaGuard: (area: "fees" | "reports", method: string) => Promise<NextResponse | null>): Promise<boolean> {
  return canOpen(a, kind) && (await areaGuard(needsFinance(kind) ? "fees" : "reports", method)) === null;
}

export const parseKind = (v: string): Kind | null => ((KINDS as readonly string[]).includes(v) ? (v as Kind) : null);
const xlsxHeaders = (name: string) => ({ "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="${name.replace(/[^A-Za-z0-9._-]+/g, "-")}.xlsx"` });
export { xlsxHeaders };
