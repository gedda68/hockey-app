import { describe, expect, it } from "vitest";
import { canMoveService, validService } from "@/lib/payments/paidServices";

describe("validService", () => {
  const good = { payeePersonId: "M1", kind: "coaching", description: "U12 coaching", amountCents: 12000, serviceDate: "2026-11-02" };
  it("accepts a proper service", () => { expect(validService(good).ok).toBe(true); });
  it("rejects missing or bad fields", () => {
    expect(validService({ ...good, payeePersonId: "" }).ok).toBe(false);
    expect(validService({ ...good, description: " " }).ok).toBe(false);
    expect(validService({ ...good, kind: "gardening" }).ok).toBe(false);
    expect(validService({ ...good, amountCents: 0 }).ok).toBe(false);
    expect(validService({ ...good, serviceDate: "yesterday" }).ok).toBe(false);
  });
});
describe("canMoveService", () => {
  it("only moves forward, and paid is final", () => {
    expect(canMoveService("pending", "approved")).toBe(true);
    expect(canMoveService("approved", "paid")).toBe(true);
    expect(canMoveService("pending", "paid")).toBe(false);
    expect(canMoveService("paid", "cancelled")).toBe(false);
  });
});
