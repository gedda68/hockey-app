import { describe, expect, it } from "vitest";
import { OPEN_REGISTRATION_ROLES, loadOpenRegistration } from "@/lib/registration/openRegistration";

const dbOf = (club: Record<string, unknown> | null, assoc: Record<string, unknown> | null = null) => ({
  collection: (name: string) => ({ findOne: async () => (name === "clubs" ? club : assoc) }),
}) as never;

describe("open registration", () => {
  const club = { id: "chc", slug: "commercial-hockey", name: "Commercial Hockey Club", associationId: "bha", feeSchedule: [] };
  it("offers the standard roles for the coming season with no invite link", async () => {
    const r = await loadOpenRegistration(dbOf(club, { id: "bha", seasonStartMonth: 3 }), "commercial-hockey", new Date("2026-12-03T00:00:00Z"));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.clubId).toBe("chc");
      expect(r.seasonYear).toBe("2027");
      expect(r.roleOptions.map((o) => o.role)).toEqual(OPEN_REGISTRATION_ROLES);
    }
  });
  it("says so when the club is unknown or invite-only", async () => {
    expect(await loadOpenRegistration(dbOf(null), "nope")).toMatchObject({ ok: false, status: 404 });
    expect(await loadOpenRegistration(dbOf({ ...club, openRegistration: false }), "chc")).toMatchObject({ ok: false, status: 403 });
  });
});
