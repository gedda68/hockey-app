// lib/public/printSheet.ts — lays a competition's draw and ladder out for paper: matches grouped by round (and day),
// times in the competition's local time (Brisbane), results shown once played, byes listed. Pure (no database).

export interface SheetMatch {
  round: number | string; roundLabel?: string; dateTime: string; venue?: string;
  home: string; away: string; status?: string; homeScore?: number | null; awayScore?: number | null; disputed?: boolean;
}
export interface SheetRound { key: string; label: string; days: { day: string; matches: (SheetMatch & { time: string; result: string })[] }[] }

const TZ = "Australia/Brisbane";
export const dayLabel = (iso: string) => new Date(iso).toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: TZ });
export const timeLabel = (iso: string) => new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", hour12: true, timeZone: TZ }).replace(/\s/g, "").toLowerCase();

export function resultText(m: Pick<SheetMatch, "homeScore" | "awayScore" | "status" | "disputed">): string {
  if (typeof m.homeScore !== "number" || typeof m.awayScore !== "number") return "";
  return `${m.homeScore} – ${m.awayScore}${m.disputed ? " (under review)" : ""}`;
}

/** Rounds in playing order, each split by day, matches by time then venue. `only` limits to one round label or number. */
export function buildDrawSheet(matches: SheetMatch[], only?: string | null): SheetRound[] {
  const keyOf = (m: SheetMatch) => String(m.roundLabel || m.round);
  const rounds = new Map<string, { label: string; first: number; list: SheetMatch[] }>();
  for (const m of matches) {
    if (!m.dateTime || Number.isNaN(new Date(m.dateTime).getTime())) continue;
    const k = keyOf(m);
    if (only && only !== "All" && only !== k && only !== String(m.round)) continue;
    const label = /^\d+$/.test(k) ? `Round ${k}` : k;
    const r = rounds.get(k) ?? { label, first: new Date(m.dateTime).getTime(), list: [] };
    r.first = Math.min(r.first, new Date(m.dateTime).getTime());
    r.list.push(m);
    rounds.set(k, r);
  }
  return [...rounds.entries()].sort((a, b) => a[1].first - b[1].first).map(([key, r]) => {
    const days = new Map<string, SheetRound["days"][number]>();
    for (const m of [...r.list].sort((a, b) => a.dateTime.localeCompare(b.dateTime) || (a.venue ?? "").localeCompare(b.venue ?? ""))) {
      const d = dayLabel(m.dateTime);
      const day = days.get(d) ?? { day: d, matches: [] };
      day.matches.push({ ...m, time: timeLabel(m.dateTime), result: resultText(m) });
      days.set(d, day);
    }
    return { key, label: r.label, days: [...days.values()] };
  });
}

/** Teams in the competition that have no match in a round (a bye). */
export function byesFor(matches: SheetMatch[], round: string, teams: string[]): string[] {
  const playing = new Set<string>();
  for (const m of matches) if (String(m.roundLabel || m.round) === round) { playing.add(m.home); playing.add(m.away); }
  return teams.filter((t) => !playing.has(t)).sort();
}

export const teamsIn = (matches: SheetMatch[]): string[] => [...new Set(matches.flatMap((m) => [m.home, m.away]).filter(Boolean))].sort();

export type View = "draw" | "ladder" | "both";
export const viewOf = (v: unknown): View => (v === "draw" || v === "ladder" ? v : "both");
