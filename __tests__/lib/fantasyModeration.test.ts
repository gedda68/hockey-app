import { describe, expect, it } from "vitest";
import { writableDb, type Doc } from "../helpers/writableDb";
import { decideReport, removeFanFromModeration, reportNickname, reportsForAssociation } from "@/lib/fantasy/moderation";
import { leaderboard } from "@/lib/fantasy/boards";
import { leagueIdFor } from "@/lib/fantasy/service";

const LID = leagueIdFor("sc1");
const world = (): Record<string, Doc[]> => ({
  fantasy_leagues: [{ leagueId: LID, associationId: "bha", name: "Winter", enabled: true }],
  fantasy_joins: [{ leagueId: LID, fanId: "a" }, { leagueId: LID, fanId: "b" }, { leagueId: LID, fanId: "c" }],
  fan_accounts: [{ fanId: "a", nickname: "Amy", nicknameKey: "amy", status: "active" }, { fanId: "b", nickname: "Bob", nicknameKey: "bob", status: "active" }, { fanId: "c", nickname: "Cat", nicknameKey: "cat", status: "active" }],
  fantasy_tips: [], fantasy_reports: [], fantasy_hidden: [],
});

describe("nickname moderation", () => {
  it("reports are quiet about unknown names, count once per reporter, and never name the reporter", async () => {
    const db = writableDb(world());
    expect((await reportNickname(db as never, { reporterFanId: "a", leagueId: LID, nickname: "Bob", reason: "nonsense" })).ok).toBe(false);
    expect((await reportNickname(db as never, { reporterFanId: "a", leagueId: LID, nickname: "Nobody", reason: "offensive" })).ok).toBe(true);
    await reportNickname(db as never, { reporterFanId: "a", leagueId: LID, nickname: "bob", reason: "offensive" });
    await reportNickname(db as never, { reporterFanId: "a", leagueId: LID, nickname: "Bob", reason: "offensive" });
    await reportNickname(db as never, { reporterFanId: "a", leagueId: LID, nickname: "Amy", reason: "other" }); // can't report yourself
    await reportNickname(db as never, { reporterFanId: "c", leagueId: LID, nickname: "Bob", reason: "other" });
    const rows = await reportsForAssociation(db as never, "bha");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ nickname: "Bob", reportedBy: 2, status: "open" });
    expect(JSON.stringify(rows)).not.toMatch(/"a"|"c"|reporter/i);
    expect(await reportsForAssociation(db as never, "other-assoc")).toEqual([]);
  });

  it("hiding removes the person from that league's boards but not from their own view; unhide restores", async () => {
    const db = writableDb(world());
    await reportNickname(db as never, { reporterFanId: "a", leagueId: LID, nickname: "Bob", reason: "offensive" });
    const [row] = await reportsForAssociation(db as never, "bha");
    expect((await decideReport(db as never, { associationId: "gha", reportId: row.reportId, action: "hide", by: "u" })).ok).toBe(false);
    expect((await decideReport(db as never, { associationId: "bha", reportId: row.reportId, action: "hide", by: "u" })).ok).toBe(true);
    expect((await leaderboard(db as never, LID, "a")).rows.map((r) => r.nickname)).toEqual(["Amy", "Cat"]);
    expect((await leaderboard(db as never, LID, "b")).rows.map((r) => r.nickname)).toContain("Bob");
    expect((await reportsForAssociation(db as never, "bha"))[0]).toMatchObject({ hidden: true, status: "hidden" });
    await decideReport(db as never, { associationId: "bha", reportId: row.reportId, action: "unhide", by: "u" });
    expect((await leaderboard(db as never, LID, "a")).rows).toHaveLength(3);
  });

  it("dismissing closes the report, and deleting an account clears reports both ways", async () => {
    const db = writableDb(world());
    await reportNickname(db as never, { reporterFanId: "a", leagueId: LID, nickname: "Bob", reason: "other" });
    const [row] = await reportsForAssociation(db as never, "bha");
    await decideReport(db as never, { associationId: "bha", reportId: row.reportId, action: "dismiss", by: "u" });
    expect((await reportsForAssociation(db as never, "bha"))[0].status).toBe("dismissed");
    await removeFanFromModeration(db as never, "b");
    expect(await reportsForAssociation(db as never, "bha")).toEqual([]);
  });
});
