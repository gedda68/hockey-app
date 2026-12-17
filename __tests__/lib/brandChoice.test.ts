// Which brand (club or association) the admin header and colours use follows the role the person is acting as.
import { describe, it, expect } from "vitest";
import { userShouldLoadAssocBrand, userShouldLoadClubBrand } from "@/lib/contexts/BrandContext";
import type { User } from "@/lib/auth/AuthContext";

const u = (o: Partial<User>) => ({ clubId: "c1", clubSlug: "allstars", associationId: "bha", scopedRoles: [], ...o }) as unknown as User;

describe("brand choice", () => {
  it("an association administrator who also holds club roles gets the association brand", () => {
    const user = u({ role: "association-admin", scopedRoles: [{ role: "club-admin", scopeType: "club", scopeId: "c1" }] as never });
    expect(userShouldLoadClubBrand(user)).toBe(false);
    expect(userShouldLoadAssocBrand(user)).toBe(true);
  });
  it("a club administrator still gets the club brand", () => {
    const user = u({ role: "club-admin" });
    expect(userShouldLoadClubBrand(user)).toBe(true);
    expect(userShouldLoadAssocBrand(user)).toBe(false);
  });
  it("a super admin gets neither", () => {
    expect(userShouldLoadAssocBrand(u({ role: "super-admin" }))).toBe(false);
  });
});
