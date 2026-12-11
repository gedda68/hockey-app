// lib/insights/publicFigures.ts — a few season totals a club or association chooses to show on its public site.
// Counts only: no names, no splits, and any figure under MIN_SHOWN is held back so nobody can be picked out.
import type { Db } from "mongodb";
import { countTeams, loadCounts, loadVolunteers, type ReportParams } from "@/lib/insights/server";

export const PUBLIC_FIGURES = "public_figures";
export const MIN_SHOWN = 5;
export const FIGURES = [
  { key: "members", label: "Members this season" },
  { key: "players", label: "Players this season" },
  { key: "teams", label: "Teams this season" },
  { key: "volunteers", label: "Volunteers this season" },
  { key: "volunteerHours", label: "Volunteer hours this season" },
] as const;
export type FigureKey = (typeof FIGURES)[number]["key"];
export interface FigureScope { type: "club" | "association"; id: string }
export interface Figure { key: FigureKey; label: string; value: number }

export const cleanKeys = (v: unknown): FigureKey[] => (Array.isArray(v) ? FIGURES.map((f) => f.key).filter((k) => v.includes(k)) : []);
/** A figure is shown only when it is big enough not to point at individuals. */
export const publishable = (n: number | null | undefined): n is number => typeof n === "number" && Number.isFinite(n) && n >= MIN_SHOWN;

export async function enabledKeys(db: Db, scope: FigureScope): Promise<FigureKey[]> {
  const doc = await db.collection(PUBLIC_FIGURES).findOne({ scopeType: scope.type, scopeId: scope.id });
  return cleanKeys((doc as { enabled?: unknown } | null)?.enabled);
}

function paramsFor(now: Date): ReportParams {
  const y = now.getUTCFullYear();
  return { year: y, season: String(y), minSquad: 11, opening: null, from: `${y}-01-01`, to: `${y}-12-31` };
}

/** The raw season totals for the chosen keys (not yet filtered for size). */
export async function rawFigures(db: Db, scope: FigureScope, keys: readonly FigureKey[], now = new Date()): Promise<{ key: FigureKey; label: string; value: number }[]> {
  if (!keys.length) return [];
  const p = paramsFor(now);
  const want = new Set(keys);
  const out = new Map<FigureKey, number>();
  if (want.has("members") || want.has("players")) {
    const c = await loadCounts(db, scope, p, 1);
    const s = c.seasons.find((x) => x.season === p.season);
    out.set("members", s?.members.total ?? 0); out.set("players", s?.players.total ?? 0);
  }
  if (want.has("teams")) out.set("teams", await countTeams(db, scope, p.season));
  if (want.has("volunteers") || want.has("volunteerHours")) {
    const v = await loadVolunteers(db, scope, p);
    out.set("volunteers", v.totals.volunteers); out.set("volunteerHours", Math.round(v.totals.hoursGiven));
  }
  return FIGURES.filter((f) => want.has(f.key)).map((f) => ({ key: f.key, label: f.label, value: out.get(f.key) ?? 0 }));
}

/** What the public may see for this organisation: the chosen figures that are large enough. */
export async function publicFigures(db: Db, scope: FigureScope, now = new Date()): Promise<Figure[]> {
  const keys = await enabledKeys(db, scope);
  return (await rawFigures(db, scope, keys, now)).filter((f) => publishable(f.value));
}
