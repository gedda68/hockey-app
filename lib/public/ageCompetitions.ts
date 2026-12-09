// lib/public/ageCompetitions.ts
// Which of an association's published competitions are junior, senior or masters. A division's age category wins
// when it has one; otherwise the competition's name decides ("Under 14 Boys", "Masters O40", "Junior Finals").

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import { listPublicLeagues, type PublicLeagueRow } from "@/lib/public/publicLeagues";

export type AgeCategory = "junior" | "senior" | "masters";

const JUNIOR = /\bjunior|\bunder[\s-]?\d{1,2}\b|\bu[\s-]?\d{1,2}\b|\bminkey|\bin2hockey|\bhook ?in/i;
const MASTERS = /\bmasters?\b|\bveterans?\b|\bvets\b|\bover[\s-]?\d{2}\b|\bo[\s-]?\d{2}\b|\b\d{2}\+/i;

export function ageCategoryFromName(name: string | null | undefined): AgeCategory {
  const n = String(name ?? "");
  if (MASTERS.test(n)) return "masters";
  if (JUNIOR.test(n)) return "junior";
  return "senior";
}

/** The category of a competition: its divisions' agreed category, else by name. */
export function competitionAgeCategory(name: string | null | undefined, divisionCategories: (string | null | undefined)[] = []): AgeCategory {
  const set = new Set(divisionCategories.filter((c): c is AgeCategory => c === "junior" || c === "senior" || c === "masters"));
  if (set.size === 1) return [...set][0];
  return ageCategoryFromName(name);
}

/** The portal's published competitions of one age category, newest season first (limited to the portal's association). */
export async function listPublicLeaguesByAge(category: AgeCategory): Promise<PublicLeagueRow[]> {
  const all = await listPublicLeagues();
  if (all.length === 0) return [];
  const db = (await clientPromise).db(dbName());
  const docs = await db.collection("season_competitions")
    .find({ seasonCompetitionId: { $in: all.map((l) => l.seasonCompetitionId) } }, { projection: { seasonCompetitionId: 1, divisions: 1 } }).toArray();
  const cats = new Map(docs.map((d) => [String(d.seasonCompetitionId), ((d.divisions ?? []) as { ageCategory?: string }[]).map((x) => x.ageCategory)]));
  return all.filter((l) => competitionAgeCategory(l.competitionName, cats.get(l.seasonCompetitionId)) === category);
}
