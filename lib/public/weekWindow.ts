// "Next games this week": all upcoming games in the Monday–Sunday week (Brisbane, UTC+10, no DST) of the
// first upcoming game, so there is always something to show even when this week's games are done.

const BRISBANE_MS = 10 * 3_600_000;
const DAY_MS = 86_400_000;

/** End (exclusive) of the Brisbane Mon–Sun week containing `t`, and that week's Monday, as epoch ms. */
export function brisbaneWeekOf(t: number): { start: number; end: number } {
  const local = t + BRISBANE_MS;
  const dayStartLocal = Math.floor(local / DAY_MS) * DAY_MS;
  const dow = new Date(dayStartLocal).getUTCDay(); // 0 = Sunday
  const sinceMonday = (dow + 6) % 7;
  const startLocal = dayStartLocal - sinceMonday * DAY_MS;
  return { start: startLocal - BRISBANE_MS, end: startLocal + 7 * DAY_MS - BRISBANE_MS };
}

export function upcomingWeek<T extends { when: string }>(
  games: T[],
  now: Date,
): { games: T[]; weekStart: number | null; isThisWeek: boolean } {
  const upcoming = games
    .filter((g) => new Date(g.when).getTime() >= now.getTime())
    .sort((a, b) => a.when.localeCompare(b.when));
  if (upcoming.length === 0) return { games: [], weekStart: null, isThisWeek: false };
  const week = brisbaneWeekOf(new Date(upcoming[0].when).getTime());
  const inWeek = upcoming.filter((g) => new Date(g.when).getTime() < week.end);
  const thisWeek = brisbaneWeekOf(now.getTime());
  return { games: inWeek, weekStart: week.start, isThisWeek: week.start === thisWeek.start };
}
