// lib/insights/files.ts
// Downloadable files for board packs and AGMs: one CSV per report, and one workbook with every report on its own sheet.

import type { SiteStatsReport } from "@/lib/insights/sitestats";
import type { MostGamesReport } from "@/lib/insights/mostgames";
import type { FairnessReport } from "@/lib/insights/fairness";
import type { PrivacyClockReport } from "@/lib/insights/privacyClock";
import type { CheckoutReport } from "@/lib/insights/checkouts";
import type { ReminderReport } from "@/lib/insights/reminders";
import type { FinesReport, FineSide } from "@/lib/insights/fines";
import type { ReachReport } from "@/lib/insights/reach";
import type { VolunteerReport } from "@/lib/insights/volunteers";
import type { PlayerLoad, PlayerLoadReport } from "@/lib/insights/playerload";
import type { TrendsReport } from "@/lib/insights/trends";
import type { MatchStatsReport } from "@/lib/insights/matchstats";
import * as XLSX from "xlsx";
import { csvCell } from "@/lib/finance/books";
import { countsRows, type CountsHistory } from "@/lib/insights/counts";
import { FLAG_TEXT, type ClubRow } from "@/lib/insights/league";
import type { MoneyReport } from "@/lib/insights/money";
import type { SalesReport } from "@/lib/insights/sales";
import type { ChannelsReport, LeavingReport } from "@/lib/insights/journey";
import type { AssocMoneyReport, CompetitionReport, OfficiatingCoverReport } from "@/lib/insights/assoc";
import { COMP_FLAG_TEXT } from "@/lib/insights/assoc";
import type { CatchmentReport, EngagementReport, FamilyReport, SafetyReport } from "@/lib/insights/community";
import type { CashForecast } from "@/lib/insights/cash";
import type { Forecast } from "@/lib/insights/forecast";
import type { OfficialsReport } from "@/lib/insights/officials";
import type { SquadReport } from "@/lib/insights/squads";
import { GROUPS, GROUP_LABEL, STATUS_LABEL, type TargetsReport } from "@/lib/insights/targets";

export type Cell = string | number;
export type Sheet = { name: string; rows: Cell[][] };
const d = (c: number) => Math.round(c) / 100;

export function salesSheets(r: SalesReport): Sheet[] {
  const t = r.totals;
  return [
    { name: "Sales summary", rows: [["Period", `${r.period.from} to ${r.period.to}`], ["Paid orders", t.orders], ["Items sold", t.items], ["Sales (incl GST)", d(t.grossCents)], ["GST", d(t.gstCents)], ["Average order", d(t.averageOrderCents)], ["Member orders", t.memberOrders], ["Public orders", t.publicOrders], ["Awaiting payment (orders)", t.pendingOrders], ["Awaiting payment ($)", d(t.pendingCents)], ["Cancelled orders", t.cancelledOrders], ["Refunded orders", t.refundedOrders], ["Refunded ($)", d(t.refundedCents)],
      [], ["Month", "Orders", "Sales"], ...r.byMonth.map((m) => [m.month, m.orders, d(m.grossCents)]), [], ["Paid by", "Orders", "Sales", "Share %"], ...r.payMix.map((p) => [p.method, p.orders, d(p.grossCents), p.sharePct])] },
    { name: "Sales by product", rows: [["Product", "Type", "Qty", "Sales (incl GST)", "Member qty", "Public qty", "Price types"], ...r.byProduct.map((p) => [p.name, p.kind, p.qty, d(p.grossCents), p.memberQty, p.publicQty, p.tiers.map((x) => `${x.label} ${x.qty}`).join("; ")])] },
    { name: "Stock", rows: [["Product", "Size / option", "Sold", "Remaining", "Limit", "Low"], ...r.stock.map((s) => [s.product, s.variant, s.sold, s.remaining ?? "no limit", s.limit ?? "no limit", s.low ? "yes" : ""])] },
    { name: "Event turnout", rows: [["Event", "Date", "Tickets", "Checked in", "No-shows", "Unpaid", "Voided", "Turnout %", "Ticket types"], ...r.events.map((e) => [e.name, e.eventDate?.slice(0, 10) ?? "", e.sold, e.checkedIn, e.noShows, e.unpaid, e.voided, e.turnoutPct ?? "", e.tiers.map((x) => `${x.label} ${x.count}`).join("; ")])] },
  ];
}

export function moneySheets(m: MoneyReport, label: string): Sheet[] {
  const pp = m.perPlayer;
  return [{ name: "Money by purpose", rows: [[label], ["Income", d(m.incomeCents)], ["Costs", d(m.expenseCents)], ["Result", d(m.resultCents)], ["Largest source of income %", m.topSourcePct], [],
    ["Income by purpose", "$", "Share %"], ...m.incomeByPurpose.map((s) => [s.label, d(s.cents), s.sharePct]), [], ["Income by category", "$", "Share %"], ...m.income.map((s) => [s.label, d(s.cents), s.sharePct]), [], ["Costs by category", "$", "Share %"], ...m.expenses.map((s) => [s.label, d(s.cents), s.sharePct]), [],
    ["Per player", ""], ["Registered players", pp.players], ["Teams", pp.teams], ["Income per player", pp.incomeCents == null ? "" : d(pp.incomeCents)], ["Cost per player", pp.costCents == null ? "" : d(pp.costCents)], ["Result per player", pp.resultCents == null ? "" : d(pp.resultCents)], ["Fee income per player", pp.feeIncomeCents == null ? "" : d(pp.feeIncomeCents)], ["Cost per team", pp.costPerTeamCents == null ? "" : d(pp.costPerTeamCents)], ["Fees cover cost of playing %", m.feesCoverCostPct ?? ""],
    ...(m.teamCosts ? [[], ["Cost per team", "Players", "Tagged", "Shared", "Total", "Cost per player", "Estimated fees", "Result"], ...m.teamCosts.rows.map((t) => [t.name, t.players, d(t.taggedCents), d(t.sharedCents), d(t.totalCents), t.costPerPlayerCents == null ? "" : d(t.costPerPlayerCents), t.feeIncomeCents == null ? "" : d(t.feeIncomeCents), t.resultCents == null ? "" : d(t.resultCents)], ), ...m.teamCosts.notes.map((n) => [n])] : [])] }];
}

export function leagueSheets(rows: ClubRow[]): Sheet[] {
  return [{ name: "Club league", rows: [["Rank", "Club", "Status", "Score", "Members", "Last year", "Change %", "Players", "Teams", "Short squads", "Coaches", "Accredited coaches", "Umpires", "First aiders", "Billed", "Collected", "Overdue", "Gaps"],
    ...rows.map((r) => [r.rank, r.name, r.tier, r.score, r.members, r.membersPrevious, r.changePct ?? "", r.players, r.teams, r.teamsUnderMinimum, r.coaches, r.coachesAccredited, r.umpires, r.firstAiders, d(r.billedCents), d(r.collectedCents), d(r.overdueCents), r.flags.map((f) => FLAG_TEXT[f]).join("; ")])] }];
}

export function countsSheets(h: CountsHistory): Sheet[] { return [{ name: "Member and player counts", rows: countsRows(h) }]; }

export function cashSheets(c: CashForecast): Sheet[] {
  const a = c.assumptions;
  return [{ name: "Cash forecast", rows: [["Forecast from", c.today], ["Collection rate %", a.collectRatePct], ["Usual weekly costs", d(a.weeklyCostCents)], ["Overdue now", d(a.overdueCents)], ["Due in the next 13 weeks", d(a.dueInPeriodCents)], ["Of which on payment plans (all instalments)", d(a.onPlanCents)], ["Opening balance", a.openingCents == null ? "not given" : d(a.openingCents)], [],
    ["Week starting", "Money in", "Money out", "Net", "Running net", "Bank balance", "Short"], ...c.weeks.map((w) => [w.weekStart, d(w.inflowCents), d(w.outflowCents), d(w.netCents), d(w.cumulativeCents), w.balanceCents == null ? "" : d(w.balanceCents), w.low ? "yes" : ""]), [], ["Total", d(c.totals.inflowCents), d(c.totals.outflowCents), d(c.totals.netCents)], [], ...c.notes.map((n) => [n])] }];
}

export function targetsSheets(t: TargetsReport): Sheet[] {
  return [{ name: "Growth targets", rows: [[`Starting point: season ${t.baselineSeason}${t.baselineLocked ? "" : " (not locked in yet)"}`, `Season ${t.season}`, "Targets grow 3% (target), 5% (above target) and 10% (stretch) a year"], [],
    ["Group", "Starting point", "Now", "Change %", "Target", "Above target", "Stretch", "Status", "To reach target"], ...t.lines.map((l) => [l.label, l.baseline, l.actual, l.changePct ?? "", l.target, l.above, l.stretch, STATUS_LABEL[l.status], l.toTarget]), [],
    ["Next seasons", ...GROUPS.map((g) => GROUP_LABEL[g])], ...t.future.flatMap((f) => [[`${f.season} target`, ...GROUPS.map((g) => f.target[g])], [`${f.season} above target`, ...GROUPS.map((g) => f.above[g])], [`${f.season} stretch`, ...GROUPS.map((g) => f.stretch[g])]]), [],
    ["Players each season", ...GROUPS.map((g) => GROUP_LABEL[g])], ...t.history.map((h) => [h.season, ...GROUPS.map((g) => h.counts[g])])] }];
}

export function forecastSheets(f: Forecast): Sheet[] {
  const all = [f.current, ...f.seasons];
  return [{ name: "Age forecast", rows: [[`Players by age group, season ${f.season} and the next ${f.seasons.length}`], ["Retention %", f.retention], ["New players a year", f.newPerYear], [],
    ["Age group", `${f.current.season} (now)`, ...f.seasons.map((s) => s.season), "Change by last season %"], ...f.ageGroups.map((a) => { const n = f.current.byAge[a] ?? 0, l = f.seasons.at(-1)?.byAge[a] ?? 0; return [a, ...all.map((s) => s.byAge[a] ?? 0), n ? Math.round(((l - n) / n) * 100) : ""]; }),
    ["All ages", ...all.map((s) => s.total)], [], ["Gaps coming", "Now", "Later", "Loss %"], ...f.gaps.map((g) => [g.ageGroup, g.now, g.later, g.lossPct]), [], ...f.assumptions.map((x) => [x])] }];
}

export function squadSheets(r: SquadReport): Sheet[] {
  return [{ name: "Squad health", rows: [["Minimum squad", r.minSquad], ["Teams", r.summary.teams], ["Short", r.summary.short], ["Players needed", r.summary.playersNeeded], [], ["Club", "Team", "Grade", "Players", "Short by", "Status"], ...r.rows.map((x) => [x.club, x.team, x.grade, x.players, x.short, x.status])] }];
}

export function officialsSheets(o: OfficialsReport): Sheet[] {
  const c = o.counts;
  return [
    { name: "Officials", rows: [["Registered coaches", c.coaches], ["With a verified accreditation", c.coachesAccredited], ["Registered umpires", c.umpires], ["With a verified level", c.umpiresWithLevel], ["Current first-aiders", c.firstAiders], ["Current child-safety inductions", c.childSafety], [], ["Kind", "Level", "People"], ...o.byLevel.map((l) => [l.kind, l.level, l.count])] },
    { name: "Credentials expiring", rows: [["Name", "Credential", "Expires", "Days left"], ...o.expiring.map((e) => [e.name, e.what, e.expiresOn, e.daysLeft]), [], ["Already expired"], ["Name", "Credential", "Expired", "Days ago"], ...o.expired.map((e) => [e.name, e.what, e.expiresOn, -e.daysLeft])] },
  ];
}

export function familySheets(f: FamilyReport): Sheet[] {
  return [{ name: "Family groups", rows: [["Registered people", f.registered], ["Players", f.players], ["Family groups", f.familyGroups], ["People in a family group", f.peopleInFamilies], ["% of people in a family group", f.peopleInFamiliesPct], ["Families with 2 or more players", f.multiPlayerFamilies], ["Families with 3 or more players", f.threePlusPlayerFamilies], ["Most players in one family", f.mostPlayersInOneFamily], ["Junior players", f.juniorPlayers], ["Juniors with no family link", f.juniorsWithoutFamilyLink], ["% of juniors with no family link", f.juniorsWithoutFamilyLinkPct], ["Relatives linked but not registered", f.linkedNotRegistered], [], ["Family size (registered)", "Families"], ...f.sizes.map((x) => [x.size, x.families]), [], ...f.notes.map((n) => [n])] }];
}

export function catchmentSheets(c: CatchmentReport): Sheet[] {
  return [{ name: "Where members live", rows: [["Members", c.total], ["With an address", c.withAddress], ["No address", c.noAddress], [], ["Postcode", "Suburb", "State", "Members", "Players", "Juniors", "Share %", "Season before", "Change %"], ...c.rows.map((r) => [r.postcode, r.suburb, r.state, r.members, r.players, r.juniors, r.sharePct, r.previous ?? "", r.changePct ?? ""]), ["Small areas (fewer than 3 people)", "", "", c.smallAreas.members], [], ["State", "Members"], ...c.byState.map((x) => [x.state, x.members]), [], ...c.notes.map((n) => [n])] }];
}

export function safetySheets(s: SafetyReport): Sheet[] {
  const t = (l: { label: string; count: number }[]) => l.map((x) => [x.label, x.count]);
  return [{ name: "Safety and injuries", rows: [[`${s.from} to ${s.to}`], ["Incident reports", s.incidents.total], ["Same period last year", s.incidents.previous], ["Still open", s.incidents.open], ["Open more than 30 days", s.incidents.openOver30Days], ["High severity and open", s.incidents.highOpen], ["Injuries", s.injuries.total], ["Same period last year", s.injuries.previous], ["Not yet cleared", s.injuries.active], ["Injuries per 100 players", s.injuries.per100Players ?? ""], [], ["Month", "Incidents", "Injuries"], ...s.months.map((m) => [m.month, m.incidents, m.injuries]), [], ["Incidents by category"], ...t(s.incidents.byCategory), [], ["Incidents by severity"], ...t(s.incidents.bySeverity), [], ["Incidents by status"], ...t(s.incidents.byStatus), [], ["Injuries by body part"], ...t(s.injuries.byBodyPart), [], ["Injuries by severity"], ...t(s.injuries.bySeverity), [], ["Injuries by team", "Injuries", "Not yet cleared", "Moderate or worse"], ...s.byTeam.map((x) => [x.team, x.injuries, x.active, x.moderateOrWorse]), ["Not recorded against a team", s.injuriesWithoutTeam], [], ...s.notes.map((n) => [n])] }];
}

export function engagementSheets(e: EngagementReport): Sheet[] {
  return [{ name: "Engagement", rows: [[`Season ${e.season}`], ["Registered people", e.registered], ["First season", e.newcomers], ["First season %", e.newcomersPct], ["Returning", e.returning], ["Volunteers (non-player roles)", e.volunteers], ["Volunteers %", e.volunteersPct], ["Players who also help", e.playersWhoAlsoHelp], ["People with more than one role", e.multiRole], [], ["Training sessions", e.training.sessions], ["With attendance taken", e.training.withAttendance], ["Attendance %", e.training.attendancePct ?? ""], [], ["Month", "Sessions", "Attendance %"], ...e.training.byMonth.map((m) => [m.month, m.sessions, m.attendancePct ?? ""]), [], ["Availability requests sent", e.availability.invites], ["Answered", e.availability.answered], ["Response %", e.availability.responsePct ?? ""], ["Of those, in %", e.availability.inPct ?? ""], ["Maybe", e.availability.maybe], ["Out", e.availability.out], [], ...e.notes.map((n) => [n])] }];
}

export function competitionSheets(c: CompetitionReport): Sheet[] {
  const row = (r: CompetitionReport["rows"][number]) => [r.name, r.fixtures, r.played, r.remaining, r.postponed, r.cancelled, r.forfeits, r.abandoned, r.unscheduled, r.overdue, r.awaitingApproval, r.lateApprovals, r.goalsPerGame ?? "", r.avgMargin ?? "", r.drawPct ?? "", r.blowoutPct ?? "", r.cardsPerGame ?? "", r.redCards, r.flags.map((f) => COMP_FLAG_TEXT[f]).join("; ")];
  return [{ name: "Competition health", rows: [[`Season ${c.season}`], ["Competition", "Games", "Played", "To play", "Postponed", "Cancelled", "Forfeits", "Abandoned", "No date", "Past date, no result", "Awaiting approval", "Late results", "Goals a game", "Average margin", "Draws %", "Blowouts %", "Cards a game", "Red cards", "Flags"], ...c.rows.map(row), row(c.totals), [], ["Round", "Played", "Postponed", "Forfeits"], ...c.byRound.map((r) => [r.round, r.played, r.postponed, r.forfeits]), [], ...c.notes.map((n) => [n])] }];
}

export function matchStatsSheets(m: MatchStatsReport): Sheet[] {
  const sheets: Sheet[] = [{ name: "Divisions", rows: [[`Season ${m.season}`], ["Division", "Games", "Goals", "Corners awarded", "Corner goals", "Conversion %", "Green", "Yellow", "Red"], ...m.divisions.map((d) => [d.name, d.games, d.goals, d.pcAwarded, d.pcGoals, d.pcConversionPct ?? "", d.cards.green, d.cards.yellow, d.cards.red]), ["All", m.totals.games, m.totals.goals, m.totals.pcAwarded, m.totals.pcGoals, m.totals.pcConversionPct ?? ""], [], ...m.notes.map((n) => [n])] }];
  sheets.push({ name: "Best on ground votes", rows: [["Division", "Rank", "Player", "Team", "Points", "Firsts"], ...m.divisions.flatMap((d) => d.topVotes.map((p, i) => [d.name, i + 1, p.name, p.teamName, p.points, p.firsts]))] });
  sheets.push({ name: "Top scorers", rows: [["Division", "Rank", "Player", "Team", "Goals", "From corners"], ...m.divisions.flatMap((d) => d.topScorers.map((p, i) => [d.name, i + 1, p.name, p.teamName, p.goals, p.pcGoals]))] });
  sheets.push({ name: "Corners by team", rows: [["Division", "Team", "Awarded", "Goals", "Conversion %"], ...m.divisions.flatMap((d) => d.pcByTeam.map((t) => [d.name, t.name, t.awarded, t.goals, t.conversionPct ?? ""]))] });
  sheets.push({ name: "Penalty strokes", rows: [["Division", "Team", "Taken", "Scored", "Conversion %"], ...m.divisions.flatMap((d) => [[d.name, "All teams", d.strokes.taken, d.strokes.goals, d.strokes.conversionPct ?? ""], ...d.strokes.byTeam.map((t) => [d.name, t.name, t.taken, t.goals, t.conversionPct ?? ""])])] });
  sheets.push({ name: "Goalkeeper saves", rows: [["Division", "Rank", "Goalkeeper", "Team", "Saves"], ...m.divisions.flatMap((d) => d.topKeepers.map((k, i) => [d.name, i + 1, k.name, k.teamName, k.saves]))] });
  sheets.push({ name: "Cards by team", rows: [["Division", "Team", "Green", "Yellow", "Red"], ...m.divisions.flatMap((d) => d.cardsByTeam.map((t) => [d.name, t.name, t.green, t.yellow, t.red]))] });
  if (m.tournaments.length) sheets.push({ name: "Tournaments", rows: [["Tournament", "Games", "Goals", "Goals a game", "Drawn %", "Shootouts", "Forfeits", "Biggest margin"], ...m.tournaments.map((t) => [t.name, t.games, t.goals, t.goalsPerGame ?? "", t.drawnPct ?? "", t.shootouts, t.forfeits, t.biggestMargin])] });
  return sheets;
}

export function siteStatsSheets(r: SiteStatsReport): Sheet[] {
  const t = r.totals;
  const sheets: Sheet[] = [
    { name: "Site statistics", rows: [[`${r.from} to ${r.to}`], ["Page views", t.pageViews], ["Outbound link clicks", t.linkClicks], ["Sponsor clicks", t.sponsorClicks], ["Sponsor impressions", t.sponsorImpressions], ["Player profile views", t.playerViews], [], ["Month", "Page views"], ...r.byMonth.map((m) => [m.month, m.pageViews]), [], ...r.notes.map((x) => [x])] },
    { name: "Top pages", rows: [["Page", "Views"], ...r.topPages.map((p) => [p.ref, p.count])] },
    { name: "Top links", rows: [["Link", "Clicks"], ...r.topLinks.map((p) => [p.label, p.count])] },
    { name: "Sponsors", rows: [["Sponsor", "Clicks", "Impressions", "Click rate %"], ...r.sponsors.map((s) => [s.label, s.clicks, s.impressions, s.ctrPct ?? ""])] },
    { name: "Top players", rows: [["Division", "Rank", "Player", "Views"], ...r.topPlayers.map((p, i) => ["All", i + 1, p.name, p.views]), ...r.playersByDivision.flatMap((d) => d.players.map((p, i) => [d.division, i + 1, p.name, p.views]))] },
  ];
  if (r.byClub.length) sheets.push({ name: "By club", rows: [["Club", "Page views", "Link clicks", "Sponsor clicks", "Player views"], ...r.byClub.map((c) => [c.name, c.pageViews, c.linkClicks, c.sponsorClicks, c.playerViews])] });
  return sheets;
}

export function playerLoadSheets(r: PlayerLoadReport): Sheet[] {
  const pl = (x: PlayerLoad) => [x.name, x.team, x.club, x.played, x.named, x.teamGames, x.pct];
  const head = ["Player", "Team", "Club", "Played", "Named", "Team games", "% of team games"];
  return [
    { name: "Teams", rows: [[`Season ${r.season}`], ["Team", "Club", "Games", "Players used", "Average games", "Heavy load", "Light load", "Named, never played"], ...r.teams.map((t) => [t.team, t.club, t.games, t.players, t.avgGames ?? "", t.heavy, t.light, t.unused]), [], ...r.notes.map((n) => [n])] },
    { name: "Most games", rows: [head, ...r.heaviest.map(pl)] },
    { name: "Light load", rows: [head, ...r.lightest.map(pl)] },
    { name: "Named, never played", rows: [head, ...r.unused.map(pl)] },
  ];
}

export function trendsSheets(r: TrendsReport): Sheet[] {
  return r.competitions.flatMap((c) => [
    { name: `${c.name} rounds`.slice(0, 31), rows: [["Round", "Games", "Goals a game", "Average margin", "Draws %"], ...c.rounds.map((x) => [x.round, x.games, x.goalsPerGame, x.avgMargin, x.drawPct])] },
    { name: `${c.name} ladder`.slice(0, 31), rows: [["Team", ...c.roundNumbers.map((n) => `Round ${n}`), "Change"], ...c.teams.map((t) => [t.name, ...t.positions.map((x) => x ?? ""), t.change ?? ""])] },
  ]);
}

export function volunteerSheets(r: VolunteerReport): Sheet[] {
  const t = r.totals;
  return [
    { name: "Volunteers", rows: [[`${r.from} to ${r.to}`], ["Shifts", t.shifts], ["Places needed", t.places], ["Places filled", t.filled], ["Unfilled", t.unfilled], ["Fill rate %", t.fillPct ?? ""], ["Hours given", t.hoursGiven], ["Volunteers", t.volunteers], ["Average hours each", t.avgHoursEach ?? ""], ["Cover requests open", t.needCover], ["Unfilled places still to come", t.upcomingUnfilled], ["Share of hours by the top 10% of volunteers", r.topSharePct ?? ""], [], ["Kind of shift", "Shifts", "Places", "Filled", "Fill %", "Hours"], ...r.byKind.map((k) => [k.kind, k.shifts, k.places, k.filled, k.fillPct ?? "", k.hours]), [], ["Month", "Shifts", "Places", "Filled", "Fill %"], ...r.byMonth.map((m) => [m.month, m.shifts, m.places, m.filled, m.fillPct ?? ""]), [], ...r.notes.map((n) => [n])] },
    { name: "Top volunteers", rows: [["Volunteer", "Shifts", "Hours"], ...r.top.map((p) => [p.name, p.shifts, p.hours])] },
  ];
}

export function mostGamesSheets(r: MostGamesReport): Sheet[] {
  const t = r.totals, p = r.previous;
  return [
    { name: `Most games ${r.year}`, rows: [["Rank", "Member", "Games", "Share of all games %", "Teams", "Clubs"], ...r.top.map((x) => [x.rank, x.name, x.games, x.share ?? "", x.teams.join("; "), x.clubs.join("; ")]), [], ...r.notes.map((n) => [n])] },
    { name: "Year totals", rows: [["", "Games played in the year", "Players", "Player appearances", "Average games each", "Most games by one player"], [t.year, t.matches, t.players, t.appearances, t.avgPerPlayer ?? "", t.mostGames], ...(p ? [[p.year, p.matches, p.players, p.appearances, p.avgPerPlayer ?? "", p.mostGames], ["Change %", r.change.matches ?? "", r.change.players ?? "", r.change.appearances ?? "", "", ""]] : [])] },
  ];
}

export function fairnessSheets(r: FairnessReport): Sheet[] {
  return [
    { name: "Rep squads by club", rows: [[`Season ${r.season}`], ["Club", "Nominated", "Selected", "Selection %", "Share of nominations %", "Share of squad places %", "Flag"], ...r.rep.byClub.map((c) => [c.club, c.nominated, c.selected, c.selectionPct ?? "", c.shareOfNominatedPct ?? "", c.shareOfSelectedPct ?? "", c.flagged ? "Look into" : ""]), [], ...r.notes.map((n) => [n])] },
    { name: "Draft by club", rows: [["Club", "Picks made", "Players signed", "Released early", "Contracts completed", "Picks traded in", "Picks traded out"], ...r.draft.byClub.map((c) => [c.club, c.picks, c.signed, c.released, c.completed, c.tradedIn, c.tradedOut])] },
    { name: "Draft outcomes", rows: [["Drafts", r.draft.drafts], ["In the pool", r.draft.pool], ["Drafted", r.draft.drafted], ["Not drafted", r.draft.undrafted], ["Declined", r.draft.declined], ["Active contracts", r.draft.contractsActive], ["Released early", r.draft.contractsReleased], ["Completed", r.draft.contractsCompleted], ["Pick spread (most minus fewest)", r.draft.pickSpread ?? ""]] },
  ];
}

export function privacyClockSheets(r: PrivacyClockReport): Sheet[] {
  const t = r.totals;
  return [
    { name: "Privacy clock", rows: [[`${r.from} to ${r.to}`], ["Requests received", t.received], ["Open now", t.open], ["Overdue", t.overdue], ["Due within 7 days", t.dueSoon], ["Closed in period", t.closedInPeriod], ["Closed on time %", t.onTimePct ?? ""], ["Average days to close", t.avgDaysToClose ?? ""], ["Extended", t.extended], ["Refused", t.refused], ["Open, identity not checked", t.unverified], [], ["Type", "Received", "Closed", "On time %", "Average days"], ...r.byType.map((x) => [x.type, x.received, x.closed, x.onTimePct ?? "", x.avgDays ?? ""]), [], ["Refusal ground", "Count"], ...r.refusals.map((x) => [x.ground, x.count]), [], ...r.notes.map((n) => [n])] },
    { name: "Open requests", rows: [["Reference", "Type", "Received", "Due", "Days left", "State", "Extended", "Identity checked"], ...r.open.map((x) => [x.requestId, x.type, x.receivedAt.slice(0, 10), x.dueAt.slice(0, 10), x.daysLeft, x.state, x.extended ? "Yes" : "No", x.identityChecked ? "Yes" : "No"])] },
    { name: "Breaches", rows: [["Reference", "Title", "Aware", "Next step", "Due", "Overdue"], ...r.breaches.rows.map((b) => [b.incidentId, b.title, b.becameAwareAt.slice(0, 10), b.next, b.dueAt?.slice(0, 10) ?? "", b.overdue ? "Yes" : "No"])] },
  ];
}

export function checkoutSheets(r: CheckoutReport): Sheet[] {
  const t = r.totals; const $ = (c: number) => Math.round(c) / 100;
  return [{ name: "Online checkouts", rows: [[`${r.from} to ${r.to}`], ["Started", t.started], ["Paid online", t.paid], ["Abandoned", t.abandoned], ["Still in progress", t.inProgress], ["Completion %", t.completionPct ?? ""], ["Abandoned value", $(t.abandonedCents)], ["Paid some other way", $(t.recoveredCents)], ["Still unpaid", $(t.stillUnpaidCents)], [], ["Method", "Started", "Paid", "Abandoned", "Completion %", "Abandoned value"], ...r.byMethod.map((m) => [m.method, m.started, m.paid, m.abandoned, m.completionPct ?? "", $(m.abandonedCents)]), [], ["Month", "Started", "Paid", "Abandoned"], ...r.byMonth.map((m) => [m.month, m.started, m.paid, m.abandoned]), [], ...r.notes.map((n) => [n])] }];
}

export function reminderSheets(r: ReminderReport): Sheet[] {
  const t = r.totals; const $ = (c: number) => Math.round(c) / 100;
  return [{ name: "Overdue reminders", rows: [[`${r.from} to ${r.to}`], ["Reminded", t.reminded], ["Paid", t.paid], ["Paid within a week of the last reminder", t.paidWithinWeek], ["Still unpaid", t.stillUnpaid], ["Paid within a week %", t.weekPct ?? ""], ["Paid %", t.paidPct ?? ""], ["Recovered", $(t.recoveredCents)], ["Still owing", $(t.outstandingCents)], [], ["Last reminder", "Reminded", "Paid within a week", "Paid later", "Still unpaid", "Paid within a week %", "Still owing"], ...r.byStage.map((s) => [s.label, s.reminded, s.paidWithinWeek, s.paidLater, s.stillUnpaid, s.weekPct ?? "", $(s.outstandingCents)]), [], ["Each reminder", "Sent", "Paid within a week", "Still unpaid", "Paid in a week %"], ...r.perReminder.map((s) => [s.label, s.sent, s.paidWithinWeek, s.stillUnpaid, s.weekPct ?? ""]), [], ["Month", "Reminded", "Paid", "Paid %"], ...r.byMonth.map((m) => [m.month, m.reminded, m.paid, m.paidPct ?? ""]), [], ...r.notes.map((n) => [n])] }];
}

export function fineSheets(r: FinesReport): Sheet[] {
  const side = (s: FineSide): (string | number)[][] => [["Fines", s.total], ["Paid", s.paid], ["Waived", s.waived], ["Still open", s.open], ["Paid %", s.paidPct ?? ""], ["Average days to pay", s.avgDaysToPay ?? ""], ["Paid ($)", Math.round(s.paidCents) / 100], ["Still owing ($)", Math.round(s.openCents) / 100], [], ["Reminders sent", "Fines", "Paid", "Waived", "Open", "Paid %", "Still owing ($)"], ...s.byReminders.map((b) => [b.label, b.fines, b.paid, b.waived, b.open, b.paidPct ?? "", Math.round(b.openCents) / 100]), [], ["Each reminder", "Sent", "Paid within a week", "Still open", "Paid in a week %"], ...s.perReminder.map((x) => [`Reminder ${x.n}`, x.sent, x.paidWithinWeek, x.open, x.weekPct ?? ""])];
  return [{ name: "Fines you issued", rows: [[`${r.from} to ${r.to}`], ...side(r.issued), [], ...r.notes.map((n) => [n])] }, { name: "Fines you were billed", rows: [[`${r.from} to ${r.to}`], ...side(r.billed)] }];
}

export function reachSheets(r: ReachReport): Sheet[] {
  return [
    { name: "Delivery", rows: [[`${r.from} to ${r.to}`], ["Channel", "Delivered", "Failed", "Success %"], ...r.channels.map((c) => [c.channel, c.sent, c.failed, c.successPct ?? ""]), [], ["Category", "Delivered", "Failed", "Success %"], ...r.categories.map((c) => [c.category, c.sent, c.failed, c.successPct ?? ""]), [], ["Failure reason", "Count"], ...r.errors.map((e) => [e.error, e.count]), [], ...r.notes.map((n) => [n])] },
    { name: "In-app reads", rows: [["Notifications", r.inApp.total], ["Read", r.inApp.read], ["Read %", r.inApp.readPct ?? ""], ["Read within 2 days %", r.inApp.readWithin2DaysPct ?? ""], [], ["Type", "Sent", "Read %"], ...r.inApp.byType.map((t) => [t.type, t.total, t.readPct ?? ""])] },
  ];
}

export function assocMoneySheets(m: AssocMoneyReport): Sheet[] {
  const a = m.affiliation, u = m.umpires;
  return [
    { name: "Affiliation by club", rows: [[`${m.period.from} to ${m.period.to}`], ["Billed", d(a.billedCents)], ["Paid", d(a.paidCents)], ["Overdue", d(a.overdueCents)], ["Collected %", a.collectedPct ?? ""], [], ["Club", "Billed", "Paid", "Overdue", "Collected %"], ...a.byClub.map((c) => [c.name, d(c.billedCents), d(c.paidCents), d(c.overdueCents), c.collectedPct ?? ""]), [], ...m.notes.map((n) => [n])] },
    { name: "Income by source", rows: [["Source", "Amount", "Share %"], ...m.sources.map((x) => [x.label, d(x.cents), x.sharePct]), ["Total", d(m.totalIncomeCents)]] },
    { name: "Umpire cost", rows: [["Total", d(u.totalCents)], ["Paid", d(u.paidCents)], ["Not yet paid", d(u.unpaidCents)], ["Cost a game", u.perGameCents == null ? "" : d(u.perGameCents)], [], ["Competition", "Games", "Payment lines", "Total", "A game", "Paid", "Not yet paid"], ...u.byCompetition.map((r) => [r.name, r.games, r.lines, d(r.totalCents), r.perGameCents == null ? "" : d(r.perGameCents), d(r.paidCents), d(r.unpaidCents)])] },
  ];
}

export function officiatingSheets(o: OfficiatingCoverReport): Sheet[] {
  const w = o.workload;
  return [{ name: "Umpire cover", rows: [[`Assumes ${o.perGame} umpires a game`], ["Games", o.games], ["Fully covered", o.covered], ["Short of umpires", o.short], ["No umpire", o.noUmpire], ["Covered %", o.coveredPct ?? ""], ["Declined appointments", o.declined], [], [`Next ${o.upcomingDays} days`], ["Games", o.upcoming.games], ["No umpire", o.upcoming.noUmpire], ["Short", o.upcoming.short], ["Not all confirmed", o.upcoming.unconfirmed], [], ["Competition", "Games", "No umpire", "Short", "Declined", "Unconfirmed (next days)", "Covered %"], ...o.byCompetition.map((r) => [r.name, r.games, r.noUmpire, r.short, r.declined, r.unconfirmed, r.coveredPct ?? ""]), [], ["Registered umpires", w.registered], ["Used this season", w.used], ["Not used", w.unused], ["Average games", w.average ?? ""], ["Most games", w.max], ["Overloaded", w.overloaded], [], ["Games each", "Umpires"], ...w.buckets.map((b) => [b.label, b.umpires]), [], ["Qualification", "Appointments"], ...o.byTier.map((t) => [t.tier, t.slots]), [], ...o.notes.map((n) => [n])] }];
}

export function channelSheets(c: ChannelsReport): Sheet[] {
  return [{ name: "Registration channels", rows: [[`Season ${c.season}`], ["People registered", c.people], ["New to the organisation", c.newPeople], ["Returning", c.returningPeople], ["New %", c.newPct], [], ["Channel", "People", "Share %"], ...c.channels.map((x) => [x.label, x.people, x.sharePct]), [], ["Month", "This season", "Season before"], ...c.byMonth.map((m) => [m.month, m.thisSeason, m.lastSeason]), [], ["Weekday", "People", "Share %"], ...c.byWeekday.map((w) => [w.day, w.people, w.sharePct]), [], ["Dated registrations", c.timing.dated], ["Busiest month", c.timing.peakMonth ?? ""], ["Half registered by", c.timing.half ?? ""], ["Registered in the first week %", c.timing.firstWeekPct], [], ...c.notes.map((n) => [n])] }];
}

export function leavingSheets(l: LeavingReport): Sheet[] {
  return [{ name: "Who did not come back", rows: [[`Season ${l.season} against ${l.previousSeason}`], ["Registered last season", l.registeredBefore], ["Registered again", l.returned], ["Not back yet", l.lapsed], ["Not back %", l.lapsedPct], ["Only registered one season", l.oneSeasonOnly], ["Reason recorded", l.withReason], ["Reason recorded %", l.withReasonPct], [], ["Reason", "People", "Share %"], ...l.byReason.map((r) => [r.label, r.count, r.sharePct]), [], ["Age group", "Not back", "Of", "%"], ...l.byAge.map((a) => [a.ageGroup, a.lapsed, a.of, a.lapsedPct]), [], ["Gender", "Not back", "Of", "%"], ...l.byGender.map((g) => [g.gender, g.lapsed, g.of, g.lapsedPct]), [], ...l.notes.map((n) => [n])] }];
}

export function toCsv(rows: Cell[][]): string {
  return rows.map((r) => r.map((c) => csvCell(typeof c === "number" ? c : String(c ?? ""))).join(",")).join("\r\n") + "\r\n";
}

export function toWorkbook(sheets: Sheet[], title: string): Buffer {
  const wb = XLSX.utils.book_new();
  const cover = XLSX.utils.aoa_to_sheet([[title], [`Generated ${new Date().toISOString().slice(0, 10)}`], [], ["Sheets in this pack"], ...sheets.map((s) => [s.name])]);
  XLSX.utils.book_append_sheet(wb, cover, "Contents");
  const used = new Set(["Contents"]);
  for (const s of sheets) {
    let n = s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, "-"); let i = 2;
    while (used.has(n)) n = `${s.name.slice(0, 28)} ${i++}`;
    used.add(n);
    const ws = XLSX.utils.aoa_to_sheet(s.rows.map((r) => r.map((c) => (typeof c === "string" && /^[=+\-@]/.test(c) ? `'${c}` : c))));
    ws["!cols"] = [{ wch: 32 }, ...Array(20).fill({ wch: 16 })];
    XLSX.utils.book_append_sheet(wb, ws, n);
  }
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
}
