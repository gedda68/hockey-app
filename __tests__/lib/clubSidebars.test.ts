import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { brisbaneWeekOf, upcomingWeek } from "@/lib/public/weekWindow";

// Brisbane = UTC+10. Wed 2 Dec 2026 05:00 Brisbane = Tue 1 Dec 19:00 UTC.
const wed = new Date("2026-12-01T19:00:00Z");

describe("upcomingWeek", () => {
  it("returns every remaining game in the current Mon–Sun week, not just five", () => {
    const g = (iso: string) => ({ when: iso });
    const games = [
      g("2026-12-02T08:00:00Z"), g("2026-12-03T08:00:00Z"), g("2026-12-04T08:00:00Z"), g("2026-12-05T08:00:00Z"),
      g("2026-12-05T09:00:00Z"), g("2026-12-06T08:00:00Z"), g("2026-12-06T13:59:00Z"), // Sun 23:59 Brisbane
      g("2026-12-06T14:00:00Z"), // Mon 00:00 Brisbane: next week
    ];
    const r = upcomingWeek(games, wed);
    expect(r.games).toHaveLength(7);
    expect(r.isThisWeek).toBe(true);
  });
  it("skips played games and shows the next game week when this week is finished", () => {
    const r = upcomingWeek([{ when: "2026-11-30T08:00:00Z" }, { when: "2026-12-12T08:00:00Z" }, { when: "2026-12-13T08:00:00Z" }], wed);
    expect(r.games).toHaveLength(2);
    expect(r.isThisWeek).toBe(false);
    expect(new Date(r.weekStart!).toISOString()).toBe("2026-12-06T14:00:00.000Z"); // Mon 7 Dec 00:00 Brisbane
  });
  it("handles no upcoming games", () => {
    expect(upcomingWeek([], wed).games).toEqual([]);
  });
  it("week starts on Monday Brisbane time", () => {
    const w = brisbaneWeekOf(new Date("2026-12-06T13:00:00Z").getTime()); // Sun 6 Dec 23:00 Brisbane
    expect(new Date(w.start).toISOString()).toBe("2026-11-29T14:00:00.000Z"); // Mon 30 Nov 00:00 Brisbane
  });
});

describe("club site layout", () => {
  const banner = readFileSync("components/clubs/ClubBanner.tsx", "utf8");
  it("banner draws the menu from the club's resolved menu (default order is covered in clubSiteContent.test)", () => {
    expect(banner).toContain("items.map");
    expect(banner).toContain("resolveNav");
  });
  it("every club page gets both sidebars from the shell, and games link to their match page", () => {
    expect(readFileSync("components/clubs/ClubSiteShell.tsx", "utf8")).toContain("ClubPageFrame");
    expect(readFileSync("app/(website)/layout.tsx", "utf8")).toContain("ClubPageFrame");
    const frame = readFileSync("components/clubs/ClubPageFrame.tsx", "utf8");
    expect(frame).toContain("ClubLeftSidebar");
    expect(frame).toContain("ClubRightSidebar");
    const side = readFileSync("components/clubs/ClubSidebars.tsx", "utf8");
    expect(side).toContain("/competitions/matches/");
    expect(side.indexOf("<LiveScoresCard")).toBeLessThan(side.indexOf('title="Latest results"'));
    expect(side).not.toContain('title="Next games"');
    expect(readFileSync("components/clubs/LiveScoresCard.tsx", "utf8")).toContain("No games are live right now");
  });
});
