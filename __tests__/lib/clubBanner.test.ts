import { describe, expect, it } from "vitest";
import { clubBannerOwnsTop } from "@/lib/tenant/clubBanner";

const club = { kind: "club" as const };

describe("clubBannerOwnsTop", () => {
  it("is true on every public page of a club portal", () => {
    for (const p of ["/", "/news", "/clubs/chc/register", "/competitions/matches", "/login"])
      expect(clubBannerOwnsTop(club, p)).toBe(true);
  });
  it("is true on a club's own pages from any host", () => {
    expect(clubBannerOwnsTop(null, "/clubs/chc")).toBe(true);
    expect(clubBannerOwnsTop({ kind: "association" }, "/clubs/chc/news")).toBe(true);
  });
  it("is false on admin pages, the clubs directory and other pages", () => {
    expect(clubBannerOwnsTop(club, "/admin/players")).toBe(false);
    expect(clubBannerOwnsTop({ kind: "association" }, "/")).toBe(false);
    expect(clubBannerOwnsTop(null, "/clubs")).toBe(false);
    expect(clubBannerOwnsTop(null, "/")).toBe(false);
  });
});
