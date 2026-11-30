// lib/tournaments/formatPlanner.ts
// Tournament format planner: from the number of teams, which pool/division layouts work, and where each team goes.
// It suggests; an administrator picks and can move any team. Finals after pools are designed by hand each time.
// Pure: no database.

export interface FormatOption {
  id: string; label: string; divisions: number; poolsPerDivision: number;
  /** Pool sizes by division, e.g. [[6, 6]] for one division of two pools of six. */
  poolSizes: number[][];
  gamesPerTeam: { min: number; max: number }; totalPoolGames: number; poolRounds: number; warnings: string[];
}

export const MIN_POOL = 3, MAX_POOL = 10;
const split = (n: number, parts: number): number[] => Array.from({ length: parts }, (_, i) => Math.floor(n / parts) + (i < n % parts ? 1 : 0));
const rounds = (s: number) => (s % 2 === 0 ? s - 1 : s);

/** Layouts that give every pool between 3 and 10 teams, best first. Pools in one pool phase play single round-robin. */
export function suggestFormats(teamCount: number): FormatOption[] {
  if (!Number.isInteger(teamCount) || teamCount < MIN_POOL) return [];
  const out: FormatOption[] = [];
  for (let d = 1; d <= 4; d++) {
    for (let p = 1; p <= 8; p++) {
      const divSizes = split(teamCount, d);
      const poolSizes = divSizes.map((n) => split(n, p));
      const all = poolSizes.flat();
      if (Math.min(...all) < MIN_POOL || Math.max(...all) > MAX_POOL) continue;
      const warnings: string[] = [];
      if (new Set(all).size > 1) warnings.push("Pools are not all the same size, so some teams play more games than others.");
      if (d > 1 && new Set(divSizes).size > 1) warnings.push("Divisions are not the same size.");
      out.push({
        id: `d${d}p${p}`,
        label: d === 1 ? (p === 1 ? `One pool of ${all[0]}` : `${p} pools of ${[...new Set(all)].join(" or ")}`)
          : `${d} divisions${p === 1 ? ", one pool each" : `, ${p} pools each`} (${[...new Set(all)].join(" or ")} per pool)`,
        divisions: d, poolsPerDivision: p, poolSizes,
        gamesPerTeam: { min: Math.min(...all) - 1, max: Math.max(...all) - 1 },
        totalPoolGames: all.reduce((a, s) => a + (s * (s - 1)) / 2, 0), poolRounds: Math.max(...all.map(rounds)), warnings,
      });
    }
  }
  // Fewer divisions first, then pools closest to five teams, then fewer rounds.
  const near5 = (o: FormatOption) => Math.abs(o.poolSizes.flat().reduce((a, s) => a + s, 0) / o.poolSizes.flat().length - 5);
  return out.sort((a, b) => a.divisions - b.divisions || near5(a) - near5(b) || a.poolRounds - b.poolRounds);
}

export interface PlanEntry { entryId: string; canonicalId: string; name: string }
/**
 * Seeding order, best first: teams with a prior-year placing in placing order, then new teams in the order they entered.
 * New teams land last, so with divisions they fall into the lowest division. `newEntryIds` lets the screen mark them.
 */
export function seedOrder(entries: PlanEntry[], priorPlacings: Record<string, number> | null | undefined): { order: string[]; newEntryIds: string[] } {
  const placed = entries.filter((e) => priorPlacings && Number.isFinite(priorPlacings[e.canonicalId]));
  const fresh = entries.filter((e) => !placed.includes(e));
  placed.sort((a, b) => (priorPlacings as Record<string, number>)[a.canonicalId] - (priorPlacings as Record<string, number>)[b.canonicalId] || a.name.localeCompare(b.name));
  return { order: [...placed, ...fresh].map((e) => e.entryId), newEntryIds: priorPlacings ? fresh.map((e) => e.entryId) : [] };
}

export interface Placement { divisions: { divisionId: string; label: string; pools: { poolId: string; label: string; entryIds: string[] }[] }[] }
const snake = (ids: string[], pools: number): string[][] => {
  const out: string[][] = Array.from({ length: pools }, () => []);
  let i = 0, dir = 1;
  for (const id of ids) {
    out[i].push(id);
    if (pools === 1) continue;
    if (dir === 1 && i === pools - 1) dir = -1; else if (dir === -1 && i === 0) dir = 1; else i += dir;
  }
  return out;
};
const poolName = (i: number) => ({ id: i < 26 ? `pool-${String.fromCharCode(97 + i)}` : `pool-${i}`, label: i < 26 ? `Pool ${String.fromCharCode(65 + i)}` : `Pool ${i + 1}` });

/** Seeded placement: divisions take consecutive blocks of the seeding order, and each division snakes into its pools. */
export function placeTeams(order: string[], option: Pick<FormatOption, "poolSizes">): Placement {
  let at = 0;
  return {
    divisions: option.poolSizes.map((sizes, d) => {
      const size = sizes.reduce((a, s) => a + s, 0);
      const block = order.slice(at, at + size); at += size;
      const divisionId = option.poolSizes.length === 1 ? "main" : `div-${d + 1}`;
      return { divisionId, label: option.poolSizes.length === 1 ? "Tournament" : `Division ${d + 1}`, pools: snake(block, sizes.length).map((ids, i) => ({ poolId: `d-${divisionId}-${poolName(i).id}`, label: poolName(i).label, entryIds: ids })) };
    }),
  };
}

/** Checks an adjusted placement: every active entry exactly once, and no pool too small or large. */
export function validatePlacement(p: Placement, activeEntryIds: string[]): string | null {
  const seen = new Map<string, number>();
  for (const d of p.divisions) for (const pool of d.pools) {
    if (pool.entryIds.length < MIN_POOL) return `${d.label} ${pool.label} has fewer than ${MIN_POOL} teams`;
    if (pool.entryIds.length > MAX_POOL) return `${d.label} ${pool.label} has more than ${MAX_POOL} teams`;
    for (const id of pool.entryIds) seen.set(id, (seen.get(id) ?? 0) + 1);
  }
  const active = new Set(activeEntryIds);
  for (const [id, n] of seen) { if (!active.has(id)) return "A team in the layout isn't entered in this tournament"; if (n > 1) return "A team is in more than one pool"; }
  for (const id of active) if (!seen.has(id)) return "Every entered team must be placed in a pool";
  return null;
}

/** The draw's divisions array for a placement (finals left for the administrator). */
export function divisionsForDraw(p: Placement) {
  return p.divisions.map((d) => ({
    divisionId: d.divisionId, label: d.label, entryIds: d.pools.flatMap((x) => x.entryIds),
    poolPhase: d.pools.length === 1 ? ("single_pool_round_robin" as const) : ("multi_pool_round_robin" as const),
    afterPools: "undecided" as const, pools: d.pools,
  }));
}
