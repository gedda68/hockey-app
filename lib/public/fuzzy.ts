// Forgiving search for short labels such as division names: every word typed must match the start of a word
// ("u13 gi" finds "Under 13 Girls"), or its letters must appear in order ("bhl3" finds "BHL 3").

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

export function fuzzyMatch(query: string, label: string): boolean {
  const q = norm(query);
  if (!q) return true;
  const l = norm(label);
  const words = l.split(" ");
  if (q.split(" ").every((t) => words.some((w) => w.startsWith(t)) || l.includes(t))) return true;
  const compact = q.replace(/ /g, "");
  let i = 0;
  for (const ch of l.replace(/ /g, "")) if (ch === compact[i]) i++;
  return i === compact.length;
}

/** Games in the 7 days from `from`; when none, the 7 days from the first game after it (the next round). */
export function nextWeek<T extends { dateTime: string }>(games: T[], from: Date): T[] {
  const sorted = games.filter((g) => new Date(g.dateTime).getTime() >= from.getTime() - 3 * 3600_000).sort((a, b) => +new Date(a.dateTime) - +new Date(b.dateTime));
  if (!sorted.length) return [];
  const start = new Date(sorted[0].dateTime).getTime();
  const weekFromNow = from.getTime() + 7 * 86400_000;
  const end = start <= weekFromNow ? weekFromNow : start + 7 * 86400_000;
  return sorted.filter((g) => new Date(g.dateTime).getTime() <= end);
}
