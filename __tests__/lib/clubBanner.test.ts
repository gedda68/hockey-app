import { describe, expect, it } from "vitest";
import { clubBannerOwnsTop } from "@/lib/tenant/clubBanner";

const club = { kind: "club" as const };

describe("clubBannerOwnsTop", () => {
  it("is true on every public page of a club portal", () => {
    for (const p of ["/", "/news", "/clubs/chc/register", "/competitions/matches", "/login"])
      expect(clubBannerOwnsTop(club, p)).toBe(true);
  });
  it("is false on admin pages, association portals and no tenant", () => {
    expect(clubBannerOwnsTop(club, "/admin/players")).toBe(false);
    expect(clubBannerOwnsTop({ kind: "association" }, "/")).toBe(false);
    expect(clubBannerOwnsTop(null, "/")).toBe(false);
  });
});
