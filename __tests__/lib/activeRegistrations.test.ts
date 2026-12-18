import { describe, it, expect } from "vitest";
import { findActiveRegistrations, countActiveRegistered } from "@/lib/registrations/activeRegistrations";

const fake = (data: Record<string, Record<string, unknown>[]>) => ({
  collection: (name: string) => ({
    find: (f: { status?: { $in: string[] } }) => ({
      limit: () => ({ toArray: async () => (data[name] ?? []).filter((r) => !f.status || f.status.$in.includes(String(r.status))) }),
    }),
  }),
}) as never;

describe("active registrations", () => {
  const db = fake({
    "club-registrations": [
      { memberId: "m1", clubId: "c1", seasonYear: 2026, status: "active" },
      { memberId: "m2", clubId: "c1", seasonYear: 2026, status: "inactive" },
      { memberId: "m3", clubId: "c1", seasonYear: 2026, status: "active" },
      { memberId: "m3", clubId: "c2", seasonYear: 2026, status: "active" },
    ],
    registrations: [
      { memberId: "m1", clubId: "c1", seasonYear: "2026", status: "financial" },
      { memberId: "m4", clubId: "c1", seasonYear: 2026, status: "Active" },
    ],
  });
  it("reads both collections and ignores inactive ones", async () => {
    const rows = await findActiveRegistrations(db, {});
    expect(rows.map((r) => r.memberId).sort()).toEqual(["m1", "m3", "m3", "m4"]);
  });
  it("counts a person once, even in two clubs", async () => {
    expect(await countActiveRegistered(db, {})).toBe(3);
  });
  it("works when only the club registrations collection has data", async () => {
    const only = fake({ "club-registrations": [{ memberId: "a", clubId: "c", seasonYear: 2026, status: "active" }] });
    expect(await countActiveRegistered(only, {})).toBe(1);
  });
});
