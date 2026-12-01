// lib/insights/assoc.ts
// Association-only reports built from fixtures, payments and umpire records: how healthy each competition is,
// where association money comes from and who owes it, and whether there are enough umpires. Pure functions.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;
const day = (s: unknown) => String(s ?? "").slice(0, 10);
const ms = (s: unknown) => { const t = Date.parse(String(s ?? "")); return Number.isNaN(t) ? null : t; };

// ── Competition health ─────────────────────────────────────────────────────────

export const LATE_APPROVAL_DAYS = 3;
export const BLOWOUT_MARGIN = 5;
export interface CompRow {
  id: string; name: string; fixtures: number; played: number; remaining: number; postponed: number; cancelled: number; forfeits: number; abandoned: number;
  unscheduled: number; overdue: number; awaitingApproval: number; lateApprovals: number;
  goalsPerGame: number | null; avgMargin: number | null; drawPct: number | null; blowoutPct: number | null; cardsPerGame: number | null; redCards: number;
  flags: string[];
}
export interface CompetitionReport { season: string; rows: CompRow[]; totals: CompRow; byRound: { round: number; played: number; postponed: number; forfeits: number }[]; notes: string[] }
export const COMP_FLAG_TEXT: Record<string, string> = { forfeits: "Forfeits at 5% or more", "poor-balance": "Average margin 3 goals or more", postponements: "Postponements at 10% or more", "late-results": "Results approved late", overdue: "Games past their date with no result", unscheduled: "Games with no date" };

const cardKinds = ["green_card", "yellow_card", "red_card"];

function rowFor(id: string, name: string, fx: Doc[], now: number): CompRow {
  const r: CompRow = { id, name, fixtures: fx.length, played: 0, remaining: 0, postponed: 0, cancelled: 0, forfeits: 0, abandoned: 0, unscheduled: 0, overdue: 0, awaitingApproval: 0, lateApprovals: 0, goalsPerGame: null, avgMargin: null, drawPct: null, blowoutPct: null, cardsPerGame: null, redCards: 0, flags: [] };
  let goals = 0, margin = 0, draws = 0, blow = 0, scored = 0, cards = 0, withEvents = 0;
  for (const f of fx) {
    const st = String(f.status ?? "scheduled");
    if (st === "cancelled") { r.cancelled++; continue; }
    if (st === "postponed") { r.postponed++; r.remaining++; continue; }
    if (f.resultStatus === "submitted") r.awaitingApproval++;
    const sub = ms(f.resultSubmittedAt), app = ms(f.resultApprovedAt);
    if (sub != null && (app != null ? app - sub : now - sub) > LATE_APPROVAL_DAYS * 86400000 && (app != null || f.resultStatus === "submitted")) r.lateApprovals++;
    if (st !== "completed") {
      r.remaining++;
      const t = ms(f.scheduledStart);
      if (t == null) r.unscheduled++; else if (t < now) r.overdue++;
      continue;
    }
    const res = (f.result ?? null) as Doc | null; if (!res) continue;
    const type = String(res.resultType ?? "normal");
    if (type === "abandoned") { r.abandoned++; continue; }
    r.played++;
    if (type === "forfeit") { r.forfeits++; continue; }
    const h = Number(res.homeScore ?? 0), a = Number(res.awayScore ?? 0);
    scored++; goals += h + a; margin += Math.abs(h - a); if (h === a) draws++; if (Math.abs(h - a) >= BLOWOUT_MARGIN) blow++;
    if (Array.isArray(f.matchEvents)) { withEvents++; for (const e of f.matchEvents as Doc[]) if (cardKinds.includes(String(e.kind))) { cards++; if (e.kind === "red_card") r.redCards++; } }
  }
  if (scored) { r.goalsPerGame = r1(goals / scored); r.avgMargin = r1(margin / scored); r.drawPct = pct(draws, scored); r.blowoutPct = pct(blow, scored); }
  if (withEvents) r.cardsPerGame = r1(cards / withEvents);
  const sched = r.fixtures - r.cancelled;
  if (r.played && pct(r.forfeits, r.played) >= 5) r.flags.push("forfeits");
  if (r.avgMargin != null && r.avgMargin >= 3 && scored >= 5) r.flags.push("poor-balance");
  if (sched && pct(r.postponed, sched) >= 10) r.flags.push("postponements");
  if (r.lateApprovals) r.flags.push("late-results");
  if (r.overdue) r.flags.push("overdue");
  if (r.unscheduled) r.flags.push("unscheduled");
  return r;
}

export function competitionReport(o: { fixtures: Doc[]; names: Map<string, string>; season: string; now?: Date }): CompetitionReport {
  const now = (o.now ?? new Date()).getTime();
  const by = new Map<string, Doc[]>();
  for (const f of o.fixtures) { const id = String(f.seasonCompetitionId ?? ""); (by.get(id) ?? by.set(id, []).get(id)!).push(f); }
  const rows = [...by].map(([id, fx]) => rowFor(id, o.names.get(id) ?? id, fx, now)).sort((a, b) => b.flags.length - a.flags.length || a.name.localeCompare(b.name));
  const rounds = new Map<number, { played: number; postponed: number; forfeits: number }>();
  for (const f of o.fixtures) {
    const rd = Number(f.round); if (!Number.isFinite(rd)) continue;
    const e = rounds.get(rd) ?? rounds.set(rd, { played: 0, postponed: 0, forfeits: 0 }).get(rd)!;
    if (f.status === "completed") { e.played++; if ((f.result as Doc | undefined)?.resultType === "forfeit") e.forfeits++; } else if (f.status === "postponed") e.postponed++;
  }
  return {
    season: o.season, rows, totals: rowFor("all", "All competitions", o.fixtures, now),
    byRound: [...rounds].map(([round, v]) => ({ round, ...v })).sort((a, b) => a.round - b.round),
    notes: [`Late means a result sat for more than ${LATE_APPROVAL_DAYS} days between being entered and approved, or is still waiting.`, `A blowout is a margin of ${BLOWOUT_MARGIN} goals or more. Forfeits and abandoned games are left out of scoring figures.`, "Cards come from the match events entered for each game."],
  };
}

// ── Association money ──────────────────────────────────────────────────────────

export interface ClubOwed { clubId: string; name: string; billedCents: number; paidCents: number; overdueCents: number; collectedPct: number | null }
export interface SourceRow { label: string; cents: number; sharePct: number }
export interface UmpireCostRow { name: string; games: number; lines: number; totalCents: number; perGameCents: number | null; paidCents: number; unpaidCents: number }
export interface AssocMoneyReport {
  period: { from: string; to: string };
  affiliation: { billedCents: number; paidCents: number; overdueCents: number; collectedPct: number | null; byClub: ClubOwed[] };
  sources: SourceRow[]; totalIncomeCents: number; biggestSourcePct: number;
  umpires: { totalCents: number; paidCents: number; unpaidCents: number; perGameCents: number | null; games: number; byCompetition: UmpireCostRow[] };
  notes: string[];
}
const LAYER_LABEL: Record<string, string> = { association: "Association fees", levy: "Levies", competition: "Competition fees", tournament: "Tournament fees", insurance: "Insurance", club: "Club fees (collected through the system)", other: "Other fees" };

/** Money owed to the association: only association-layer and levy lines count as affiliation. */
export function assocMoneyReport(o: {
  payments: Doc[]; clubOf: (p: Doc) => string; clubNames: Map<string, string>; today: string; dueDateOf: (p: Doc) => string;
  shopCents: number; manualIncome: { label: string; cents: number }[];
  lines: Doc[]; fixturesWithUmpires: Map<string, number>; compNames: Map<string, string>; from: string; to: string;
}): AssocMoneyReport {
  const byClub = new Map<string, ClubOwed>();
  const layers = new Map<string, number>();
  const cents = (x: unknown) => Math.round(Number(x ?? 0) * 100);
  for (const p of o.payments) {
    if (p.status !== "paid" && p.status !== "pending") continue;
    const items = ((p.lineItems as Doc[] | undefined) ?? []).filter((l) => !l.discount);
    const owed = items.filter((l) => l.type === "association" || l.type === "levy").reduce((s, l) => s + cents(l.amount), 0);
    if (p.status === "paid") for (const l of items) { const k = String(l.type ?? "other"); layers.set(k, (layers.get(k) ?? 0) + cents(l.amount)); }
    if (owed <= 0) continue;
    const id = o.clubOf(p) || "unknown";
    const e = byClub.get(id) ?? byClub.set(id, { clubId: id, name: o.clubNames.get(id) ?? id, billedCents: 0, paidCents: 0, overdueCents: 0, collectedPct: null }).get(id)!;
    e.billedCents += owed;
    if (p.status === "paid") e.paidCents += owed; else if (o.dueDateOf(p) < o.today) e.overdueCents += owed;
  }
  const clubs = [...byClub.values()].map((c) => ({ ...c, collectedPct: c.billedCents ? pct(c.paidCents, c.billedCents) : null })).sort((a, b) => b.overdueCents - a.overdueCents || a.name.localeCompare(b.name));
  const sum = (k: "billedCents" | "paidCents" | "overdueCents") => clubs.reduce((s, c) => s + c[k], 0);

  const src: { label: string; cents: number }[] = [...layers].map(([k, c]) => ({ label: LAYER_LABEL[k] ?? k, cents: c })).concat(o.shopCents ? [{ label: "Shop and tickets", cents: o.shopCents }] : [], o.manualIncome).filter((s) => s.cents > 0);
  const total = src.reduce((s, x) => s + x.cents, 0);
  const sources = src.sort((a, b) => b.cents - a.cents).map((s) => ({ ...s, sharePct: pct(s.cents, total) }));

  const byComp = new Map<string, { lines: number; total: number; paid: number; unpaid: number; fx: Set<string> }>();
  for (const l of o.lines) {
    const id = String(l.seasonCompetitionId ?? "");
    const e = byComp.get(id) ?? byComp.set(id, { lines: 0, total: 0, paid: 0, unpaid: 0, fx: new Set() }).get(id)!;
    const c = Number(l.amountCents ?? 0); e.lines++; e.total += c; if (l.status === "paid") e.paid += c; else e.unpaid += c; e.fx.add(String(l.fixtureId ?? ""));
  }
  const rows: UmpireCostRow[] = [...byComp].map(([id, e]) => ({ name: o.compNames.get(id) ?? id, games: e.fx.size, lines: e.lines, totalCents: e.total, perGameCents: e.fx.size ? Math.round(e.total / e.fx.size) : null, paidCents: e.paid, unpaidCents: e.unpaid })).sort((a, b) => b.totalCents - a.totalCents);
  const tot = rows.reduce((s, r) => s + r.totalCents, 0), games = rows.reduce((s, r) => s + r.games, 0);
  return {
    period: { from: o.from, to: o.to },
    affiliation: { billedCents: sum("billedCents"), paidCents: sum("paidCents"), overdueCents: sum("overdueCents"), collectedPct: sum("billedCents") ? pct(sum("paidCents"), sum("billedCents")) : null, byClub: clubs },
    sources, totalIncomeCents: total, biggestSourcePct: sources[0]?.sharePct ?? 0,
    umpires: { totalCents: tot, paidCents: rows.reduce((s, r) => s + r.paidCents, 0), unpaidCents: rows.reduce((s, r) => s + r.unpaidCents, 0), perGameCents: games ? Math.round(tot / games) : null, games, byCompetition: rows },
    notes: ["Affiliation is the association-fee and levy lines on registrations, by the club the member registered with. Overdue is unpaid past its due date.", "Income by source adds fees paid, shop sales and income entered in the books. Fees paid are those collected in the period.", "Umpire cost is the payment lines raised for the period, whether or not paid."],
  };
}

// ── Officiating cover ──────────────────────────────────────────────────────────

export interface CoverRow { name: string; games: number; noUmpire: number; short: number; declined: number; unconfirmed: number; coveredPct: number | null }
export interface OfficiatingCoverReport {
  perGame: number; upcomingDays: number;
  games: number; covered: number; noUmpire: number; short: number; coveredPct: number | null;
  upcoming: { games: number; noUmpire: number; short: number; unconfirmed: number };
  declined: number; byCompetition: CoverRow[];
  workload: { registered: number; used: number; unused: number; average: number | null; max: number; buckets: { label: string; umpires: number }[]; overloaded: number };
  byTier: { tier: string; slots: number }[];
  notes: string[];
}
export const OVERLOAD_GAMES = 25;

export function officiatingCover(o: { fixtures: Doc[]; names: Map<string, string>; registered: number; perGame: number; today: string; upcomingDays?: number }): OfficiatingCoverReport {
  const days = o.upcomingDays ?? 14;
  const end = new Date(Date.parse(`${o.today}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
  const live = (f: Doc) => f.status !== "cancelled" && f.status !== "postponed";
  const slotsOf = (f: Doc) => ((f.umpires as Doc[] | undefined) ?? []).filter((u) => u?.umpireId && !u.isStandby);
  const have = (f: Doc) => slotsOf(f).filter((u) => u.allocationStatus !== "declined");
  const per = new Map<string, number>(); const tiers = new Map<string, number>();
  const comp = new Map<string, CoverRow>();
  let games = 0, covered = 0, none = 0, short = 0, declined = 0;
  const up = { games: 0, noUmpire: 0, short: 0, unconfirmed: 0 };
  for (const f of o.fixtures) {
    if (!live(f)) continue;
    const h = have(f), n = h.length;
    games++; declined += slotsOf(f).filter((u) => u.allocationStatus === "declined").length;
    const row = comp.get(String(f.seasonCompetitionId ?? "")) ?? comp.set(String(f.seasonCompetitionId ?? ""), { name: o.names.get(String(f.seasonCompetitionId ?? "")) ?? String(f.seasonCompetitionId ?? ""), games: 0, noUmpire: 0, short: 0, declined: 0, unconfirmed: 0, coveredPct: null }).get(String(f.seasonCompetitionId ?? ""))!;
    row.games++;
    if (n === 0) { none++; row.noUmpire++; } else if (n < o.perGame) { short++; row.short++; } else covered++;
    row.declined += slotsOf(f).filter((u) => u.allocationStatus === "declined").length;
    for (const u of h) { const id = String(u.umpireId); per.set(id, (per.get(id) ?? 0) + 1); const t = String(u.qualificationTier ?? "Not recorded"); tiers.set(t, (tiers.get(t) ?? 0) + 1); }
    const d = day(f.scheduledStart);
    if (d && d >= o.today && d <= end) {
      up.games++; if (n === 0) up.noUmpire++; else if (n < o.perGame) up.short++;
      const un = h.filter((u) => u.allocationStatus !== "accepted").length; if (un) { up.unconfirmed++; row.unconfirmed++; }
    }
  }
  const counts = [...per.values()];
  const bucket = (lo: number, hi: number) => counts.filter((c) => c >= lo && c <= hi).length;
  return {
    perGame: o.perGame, upcomingDays: days, games, covered, noUmpire: none, short, coveredPct: games ? pct(covered, games) : null, upcoming: up, declined,
    byCompetition: [...comp.values()].map((r) => ({ ...r, coveredPct: r.games ? pct(r.games - r.noUmpire - r.short, r.games) : null })).sort((a, b) => b.noUmpire + b.short - (a.noUmpire + a.short) || a.name.localeCompare(b.name)),
    workload: { registered: o.registered, used: per.size, unused: Math.max(0, o.registered - per.size), average: counts.length ? r1(counts.reduce((a, b) => a + b, 0) / counts.length) : null, max: Math.max(0, ...counts), buckets: [{ label: "1 to 5 games", umpires: bucket(1, 5) }, { label: "6 to 10", umpires: bucket(6, 10) }, { label: "11 to 20", umpires: bucket(11, 20) }, { label: "21 or more", umpires: bucket(21, 9999) }], overloaded: counts.filter((c) => c >= OVERLOAD_GAMES).length },
    byTier: [...tiers].map(([tier, slots]) => ({ tier, slots })).sort((a, b) => b.slots - a.slots),
    notes: [`Cover assumes ${o.perGame} umpires a game. Declined appointments don't count as cover; standby slots are left out.`, `Overloaded means ${OVERLOAD_GAMES} or more games in the season. Umpires are not named here.`, "Cancelled and postponed games are not counted."],
  };
}
