// lib/draft/rules.ts
// Player draft for association competitions. Pure: the routes load the data, this decides.
//
// Who must be drafted: a player new to the association who wants to play in the top two divisions. Everyone else
// (established players, family of a player at a club, hardship exemptions) is not drafted, but a drafted or contracted
// player can only play the top two divisions for the club that holds them.

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const DEFAULTS = {
  tiersCovered: 2,
  closesWeeksBeforeSeason: 8,
  contractSeasons: 3,
  rounds: 1,
  lotteryClubs: 4,
  lotteryPicks: 2,
  lotteryWeights: [40, 30, 20, 10],
  pickClockSeconds: 180,
  maxPicksPerClub: 3,
  declineDays: 7,
  underAge: 15,
  lowerArrivalBarSeasons: 3,
} as const;

export interface DraftSettings {
  enabled: boolean;
  tiersCovered: number;
  closesWeeksBeforeSeason: number;
  contractSeasons: number;
  rounds: number;
  lotteryClubs: number;
  lotteryPicks: number;
  lotteryWeights: number[];
  pickClockSeconds: number;
  maxPicksPerClub: number;
  declineDays: number;
  /** Players first registered in this association from this season are covered; earlier ones are grandfathered. */
  startSeason: number;
}

export function cleanSettings(raw: Doc | null | undefined): DraftSettings {
  const n = (v: unknown, d: number, lo: number, hi: number) => { const x = Math.floor(Number(v)); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };
  const w = Array.isArray(raw?.lotteryWeights) ? (raw!.lotteryWeights as unknown[]).map(Number).filter((x) => Number.isFinite(x) && x > 0).slice(0, 12) : [];
  return {
    enabled: Boolean(raw?.enabled),
    tiersCovered: n(raw?.tiersCovered, DEFAULTS.tiersCovered, 1, 6),
    closesWeeksBeforeSeason: n(raw?.closesWeeksBeforeSeason, DEFAULTS.closesWeeksBeforeSeason, 1, 26),
    contractSeasons: n(raw?.contractSeasons, DEFAULTS.contractSeasons, 1, 10),
    rounds: n(raw?.rounds, DEFAULTS.rounds, 1, 10),
    lotteryClubs: n(raw?.lotteryClubs, DEFAULTS.lotteryClubs, 0, 12),
    lotteryPicks: n(raw?.lotteryPicks, DEFAULTS.lotteryPicks, 0, 12),
    lotteryWeights: w.length ? w : [...DEFAULTS.lotteryWeights],
    pickClockSeconds: n(raw?.pickClockSeconds, DEFAULTS.pickClockSeconds, 30, 3600),
    maxPicksPerClub: n(raw?.maxPicksPerClub, DEFAULTS.maxPicksPerClub, 1, 50),
    declineDays: n(raw?.declineDays, DEFAULTS.declineDays, 1, 60),
    startSeason: n(raw?.startSeason, new Date().getFullYear(), 2000, 2100),
  };
}

// ── Dates ──────────────────────────────────────────────────────────────────────────────────────────────────────────

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const day = (s: string) => Date.parse(`${s.slice(0, 10)}T00:00:00Z`);

export interface DraftWindow { opens: string; closes: string; draftDate: string }

/** Opens the day after the season ends; closes (and the draft is held) the set number of weeks before the next season starts. */
export function windowFor(seasonEnd: string, nextSeasonStart: string, weeks: number = DEFAULTS.closesWeeksBeforeSeason): { window: DraftWindow | null; problem?: string } {
  if (!/^\d{4}-\d{2}-\d{2}/.test(seasonEnd) || !/^\d{4}-\d{2}-\d{2}/.test(nextSeasonStart)) return { window: null, problem: "Give the date this season ends and the date the next one starts" };
  const opens = day(seasonEnd) + DAY;
  const closes = day(nextSeasonStart) - weeks * 7 * DAY;
  if (closes < opens) return { window: null, problem: `The next season starts less than ${weeks} weeks after this one ends, so there is no window` };
  return { window: { opens: iso(opens), closes: iso(closes), draftDate: iso(closes) } };
}

export type WindowState = "before" | "open" | "closed";
/** Entries are open from the first day through the draft date; after that they are late arrivals. */
export function windowState(now: Date | string, w: DraftWindow): WindowState {
  const t = typeof now === "string" ? day(now) : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  if (t < day(w.opens)) return "before";
  return t <= day(w.closes) ? "open" : "closed";
}

// ── Who must be drafted ────────────────────────────────────────────────────────────────────────────────────────────

export interface Relative { memberId: string; relation: "parent" | "child" | "sibling"; clubId: string | null; playsTopTwo: boolean }

/**
 * Family exemption: a parent, child or sibling already at a club (playing, or contracted there) lets the player join
 * that club without the draft. Returns the clubs they may join this way.
 */
export function familyClubs(relatives: Relative[]): string[] {
  return [...new Set(relatives.filter((r) => r.clubId && ["parent", "child", "sibling"].includes(r.relation)).map((r) => String(r.clubId)))];
}

export interface Contract { contractId: string; memberId: string; clubId: string; associationId: string; draftId?: string; seasonsRequired: number; seasonsPlayed: string[]; status: "active" | "completed" | "released"; startedSeason: string }

export const seasonsLeft = (c: Pick<Contract, "seasonsRequired" | "seasonsPlayed">) => Math.max(0, c.seasonsRequired - new Set(c.seasonsPlayed).size);

/**
 * Counts a season the player actually played for the club. Time away from the association adds nothing, and the
 * contract holds when they return. It completes once the required seasons are played. Released or completed
 * contracts are left alone.
 */
export function recordSeasonPlayed(c: Contract, season: string): Contract {
  if (c.status !== "active") return c;
  const played = [...new Set([...c.seasonsPlayed, season])];
  return { ...c, seasonsPlayed: played, status: played.length >= c.seasonsRequired ? "completed" : "active" };
}

/** The club lets the player go. They go back into the next draft. */
export function releaseContract(c: Contract): { contract: Contract; reenters: boolean } {
  return c.status === "active" ? { contract: { ...c, status: "released" }, reenters: true } : { contract: c, reenters: false };
}

export type Code = "OK" | "NEW_LOWER_BAR" | "MUST_DRAFT" | "CONTRACTED_ELSEWHERE" | "DRAFTED_ELSEWHERE" | "ENTERED_NOT_DRAFTED" | "SAT_OUT";
export interface Eligibility { ok: boolean; code: Code; reason?: string }

export type Arrival = "established" | "new" | "barred_lower";

/**
 * Where a player stands with the draft.
 *  - established: registered here before the draft began, or has served a full contract, or has outlasted the lower-division bar
 *  - new: has to be drafted to play the top divisions
 *  - barred_lower: arrived and didn't nominate for the top divisions, so is ineligible for them for the bar's seasons from arrival
 * Anyone who has nominated (and so been drafted, passed over or released) stays "new" until they are drafted.
 */
export function arrivalStatus(i: { firstSeason: number | null; startSeason: number; season: number; everNominated: boolean; completedContract: boolean }, barSeasons: number = DEFAULTS.lowerArrivalBarSeasons): { status: Arrival; barUntil?: number } {
  if (i.completedContract) return { status: "established" };
  if (i.firstSeason === null) return { status: "new" };
  if (i.firstSeason < i.startSeason) return { status: "established" };
  if (i.everNominated) return { status: "new" };
  if (i.season <= i.firstSeason) return { status: "new" };
  if (i.season < i.firstSeason + barSeasons) return { status: "barred_lower", barUntil: i.firstSeason + barSeasons };
  return { status: "established" };
}

/** Under-15s don't go through the draft. Age is taken on 1 January of the season. */
export function underAge(dob: string | undefined, season: number, limit: number = DEFAULTS.underAge): boolean {
  const a = ageOn(dob, new Date(Date.UTC(season, 0, 1)));
  return a !== null && a < limit;
}

export interface EligibilityInput {
  tier: number;                 // 1 = top division. Null/0 for unknown → not covered.
  tiersCovered: number;
  clubId: string;
  arrival: Arrival;
  barUntil?: number | null;            // first season a lower-division arrival may play the top divisions
  underFifteen?: boolean;
  activeContractClubId?: string | null;
  draftedClubId?: string | null;      // drafted by this club in the current cycle
  enteredDraft?: boolean;             // in the pool and not yet picked
  declinedThisSeason?: boolean;
  familyClubIds?: string[];
  exemptClubIds?: string[] | "any";   // granted hardship exemption
}

/** May this player be placed in a division of this tier for this club? */
export function topTwoEligibility(i: EligibilityInput): Eligibility {
  if (!i.tier || i.tier > i.tiersCovered) return { ok: true, code: "OK" };
  if (i.activeContractClubId) {
    return i.activeContractClubId === i.clubId ? { ok: true, code: "OK" } : { ok: false, code: "CONTRACTED_ELSEWHERE", reason: "This player is contracted to another club in the association" };
  }
  if (i.declinedThisSeason) return { ok: false, code: "SAT_OUT", reason: "This player declined their draft pick and sits out the top divisions this season" };
  if (i.draftedClubId) return i.draftedClubId === i.clubId ? { ok: true, code: "OK" } : { ok: false, code: "DRAFTED_ELSEWHERE", reason: "This player was drafted by another club" };
  if ((i.familyClubIds ?? []).includes(i.clubId)) return { ok: true, code: "OK" };
  if (i.exemptClubIds === "any" || (i.exemptClubIds ?? []).includes(i.clubId)) return { ok: true, code: "OK" };
  if (i.underFifteen) return { ok: true, code: "OK" };
  if (i.arrival === "barred_lower") return { ok: false, code: "NEW_LOWER_BAR", reason: `This player joined in a lower division, so can't play the top divisions until the ${i.barUntil ?? "later"} season` };
  if (i.arrival === "established") return { ok: true, code: "OK" };
  if (i.enteredDraft) return { ok: false, code: "ENTERED_NOT_DRAFTED", reason: "This player is in the draft and has not been picked yet" };
  return { ok: false, code: "MUST_DRAFT", reason: "New players must go through the draft before playing in the top divisions" };
}

// ── Ranking ────────────────────────────────────────────────────────────────────────────────────────────────────────

export const CRITERIA = [
  { key: "skill", label: "Skill", weight: 0.6 },
  { key: "history", label: "Playing history and level", weight: 0.3 },
  { key: "other", label: "Other (fitness, availability, coachability)", weight: 0.1 },
] as const;

export interface Score { scorerId: string; skill: number; history: number; other: number; scorerClubIds?: string[] }
export const MIN_SCORERS = 2;

const clamp10 = (n: unknown) => Math.min(10, Math.max(0, Number.isFinite(Number(n)) ? Number(n) : 0));

export function cleanScore(raw: Doc): Pick<Score, "skill" | "history" | "other"> {
  return { skill: clamp10(raw.skill), history: clamp10(raw.history), other: clamp10(raw.other) };
}

/** A panel member who belongs to a club the player last played for, or is the player's relative, can't score them. */
export const hasConflict = (s: Pick<Score, "scorerId" | "scorerClubIds">, playerClubIds: string[], relativeIds: string[] = []): boolean =>
  relativeIds.includes(s.scorerId) || (s.scorerClubIds ?? []).some((c) => playerClubIds.includes(c));

/** The panel's mean score out of 10, ignoring conflicted scorers. Null until enough independent scorers have scored. */
export function panelScore(scores: Score[], playerClubIds: string[] = [], relativeIds: string[] = []): number | null {
  const ok = scores.filter((s) => !hasConflict(s, playerClubIds, relativeIds));
  if (ok.length < MIN_SCORERS) return null;
  const per = ok.map((s) => s.skill * CRITERIA[0].weight + s.history * CRITERIA[1].weight + s.other * CRITERIA[2].weight);
  return Math.round((per.reduce((a, b) => a + b, 0) / per.length) * 100) / 100;
}

export interface Rankable { memberId: string; score: number | null; enteredAt: string; tier?: number }
/**
 * Every player gets a place: 1 to N among the players nominating for the same division (tier). Best score first,
 * unscored players after the scored ones, ties to whoever entered first. 30 new players in division 1 are ranked 1 to 30.
 */
export function rankEntries<T extends Rankable>(entries: T[]): (T & { rank: number })[] {
  const out: (T & { rank: number })[] = [];
  const tiers = [...new Set(entries.map((e) => e.tier ?? 1))].sort((a, b) => a - b);
  for (const t of tiers) {
    const group = entries.filter((e) => (e.tier ?? 1) === t);
    [...group].sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.enteredAt.localeCompare(b.enteredAt) || a.memberId.localeCompare(b.memberId)).forEach((e, i) => out.push({ ...e, rank: i + 1 }));
  }
  return out;
}

// ── Order and lottery ──────────────────────────────────────────────────────────────────────────────────────────────

/** Small seeded generator so a lottery can be re-run and checked from its stored seed. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Clubs from the worst finish to the best. Each club counts by its best team: a higher division always beats a lower one,
 * and within a division the better ladder position wins. So a club with only a second-division side picks ahead of
 * clubs whose teams play in the top division. The association can reorder this before the draw.
 */
export function worstFirstClubs(rows: { clubId: string; tier: number; pos: number }[]): string[] {
  const best = new Map<string, { tier: number; pos: number }>();
  for (const r of rows) {
    const b = best.get(r.clubId);
    if (!b || r.tier < b.tier || (r.tier === b.tier && r.pos < b.pos)) best.set(r.clubId, { tier: r.tier, pos: r.pos });
  }
  return [...best.entries()].sort((a, b) => a[1].tier - b[1].tier || a[1].pos - b[1].pos || a[0].localeCompare(b[0])).map(([c]) => c).reverse();
}

export interface OrderResult { order: string[]; lottery: { clubs: string[]; weights: number[]; drawn: string[]; seed: number } | null }

/**
 * Pick order for the first round. `worstFirst` is the clubs, worst finish first. The bottom `lotteryClubs` take part in a
 * weighted draw for the first `lotteryPicks` picks (worst finish has the most tickets); everyone else follows in
 * reverse-ladder order, so a club can fall only as far as the draw sends it.
 */
export function buildOrder(worstFirst: string[], s: Pick<DraftSettings, "lotteryClubs" | "lotteryPicks" | "lotteryWeights">, seed: number): OrderResult {
  const clubs = [...new Set(worstFirst)];
  const n = Math.min(s.lotteryClubs, clubs.length);
  const picks = Math.min(s.lotteryPicks, n);
  if (n < 2 || picks < 1) return { order: clubs, lottery: null };
  const pool = clubs.slice(0, n);
  const weights = pool.map((_, i) => s.lotteryWeights[Math.min(i, s.lotteryWeights.length - 1)]);
  const rnd = seededRandom(seed);
  const left = pool.map((c, i) => ({ c, w: weights[i] }));
  const drawn: string[] = [];
  for (let p = 0; p < picks; p++) {
    const total = left.reduce((a, x) => a + x.w, 0);
    let r = rnd() * total;
    let idx = left.findIndex((x) => (r -= x.w) < 0);
    if (idx < 0) idx = left.length - 1;
    drawn.push(left[idx].c);
    left.splice(idx, 1);
  }
  const rest = pool.filter((c) => !drawn.includes(c));
  return { order: [...drawn, ...rest, ...clubs.slice(n)], lottery: { clubs: pool, weights, drawn, seed } };
}

export interface DraftPick { pickNo: number; round: number; ownerClubId: string; originalClubId: string; memberId?: string | null; madeAt?: string; passed?: boolean }

/** Every pick for every round, in the same order each round. */
export function buildPicks(order: string[], rounds: number): DraftPick[] {
  const out: DraftPick[] = [];
  for (let r = 1; r <= rounds; r++) order.forEach((c, i) => out.push({ pickNo: (r - 1) * order.length + i + 1, round: r, ownerClubId: c, originalClubId: c, memberId: null }));
  return out;
}

/**
 * The pick on the clock: the lowest pick not yet made or passed. Once those run out, passed picks come back in order.
 */
export function onTheClock(picks: DraftPick[]): DraftPick | null {
  const open = picks.filter((p) => !p.memberId);
  return open.find((p) => !p.passed) ?? open[0] ?? null;
}

export function validatePick(picks: DraftPick[], pickNo: number, clubId: string, maxPicksPerClub: number): string | null {
  const clock = onTheClock(picks);
  if (!clock) return "The draft is complete";
  if (clock.pickNo !== pickNo) return `Pick ${clock.pickNo} is on the clock`;
  if (clock.ownerClubId !== clubId) return "This pick belongs to another club";
  if (picks.filter((p) => p.memberId && p.ownerClubId === clubId).length >= maxPicksPerClub) return `A club can make at most ${maxPicksPerClub} picks`;
  return null;
}

// ── Trades ─────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface Trade { tradeId: string; fromClubId: string; toClubId: string; fromGives: number[]; toGives: number[]; status: "proposed" | "accepted" | "approved" | "rejected" | "cancelled"; note?: string }

/** Both clubs must hold what they give, nothing may already be used, and no cash can be part of it. */
export function validateTrade(t: Pick<Trade, "fromClubId" | "toClubId" | "fromGives" | "toGives">, picks: DraftPick[], drafting: "before" | "live" | "complete"): string | null {
  if (drafting !== "before") return "Trades close when the draft starts";
  if (t.fromClubId === t.toClubId) return "A club can't trade with itself";
  if (!t.fromGives.length && !t.toGives.length) return "Choose at least one pick";
  const by = new Map(picks.map((p) => [p.pickNo, p]));
  for (const [list, owner] of [[t.fromGives, t.fromClubId], [t.toGives, t.toClubId]] as const) {
    for (const no of list) {
      const p = by.get(no);
      if (!p) return `Pick ${no} doesn't exist`;
      if (p.memberId) return `Pick ${no} has been used`;
      if (p.ownerClubId !== owner) return `Pick ${no} isn't held by that club`;
    }
  }
  return null;
}

export function applyTrade(picks: DraftPick[], t: Pick<Trade, "fromClubId" | "toClubId" | "fromGives" | "toGives">): DraftPick[] {
  return picks.map((p) => (t.fromGives.includes(p.pickNo) ? { ...p, ownerClubId: t.toClubId } : t.toGives.includes(p.pickNo) ? { ...p, ownerClubId: t.fromClubId } : p));
}

// ── Entry ──────────────────────────────────────────────────────────────────────────────────────────────────────────

export function ageOn(dob: string | undefined, on: Date): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const b = new Date(`${dob.slice(0, 10)}T00:00:00Z`);
  let a = on.getUTCFullYear() - b.getUTCFullYear();
  const m = on.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && on.getUTCDate() < b.getUTCDate())) a--;
  return a;
}

/** Under-18s are entered by a parent or guardian (or an administrator on their behalf), not by themselves. */
export function mayEnter(by: { isSelf: boolean; isGuardian: boolean; isAdmin: boolean }, age: number | null): string | null {
  if (by.isAdmin || by.isGuardian) return null;
  if (!by.isSelf) return "Only the player, a parent or guardian, or an administrator can enter a player";
  return age !== null && age < 18 ? "A parent or guardian needs to enter players under 18" : null;
}

/** A player picked by a club may decline within the allowed days; it sits them out of the top divisions this season. */
export function declineOpen(pickedAt: string, now: Date, days: number): boolean {
  return now.getTime() - Date.parse(pickedAt) <= days * DAY;
}

/** Entries made after the window closes join the supplementary list and are offered to clubs one at a time. */
export function isLate(state: WindowState): boolean { return state === "closed"; }

/**
 * The club to offer a late arrival to: the draft order, rotating from `cursor` (where the last accepted offer left off),
 * skipping clubs that have already passed on this player. Null when every club has passed.
 */
export function nextOffer(order: string[], cursor: number, passedBy: string[] = []): string | null {
  if (!order.length) return null;
  for (let i = 0; i < order.length; i++) {
    const c = order[(cursor + i) % order.length];
    if (!passedBy.includes(c)) return c;
  }
  return null;
}
