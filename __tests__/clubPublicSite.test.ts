import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

const read = (p: string) => readFileSync(p, "utf8");

describe("public club site shows nothing sensitive", () => {
  const publicFiles = ["components/clubs/ClubSiteShell.tsx", "components/clubs/ClubPublicHome.tsx", "lib/public/clubSite.ts"];
  it("never links to member lists or settings and does not use the member stats", () => {
    for (const f of publicFiles) {
      const src = read(f);
      expect(src, f).not.toMatch(/\/members|\/players|\/coaches|\/settings/);
      expect(src, f).not.toMatch(/getClubMemberStats|collection\("members"\)/);
    }
  });
  it("staff-only club pages are behind the staff guard", () => {
    for (const dir of ["members", "players", "coaches", "teams/new", "teams/manage"]) {
      const layout = `app/(website)/clubs/[clubId]/${dir}/layout.tsx`;
      expect(existsSync(layout), layout).toBe(true);
      expect(read(layout)).toContain("requireClubStaffPage");
    }
  });
  it("both club entry points render the public home, not the old dashboard", () => {
    expect(read("app/(website)/page.tsx")).toContain("ClubPublicHome");
    expect(read("app/(website)/page.tsx")).not.toContain("ClubSiteDashboard");
    expect(read("app/(website)/clubs/[clubId]/page.tsx")).toContain("ClubPublicHome");
  });
});

describe("public pages always look signed out", () => {
  it("the public top bar has no logout, dashboard link or signed-in state", () => {
    const src = read("components/layout/TopNavbar.tsx");
    expect(src).not.toMatch(/useAuth|Logout|My dashboard|handleLogout/);
    expect(src).toContain('href="/login"');
  });
  it("a club portal shows one heading: the shell drops its logo and name there", () => {
    expect(read("components/clubs/ClubSiteShell.tsx")).toContain("onClubPortal");
    expect(read("app/(website)/page.tsx")).toContain("onClubPortal");
  });
});

describe("club portal fixtures and events are simple and read-only", () => {
  it("club hosts get the simple fixtures and events lists", () => {
    expect(read("app/(website)/competitions/matches/page.tsx")).toContain("ClubFixturesPublic");
    expect(read("app/(website)/competitions/events/page.tsx")).toContain("ClubEventsPublic");
  });
  it("the simple events list has no way to add or change events", () => {
    const src = read("components/clubs/ClubEventsPublic.tsx");
    expect(src).not.toMatch(/\/admin|New Event|onClick|fetch\(/);
  });
  it("the simple fixtures list only offers upcoming games and links to each match", () => {
    const src = read("components/clubs/ClubFixturesPublic.tsx");
    expect(src).toContain("homeScore == null");
    expect(src).toContain("matchHref");
  });
});

describe("match page on a club site", () => {
  it("shows only the match (no ladder quick links) and goes back to the club fixtures", () => {
    const src = read("app/(website)/competitions/matches/[matchId]/page.tsx");
    const club = src.slice(src.indexOf('tenant?.kind === "club"'), src.indexOf("const scId"));
    expect(club).toContain("PublicMatchCentreClient");
    expect(club).not.toContain("MatchQuickLinks");
    expect(club).toContain('backHref="/competitions/matches"');
  });
});
