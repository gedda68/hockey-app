import { describe, expect, it } from "vitest";
import { clubBannerOwnsTop } from "@/lib/tenant/clubBanner";

const club = { kind: "club" as const, pathSlug: "chc" };

describe("clubBannerOwnsTop", () => {
  it("is true on the club home and its own pages", () => {
    expect(clubBannerOwnsTop(club, "/")).toBe(true);
    expect(clubBannerOwnsTop(club, "/clubs/chc")).toBe(true);
    expect(clubBannerOwnsTop(club, "/clubs/chc/register")).toBe(true);
  });
  it("is false for other pages, other clubs, associations and no tenant", () => {
    expect(clubBannerOwnsTop(club, "/news")).toBe(false);
    expect(clubBannerOwnsTop(club, "/clubs/other")).toBe(false);
    expect(clubBannerOwnsTop(club, "/clubs/chcx")).toBe(false);
    expect(clubBannerOwnsTop({ kind: "association" }, "/")).toBe(false);
    expect(clubBannerOwnsTop(null, "/")).toBe(false);
  });
});
