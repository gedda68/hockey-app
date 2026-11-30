import { describe, it, expect } from "vitest";
import { owingTo } from "@/lib/transfers/fees";

describe("owingTo", () => {
  const ids = new Set(["club-a", "assoc-1"]);
  it("adds up unpaid payments for the old club and associations", () => {
    const r = owingTo([
      { status: "pending", clubId: "club-a", amountCents: 5000 },
      { status: "failed", lineItems: [{ associationId: "assoc-1" }], amount: 20.5 },
      { status: "paid", clubId: "club-a", amountCents: 9999 },
      { status: "pending", clubId: "club-z", amountCents: 700 },
      { status: "cancelled", clubId: "club-a", amountCents: 100 },
    ], ids);
    expect(r.cents).toBe(7050);
    expect(r.to.sort()).toEqual(["assoc-1", "club-a"]);
  });
  it("is zero when nothing is owed", () => { expect(owingTo([{ status: "paid", clubId: "club-a", amountCents: 100 }], ids).cents).toBe(0); });
});
