// The fantasy and fan collections rely on unique indexes (one join per fan, unique nicknames and invite codes), so the
// index script must keep declaring them. Add to this list when a new collection depends on uniqueness.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const script = readFileSync("scripts/setup-indexes.ts", "utf8");
const MUST_BE_UNIQUE = ["fan_accounts", "fantasy_leagues", "fantasy_joins", "fantasy_groups", "fantasy_group_members"];
const MUST_BE_INDEXED = ["league_fixtures", "fixture_lineups", "season_competitions", "rep_nominations", "member_notifications", "fantasy_tips", "fantasy_squad_picks", "cron_runs"];

describe("index script", () => {
  it.each(MUST_BE_UNIQUE)("%s has a unique index", (c) => {
    expect(new RegExp(`\\["${c}", \\{[^}]*\\}, \\{ unique: true \\}`).test(script)).toBe(true);
  });
  it.each(MUST_BE_INDEXED)("%s has an index", (c) => {
    expect(script.includes(`["${c}", {`)).toBe(true);
  });
});
