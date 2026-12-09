/**
 * scripts/check-scoping.ts
 *
 * Checks that each association only ever sees its own data. Read-only: it never writes.
 *
 *   npm run check:scoping                       # checks how the data is filed (clubs, competitions, fixtures, rosters)
 *   npm run check:scoping -- --base http://localhost:3001
 *                                               # also asks each association's own site (e.g. gha.localhost:3001)
 *                                               # for its leagues and clubs and reports anything from another association
 *
 * Exit code is 1 when a problem is found, so it can run in CI.
 */
import "./load-env";
import { MongoClient } from "mongodb";
import { findScopeProblems, leaks, subtree, type AssocRec } from "../lib/access/scopingCheck";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };

async function main() {
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  const db = client.db(process.env.DB_NAME || "hockey-app");
  const list = (c: string, projection: Record<string, 1>) => db.collection(c).find({}, { projection: { _id: 0, ...projection } }).limit(20000).toArray();

  const [associations, clubs, teams, comps, fixtures, rosters] = await Promise.all([
    list("associations", { associationId: 1, parentAssociationId: 1, active: 1, status: 1, code: 1, portalSlug: 1, name: 1 }),
    list("clubs", { id: 1, name: 1, associationId: 1, parentAssociationId: 1, active: 1, slug: 1 }),
    list("teams", { teamId: 1, clubId: 1, owningAssociationId: 1 }),
    list("season_competitions", { seasonCompetitionId: 1, owningAssociationId: 1, name: 1 }),
    list("league_fixtures", { fixtureId: 1, seasonCompetitionId: 1, owningAssociationId: 1, homeTeamId: 1, awayTeamId: 1 }),
    list("rosters", { id: 1, ageGroup: 1, associationId: 1 }).catch(() => []),
  ]);
  const assocs = associations as unknown as (AssocRec & { code?: string; portalSlug?: string; name?: string })[];

  console.log(`Checked ${assocs.length} associations, ${clubs.length} clubs, ${comps.length} competitions, ${fixtures.length} fixtures.\n`);
  const problems = findScopeProblems({ associations: assocs, clubs: clubs as never, teams: teams as never, comps: comps as never, fixtures: fixtures as never, rosters: rosters as never });
  for (const p of problems.slice(0, 200)) console.log(`✗ [${p.code}] ${p.where}: ${p.detail}`);
  if (problems.length > 200) console.log(`… and ${problems.length - 200} more`);
  console.log(problems.length ? `\n${problems.length} filing problem(s).` : "✓ Data is filed under the right associations.");

  let leaked = 0;
  const base = arg("--base");
  if (base) {
    const u = new URL(base);
    console.log(`\nAsking each association's own site (${u.protocol}//<slug>.${u.host}) ...`);
    for (const a of assocs) {
      if (a.active === false || a.status === "inactive") continue;
      const slug = (a.portalSlug || a.code || a.associationId).toLowerCase();
      const host = `${u.protocol}//${slug}.${u.host}`;
      const mine = subtree(a.associationId, assocs);
      const myClubIds = new Set((clubs as unknown as { id: string; slug?: string; associationId?: string; parentAssociationId?: string }[]).filter((c) => mine.has(String(c.parentAssociationId || c.associationId))).flatMap((c) => [c.id, c.slug ?? c.id]));
      const myComps = new Set((comps as unknown as { seasonCompetitionId: string; owningAssociationId?: string }[]).filter((c) => c.owningAssociationId && mine.has(c.owningAssociationId)).map((c) => c.seasonCompetitionId));
      try {
        const [lr, cr] = await Promise.all([fetch(`${host}/api/public/leagues`), fetch(`${host}/api/public/clubs`)]);
        const lj = (await lr.json()) as { leagues?: { seasonCompetitionId?: string; id?: string }[] };
        const cj = (await cr.json()) as { clubs?: { id?: string; slug?: string }[] };
        const badL = leaks((lj.leagues ?? []).map((l) => String(l.seasonCompetitionId ?? l.id)), myComps);
        const badC = leaks((cj.clubs ?? []).map((c) => String(c.id ?? c.slug)), myClubIds);
        console.log(`${badL.length + badC.length ? "✗" : "✓"} ${slug.padEnd(8)} ${lj.leagues?.length ?? 0} leagues, ${cj.clubs?.length ?? 0} clubs${badL.length ? `  LEAKED leagues: ${badL.join(", ")}` : ""}${badC.length ? `  LEAKED clubs: ${badC.join(", ")}` : ""}`);
        leaked += badL.length + badC.length;
      } catch (e) {
        console.log(`? ${slug.padEnd(8)} could not reach ${host} (${(e as Error).message}). Is the dev server running?`);
      }
    }
  }
  await client.close();
  process.exit(problems.length || leaked ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
