// lib/tournaments/title.ts
// One house style for tournament titles: "[YEAR] [AGE GROUP] [GENDER] Championships - [LOCATION]", e.g.
//   2027 U21 Men's Championships - Brisbane
//   2027 34+ Men's Masters Championships - Gold Coast
//   2027 U14 Girls Championships - Townsville

export interface TitleParts {
  season: string | number;
  ageGroup: string;
  gender?: string;
  location?: string;
  /** Masters lower age when the tournament overrides the group's default (e.g. women's 35+). */
  minAge?: number | null;
}

/** "Under 21" -> "U21"; "Masters 44s" -> "44+"; "Open" -> "Open". */
export function ageLabel(ageGroup: string, minAge?: number | null): string {
  const g = String(ageGroup ?? "").trim();
  const u = g.match(/^(?:under|u)\s*-?\s*(\d+)/i);
  if (u) return `U${u[1]}`;
  const m = g.match(/masters?\s+(\d+)/i);
  if (m) return `${minAge ?? m[1]}+`;
  if (/^opens?$/i.test(g)) return "Open";
  return g;
}

/** Boys/Girls for juniors up to Under 18, Men's/Women's above that. */
export function genderLabel(ageGroup: string, gender?: string): string {
  const u = String(ageGroup ?? "").match(/^(?:under|u)\s*-?\s*(\d+)/i);
  const junior = !!u && parseInt(u[1], 10) <= 18;
  if (gender === "male") return junior ? "Boys" : "Men's";
  if (gender === "female") return junior ? "Girls" : "Women's";
  return "Mixed";
}

export function tournamentTitle(p: TitleParts): string {
  const masters = /masters?/i.test(p.ageGroup);
  const parts = [String(p.season), ageLabel(p.ageGroup, p.minAge), genderLabel(p.ageGroup, p.gender)];
  if (masters) parts.push("Masters");
  parts.push("Championships");
  const base = parts.filter(Boolean).join(" ").replace(/\s+/g, " ");
  const loc = String(p.location ?? "").trim();
  return loc ? `${base} - ${loc}` : base;
}
