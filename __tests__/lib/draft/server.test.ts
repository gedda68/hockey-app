import { describe, expect, it } from "vitest";
import { noteSeasonPlayed, blockIfUndrafted } from "@/lib/draft/server";
import { fakeDb } from "../../helpers/fakeDb";

const makeFakeDb = (d: Record<string, Record<string, unknown>[]>) => fakeDb(d).db;

describe("noteSeasonPlayed", () => {
  it("counts a season once, completes on the third, and ignores other clubs", async () => {
    const db = makeFakeDb({ draft_contracts: [
      { contractId: "c1", memberId: "m1", clubId: "A", associationId: "as", seasonsRequired: 3, seasonsPlayed: ["2027", "2028"], status: "active", startedSeason: "2027" },
      { contractId: "c2", memberId: "m2", clubId: "B", associationId: "as", seasonsRequired: 3, seasonsPlayed: [], status: "active", startedSeason: "2027" },
    ] });
    await noteSeasonPlayed(db as never, ["m1", "m2"], "A", "2030");
    await noteSeasonPlayed(db as never, ["m1"], "A", "2030");
    const rows = (await db.collection("draft_contracts").find({}).toArray()) as Record<string, unknown>[];
    expect(rows.find((r) => r.contractId === "c1")).toMatchObject({ seasonsPlayed: ["2027", "2028", "2030"], status: "completed" });
    expect(rows.find((r) => r.contractId === "c2")).toMatchObject({ seasonsPlayed: [], status: "active" });
  });
});

describe("blockIfUndrafted", () => {
  const sc = { seasonCompetitionId: "sc1", owningAssociationId: "as", season: "2027", divisions: [{ divisionId: "d1" }, { divisionId: "d2" }, { divisionId: "d3" }] };
  const member = { memberId: "m1", membership: { clubId: "A" }, personalInfo: {} };
  const seed = (extra: Record<string, unknown[]> = {}) => makeFakeDb({ season_competitions: [sc], members: [member], draft_settings: [{ associationId: "as", enabled: true }], ...extra });

  it("lets anyone through when the draft is off or the division is below the top two", async () => {
    expect(await blockIfUndrafted(makeFakeDb({ season_competitions: [sc], members: [member] }) as never, "m1", { seasonCompetitionId: "sc1", competitionDivisionId: "d1", clubId: "A" })).toBeNull();
    expect(await blockIfUndrafted(seed() as never, "m1", { seasonCompetitionId: "sc1", competitionDivisionId: "d3", clubId: "A" })).toBeNull();
  });
  it("stops a new player in the top two and lets a drafted player play for the drafting club only", async () => {
    const team = { seasonCompetitionId: "sc1", competitionDivisionId: "d1", clubId: "A" };
    const res = await blockIfUndrafted(seed() as never, "m1", team);
    expect(res?.status).toBe(409);
    expect(((await res!.json()) as { code: string }).code).toBe("DRAFT_MUST_DRAFT");
    const drafted = seed({ draft_entries: [{ memberId: "m1", associationId: "as", season: "2027", status: "drafted", clubId: "A" }] });
    expect(await blockIfUndrafted(drafted as never, "m1", team)).toBeNull();
    expect((await blockIfUndrafted(drafted as never, "m1", { ...team, clubId: "B" }))?.status).toBe(409);
  });
});

describe("lower-division arrivals and juniors at the gate", () => {
  const sc = { seasonCompetitionId: "sc1", owningAssociationId: "as", season: "2028", divisions: [{ divisionId: "d1" }, { divisionId: "d2" }, { divisionId: "d3" }] };
  const team = { seasonCompetitionId: "sc1", competitionDivisionId: "d1", clubId: "A" };
  const db = (dob?: string) => makeFakeDb({
    season_competitions: [sc], members: [{ memberId: "m1", personalInfo: dob ? { dateOfBirth: dob } : {} }],
    draft_settings: [{ associationId: "as", enabled: true, startSeason: 2027 }], clubs: [{ id: "A", parentAssociationId: "as" }],
    teamRosters: [{ clubId: "A", season: "2027", teams: [{ players: [{ memberId: "m1" }] }] }],
  });
  it("bars a player who arrived in 2027 and never nominated, naming the year they can come up", async () => {
    const r = await blockIfUndrafted(db() as never, "m1", team);
    expect(r?.status).toBe(409);
    const body = (await r!.json()) as { code: string; error: string };
    expect(body.code).toBe("DRAFT_NEW_LOWER_BAR"); expect(body.error).toContain("2030");
  });
  it("lets an under-15 through without the draft", async () => {
    expect(await blockIfUndrafted(db("2015-03-01") as never, "m1", team)).toBeNull();
  });
});
