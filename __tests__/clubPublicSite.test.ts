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
