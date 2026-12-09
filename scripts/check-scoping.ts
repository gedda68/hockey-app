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
import http from "node:http";
import { findScopeProblems, guestTeamSummary, leaks, subtree, type AssocRec } from "../lib/access/scopingCheck";

/** GET a site's JSON by connecting to the dev server and naming the site in the Host header (Windows can't resolve *.localhost in Node). */
function getJson(base: URL, siteHost: string, path: string): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const req = http.request({ hostname: base.hostname, port: base.port || 80, path, method: "GET", headers: { host: siteHost, accept: "application/json" } }, (res) => {
      let body = ""; res.on("data", (c) => (body += c));
      res.on("end", () => { try { resolve(JSON.parse(body)); } catch { reject(new Error(`HTTP ${res.statusCode}: not JSON`)); } });
    });
    req.on("error", reject); req.setTimeout(20000, () => req.destroy(new Error("timed out"))); req.end();
  });
}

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
  const real = problems.filter((p) => p.severity !== "notice");
  for (const p of real.slice(0, 200)) console.log(`✗ [${p.code}] ${p.where}: ${p.detail}`);
  if (real.length > 200) console.log(`… and ${real.length - 200} more`);
  console.log(real.length ? `\n${real.length} filing problem(s).` : "✓ Data is filed under the right associations.");
  const guests = guestTeamSummary(problems);
  if (guests.length) {
    console.log("\nVisiting teams (a team from one association playing in another's competition). Fine if intended:");
    for (const g of guests) console.log(`  ℹ ${g.team} (${g.from}) plays ${g.fixtures} fixture(s) in ${g.into} competitions`);
  }

  let leaked = 0;
  const base = arg("--base");
  if (base) {
    const u = new URL(base);
    console.log(`\nAsking each association's own site (${u.protocol}//<slug>.${u.host}) ...`);
    for (const a of assocs) {
      if (a.active === false || a.status === "inactive") continue;
      const slug = (a.portalSlug || a.code || a.associationId).toLowerCase();
      const host = `${slug}.${u.host}`;
      const mine = subtree(a.associationId, assocs);
      const myClubIds = new Set((clubs as unknown as { id: string; slug?: string; associationId?: string; parentAssociationId?: string }[]).filter((c) => mine.has(String(c.parentAssociationId || c.associationId))).flatMap((c) => [c.id, c.slug ?? c.id]));
      const myComps = new Set((comps as unknown as { seasonCompetitionId: string; owningAssociationId?: string }[]).filter((c) => c.owningAssociationId && mine.has(c.owningAssociationId)).map((c) => c.seasonCompetitionId));
      try {
        const [lj, cj] = (await Promise.all([getJson(u, host, "/api/public/leagues"), getJson(u, host, "/api/public/clubs")])) as [{ leagues?: { seasonCompetitionId?: string; id?: string }[] }, { clubs?: { id?: string; slug?: string }[] }];
        const badL = leaks((lj.leagues ?? []).map((l) => String(l.seasonCompetitionId ?? l.id)), myComps);
        const badC = leaks((cj.clubs ?? []).map((c) => String(c.id ?? c.slug)), myClubIds);
        console.log(`${badL.length + badC.length ? "✗" : "✓"} ${slug.padEnd(8)} ${lj.leagues?.length ?? 0} leagues, ${cj.clubs?.length ?? 0} clubs${badL.length ? `  LEAKED leagues: ${badL.join(", ")}` : ""}${badC.length ? `  LEAKED clubs: ${badC.join(", ")}` : ""}`);
        leaked += badL.length + badC.length;
      } catch (e) {
        console.log(`? ${slug.padEnd(8)} could not reach ${host} via ${u.hostname}:${u.port} (${(e as Error).message}). Is the dev server running on that port?`);
      }
    }
  }
  await client.close();
  process.exit(real.length || leaked ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
