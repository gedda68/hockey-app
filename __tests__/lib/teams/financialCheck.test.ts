import { describe, it, expect } from "vitest";
import type { Db } from "mongodb";
import { memberIsFinancial, notFinancial } from "@/lib/teams/financialCheck";

describe("financial and registered", () => {
  it("accepts active or financial, in any case, and this season or later", () => {
    expect(memberIsFinancial({ membership: { status: "Active" } }, 2026)).toBe(true);
    expect(memberIsFinancial({ membership: { status: "financial", seasonYear: 2026 } }, 2026)).toBe(true);
    expect(memberIsFinancial({ membership: { status: "active", seasonYear: 2025 } }, 2026)).toBe(false);
    expect(memberIsFinancial({ membership: { status: "Inactive" } }, 2026)).toBe(false);
    expect(memberIsFinancial({ membership: { status: "Pending" } }, 2026)).toBe(false);
    expect(memberIsFinancial(null, 2026)).toBe(false);
  });
  it("finds who is not, counting a current registration as enough", async () => {
    const rows: Record<string, Record<string, unknown>[]> = {
      members: [{ memberId: "a", membership: { status: "Active" } }, { memberId: "b", membership: { status: "Inactive" } }, { memberId: "c", membership: { status: "Inactive" } }],
      "club-registrations": [{ memberId: "c" }],
    };
    const db = { collection: (n: string) => ({ find: () => ({ limit: () => ({ toArray: async () => rows[n] ?? [] }), toArray: async () => rows[n] ?? [] }) }) } as unknown as Db;
    expect(await notFinancial(db, ["a", "b", "c", "d", "a"])).toEqual(["b", "d"]);
    expect(await notFinancial(db, [])).toEqual([]);
  });
});
