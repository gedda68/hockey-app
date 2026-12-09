/**
 * scripts/seed-gold-coast-demo.ts
 *
 * Test data for the Gold Coast Hockey Association (associationId "gha"), so you can check that Brisbane's portal
 * and admin show only Brisbane's data and Gold Coast's show only Gold Coast's.
 *
 *   npm run seed:gold-coast             # show what would be created (nothing is written)
 *   npm run seed:gold-coast -- --apply  # create it
 *   npm run seed:gold-coast -- --remove # delete everything this script created (and only that)
 *
 * Creates: the 5 Gold Coast clubs (Labrador, Burleigh, Roosters, Mudgeeraba, Casuarina) with their colours, one
 * senior team each, a published "GCHA Premier League" for the current season with a round of games next week,
 * and a news item. Everything carries seedTag "demo-gha". The Gold Coast Labrador club is separate from the
 * Labrador club that already plays in Brisbane's BHL.
 */
import "./load-env";
import { MongoClient } from "mongodb";

const TAG = "demo-gha";
const ASSOC = "gha";
const SEASON = String(new Date().getFullYear() + (new Date().getMonth() >= 10 ? 1 : 0));

type Club = { key: string; name: string; short: string; slug: string; colours: [string, string, string]; web: string };
const CLUBS: Club[] = [
  { key: "labrador", name: "Labrador Hockey Club (Gold Coast)", short: "LABGC", slug: "labrador-gold-coast", colours: ["#f2c400", "#111111", "#ffffff"], web: "https://labradorhockey.org.au/" },
  { key: "burleigh", name: "Burleigh Hockey Club", short: "BUR", slug: "burleigh", colours: ["#1b3a8a", "#7ec8f2", "#ffffff"], web: "https://www.hockeyburleigh.com/" },
  { key: "roosters", name: "Roosters Hockey Club", short: "ROO", slug: "roosters", colours: ["#f57c00", "#1b3a8a", "#ffd400"], web: "https://www.roostershockey.com.au/" },
  { key: "mudgeeraba", name: "Mudgeeraba Hockey Club", short: "MUD", slug: "mudgeeraba", colours: ["#6b1230", "#1b3a8a", "#ffffff"], web: "https://www.mudgeehockey.com/" },
  { key: "casuarina", name: "Casuarina Hockey Club", short: "CAS", slug: "casuarina", colours: ["#5ab4e5", "#111111", "#ffffff"], web: "https://www.casuarinahockey.com/" },
];

const clubId = (k: string) => `club-${TAG}-${k}`;
const teamId = (k: string) => `team-${TAG}-${k}`;
const COMP_ID = `comp-${TAG}-premier`;
const SC_ID = `scomp-${TAG}-premier-${SEASON}`;

async function main() {
  const apply = process.argv.includes("--apply");
  const remove = process.argv.includes("--remove");
  const client = new MongoClient(process.env.MONGODB_URI!);
  await client.connect();
  try {
    const db = client.db(process.env.DB_NAME || "hockey-app");
    const assoc = await db.collection("associations").findOne({ associationId: ASSOC }, { projection: { name: 1 } });
    if (!assoc) throw new Error(`Association "${ASSOC}" was not found.`);

    if (remove) {
      for (const c of ["clubs", "teams", "competitions", "season_competitions", "league_fixtures", "news"]) {
        const r = await db.collection(c).deleteMany({ seedTag: TAG });
        console.log(`removed ${r.deletedCount} from ${c}`);
      }
      return;
    }

    const now = new Date();
    const clubs = CLUBS.map((c) => ({
      id: clubId(c.key), clubId: clubId(c.key), name: c.name, shortName: c.short, slug: c.slug, active: true,
      parentAssociationId: ASSOC, associationId: ASSOC,
      colors: { primary: c.colours[0], secondary: c.colours[1], accent: c.colours[2] },
      contact: { website: c.web }, address: { state: "QLD", country: "Australia" },
      seedTag: TAG, createdAt: now, updatedAt: now,
    }));
    const teams = CLUBS.map((c) => ({
      teamId: teamId(c.key), clubId: clubId(c.key), name: `${c.name.replace(/ \(Gold Coast\)| Hockey Club/g, "")} Premier`, displayName: `${c.name.replace(/ \(Gold Coast\)| Hockey Club/g, "")} Premier`,
      ageCategory: "senior", gender: "mixed", division: { name: "GCHA Premier League", level: 1, shortName: "PL" },
      roster: [], leadership: { viceCaptains: [] }, promotionHistory: [], season: SEASON, seasonCompetitionId: SC_ID, competition: "GCHA Premier League",
      status: "active", statistics: { totalRegistered: 0, totalAssigned: 0, totalGoalkeepers: 0, activeMembers: 0, inactiveMembers: 0, injuredMembers: 0 },
      seedTag: TAG, createdAt: now, updatedAt: now,
    }));
    const competition = { competitionId: COMP_ID, owningAssociationId: ASSOC, name: "GCHA Premier League", sport: "hockey", status: "active", seedTag: TAG, createdAt: now, updatedAt: now };
    const seasonComp = {
      seasonCompetitionId: SC_ID, competitionId: COMP_ID, owningAssociationId: ASSOC, season: SEASON, displayName: `GCHA Premier League ${SEASON}`,
      status: "in_progress", divisions: [], homeAndAway: false, resultApprovalRequired: false, blockoutPeriods: [], specialMatchPeriods: [],
      seedTag: TAG, createdAt: now, updatedAt: now,
    };
    // One round next Saturday (5 clubs → pairs), 2 games and a bye, then a second round the week after.
    const sat = new Date(now); sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7)); sat.setHours(16, 0, 0, 0);
    const pairs: [string, string][] = [["labrador", "burleigh"], ["roosters", "mudgeeraba"], ["casuarina", "labrador"], ["burleigh", "roosters"]];
    const fixtures = pairs.map(([h, a], i) => {
      const start = new Date(sat.getTime() + Math.floor(i / 2) * 7 * 864e5 + (i % 2) * 90 * 6e4);
      return {
        fixtureId: `fx-${TAG}-${i + 1}`, seasonCompetitionId: SC_ID, competitionId: COMP_ID, owningAssociationId: ASSOC, round: Math.floor(i / 2) + 1,
        homeTeamId: teamId(h), awayTeamId: teamId(a), status: "scheduled", venueName: "Gold Coast Hockey Centre · Pitch 1",
        scheduledStart: start, scheduledEnd: new Date(start.getTime() + 75 * 6e4), timezone: "Australia/Brisbane", published: true, publishedAt: now,
        result: null, resultStatus: null, matchLevel: "regular", seedTag: TAG, createdAt: now.toISOString(), createdBy: "script:seed-gold-coast",
      };
    });
    const news = { id: `news-${TAG}-1`, title: "Gold Coast season is underway", content: "<p>Test news item for the Gold Coast Hockey Association.</p>", publishDate: now, expiryDate: null, author: "Seed", active: true, scopeType: "association", scopeId: ASSOC, attachments: [], seedTag: TAG, createdAt: now, updatedAt: now };

    console.log(`${apply ? "Creating" : "Would create"} for ${assoc.name}: ${clubs.length} clubs, ${teams.length} teams, 1 competition (${SEASON}), ${fixtures.length} published fixtures, 1 news item`);
    if (!apply) { console.log("Dry run: nothing written. Add --apply to create it, --remove to delete it later."); return; }

    const put = async (col: string, key: string, docs: Record<string, unknown>[]) => {
      for (const d of docs) await db.collection(col).updateOne({ [key]: d[key] }, { $set: d }, { upsert: true });
    };
    await put("clubs", "id", clubs); await put("teams", "teamId", teams); await put("competitions", "competitionId", [competition]);
    await put("season_competitions", "seasonCompetitionId", [seasonComp]); await put("league_fixtures", "fixtureId", fixtures); await put("news", "id", [news]);
    console.log("Done. Run again any time; it updates rather than duplicates.");
  } finally {
    await client.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
