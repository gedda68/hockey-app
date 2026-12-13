// lib/competitions/setupChecklist.ts — a season competition's setup as a checklist: what is done, what is next, and where to fix it.
// Pure (no database): setupFacts.ts loads the facts, this works out the steps.

export interface SetupFacts {
  status: string;
  divisions: number;
  teams: number;
  teamsByDivision: Record<string, number>;
  venuesWithPitches: number;
  blockouts: number;
  finalsQualifiers: number;
  pointsWin: number; pointsDraw: number; pointsLoss: number;
  needsOfficials: boolean;
  fixtures: number;
  published: number;
  withVenue: number;
}
export type StepState = "done" | "todo" | "optional";
export interface Step { id: string; title: string; state: StepState; detail: string; href: string; action: string }
export interface Links { associationId: string; seasonCompetitionId: string }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildChecklist(f: SetupFacts, l: Links): Step[] {
  const a = `/admin/associations/${encodeURIComponent(l.associationId)}`;
  const sc = `seasonCompetitionId=${encodeURIComponent(l.seasonCompetitionId)}`;
  const thin = Object.entries(f.teamsByDivision).filter(([, n]) => n < 2).length;
  const unpublished = f.fixtures - f.published;
  const steps: Step[] = [
    { id: "divisions", title: "Divisions", state: f.divisions > 0 ? "done" : "todo", detail: f.divisions > 0 ? plural(f.divisions, "division") : "Add at least one division (for example Premier League or Under 14 Girls).", href: `${a}/competitions`, action: f.divisions > 0 ? "Review" : "Add divisions" },
    { id: "teams", title: "Teams entered", state: f.teams >= 2 && thin === 0 ? "done" : "todo", detail: f.teams === 0 ? "No teams have been entered yet." : thin > 0 ? `${plural(f.teams, "team")} entered, but ${plural(thin, "division")} ${thin === 1 ? "has" : "have"} fewer than two.` : `${plural(f.teams, "team")} across ${plural(Object.keys(f.teamsByDivision).length || f.divisions, "division")}.`, href: `${a}/division-teams?${sc}`, action: f.teams ? "Review teams" : "Enter teams" },
    { id: "venues", title: "Venues and pitches", state: f.venuesWithPitches > 0 ? "done" : "todo", detail: f.venuesWithPitches > 0 ? `${plural(f.venuesWithPitches, "venue")} with pitches.` : "The draw needs at least one venue with a pitch.", href: `${a}/venues`, action: f.venuesWithPitches ? "Review" : "Add a venue" },
    { id: "blockouts", title: "Blackout dates", state: f.blockouts > 0 ? "done" : "optional", detail: f.blockouts > 0 ? `${plural(f.blockouts, "period")} with no play (holidays, school breaks).` : "Optional: add public holidays and school breaks so no match is drawn on them.", href: `${a}/competitions`, action: f.blockouts ? "Review" : "Add dates" },
    { id: "rules", title: "Ladder and finals rules", state: "done", detail: `Win ${f.pointsWin}, draw ${f.pointsDraw}, loss ${f.pointsLoss}. Top ${f.finalsQualifiers} play finals. Check these are right before the first round.`, href: `${a}/finals?${sc}`, action: "Review" },
    { id: "officials", title: "Umpires and technical officials", state: f.needsOfficials ? "done" : "optional", detail: f.needsOfficials ? "Officials needed per match are set." : "Optional: say how many umpires and technical officials each match needs.", href: `${a}/official-register`, action: f.needsOfficials ? "Review" : "Set up" },
    { id: "draw", title: "Draw", state: f.fixtures > 0 ? "done" : "todo", detail: f.fixtures > 0 ? `${plural(f.fixtures, "fixture")} drawn${f.withVenue < f.fixtures ? `; ${f.fixtures - f.withVenue} have no venue yet` : ""}.` : "Generate the round-robin draw once teams, venues and dates are in.", href: `${a}/draw-generator`, action: f.fixtures ? "Open draw" : "Generate draw" },
    { id: "publish", title: "Publish fixtures", state: f.fixtures > 0 && unpublished === 0 ? "done" : "todo", detail: f.fixtures === 0 ? "Nothing to publish until the draw is made." : unpublished === 0 ? "Every fixture is published." : `${plural(unpublished, "fixture")} not yet published. Players and families can't see them.`, href: `${a}/fixtures-console?${sc}`, action: unpublished ? "Publish" : "Review" },
    { id: "live", title: "Competition open to the public", state: f.status === "published" || f.status === "in_progress" || f.status === "completed" ? "done" : "todo", detail: f.status === "draft" ? "Still a draft: the competition isn't on the website." : `Status: ${f.status.replace(/_/g, " ")}.`, href: `${a}/competitions`, action: "Change status" },
  ];
  return steps;
}

/** Progress over the steps that matter (optional ones don't count against you). */
export function progressOf(steps: Step[]): { done: number; total: number; next: Step | null; ready: boolean } {
  const need = steps.filter((s) => s.state !== "optional");
  const done = need.filter((s) => s.state === "done").length;
  return { done, total: need.length, next: need.find((s) => s.state === "todo") ?? null, ready: done === need.length };
}
