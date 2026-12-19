import { describe, expect, it } from "vitest";
import { writableDb, type Doc } from "../helpers/writableDb";
import { createGroup, isGroupMember, joinGroup, leaderboard, leaveGroup, leaveLeagueGroups, myGroups, removeFanFromGroups } from "@/lib/fantasy/boards";
import { joinLeague, leagueIdFor } from "@/lib/fantasy/service";

const LID = leagueIdFor("sc1");
const world = (): Record<string, Doc[]> => ({
  fantasy_leagues: [{ leagueId: LID, seasonCompetitionId: "sc1", enabled: true, rules: {} }],
  league_fixtures: [], fantasy_joins: [], fantasy_groups: [], fantasy_group_members: [],
  fan_accounts: [{ fanId: "a", nickname: "Amy", status: "active", email: "a@x.com" }, { fanId: "b", nickname: "Bob", status: "active", email: "b@x.com" }, { fanId: "c", nickname: "Cat", status: "active", email: "c@x.com" }],
  fantasy_tips: [
    { leagueId: LID, fanId: "a", fixtureId: "f1", points: 5, correct: true, exact: true },
    { leagueId: LID, fanId: "b", fixtureId: "f1", points: 3, correct: true, exact: false },
    { leagueId: LID, fanId: "c", fixtureId: "f1", points: 0, correct: false, exact: false },
  ],
});

describe("fantasy boards", () => {
  it("ranks joined fans and shows nicknames only, marking only the caller", async () => {
    const db = writableDb(world());
    for (const f of ["a", "b", "c"]) await joinLeague(db as never, f, LID);
    const b = await leaderboard(db as never, LID, "b");
    expect(b.rows.map((r) => [r.rank, r.nickname, r.points])).toEqual([[1, "Amy", 5], [2, "Bob", 3], [3, "Cat", 0]]);
    expect(b.rows.map((r) => r.fanId)).toEqual(["", "me", ""]);
    expect(JSON.stringify(b)).not.toMatch(/@x\.com|"a"|"c"/);
    expect(b.me?.rank).toBe(2);
  });

  it("groups: a code joins the group and its league; the board is only that group's members; the code goes to the owner only", async () => {
    const db = writableDb(world());
    const made = await createGroup(db as never, { fanId: "a", leagueId: LID, name: "Friday Tipsters" });
    if (!made.ok) throw new Error("not made");
    expect(made.group.code).toMatch(/^[A-Z2-9]{8}$/);
    expect((await createGroup(db as never, { fanId: "a", leagueId: LID, name: "x" })).ok).toBe(false);
    expect((await joinGroup(db as never, { fanId: "b", code: "WRONG123" })).ok).toBe(false);
    const j = await joinGroup(db as never, { fanId: "b", code: ` ${made.group.code!.toLowerCase()} ` });
    expect(j.ok).toBe(true);
    const board = await leaderboard(db as never, LID, "b", made.group.groupId);
    expect(board.rows.map((r) => r.nickname)).toEqual(["Amy", "Bob"]);
    expect((await myGroups(db as never, "b", LID))[0].code).toBeUndefined();
    expect((await myGroups(db as never, "a", LID))[0].code).toBe(made.group.code);
    expect(await isGroupMember(db as never, "c", made.group.groupId)).toBe(false);
  });

  it("leaving, leaving the league, closing and deleting an account all clean up", async () => {
    const db = writableDb(world());
    const made = await createGroup(db as never, { fanId: "a", leagueId: LID, name: "Friday Tipsters" });
    if (!made.ok) throw new Error("x");
    await joinGroup(db as never, { fanId: "b", code: made.group.code });
    await joinGroup(db as never, { fanId: "c", code: made.group.code });
    await leaveGroup(db as never, "b", made.group.groupId);
    expect(await isGroupMember(db as never, "b", made.group.groupId)).toBe(false);
    await leaveLeagueGroups(db as never, "c", LID);
    expect(await isGroupMember(db as never, "c", made.group.groupId)).toBe(false);
    await removeFanFromGroups(db as never, "a"); // the owner going closes the group
    expect(await myGroups(db as never, "a", LID)).toEqual([]);
    expect((await joinGroup(db as never, { fanId: "b", code: made.group.code })).ok).toBe(false);
  });
});
