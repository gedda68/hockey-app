import { describe, it, expect } from "vitest";
import { canLift, conflictsIn, inForce, validateRecord, type Order } from "@/lib/protection/orders";
import { blockIfKeptApart } from "@/lib/protection/server";

const o = (x: Partial<Order> = {}): Order => ({ orderId: "o1", protectedMemberId: "A", restrainedMemberId: "B", reference: "DVO 123", status: "active", recordedBy: "r1", recordedAt: "2026-01-01", ...x });
const NOW = new Date("2026-06-15T00:00:00Z");

describe("recording", () => {
  it("needs both people, different, and a reference", () => {
    expect(validateRecord({ protectedMemberId: "A", restrainedMemberId: "B", reference: "DVO 123" })).toBeNull();
    expect(validateRecord({ restrainedMemberId: "B", reference: "DVO 123" })).toMatch(/protected/);
    expect(validateRecord({ protectedMemberId: "A", reference: "DVO 123" })).toMatch(/names/);
    expect(validateRecord({ protectedMemberId: "A", restrainedMemberId: "A", reference: "DVO 123" })).toMatch(/themselves/);
    expect(validateRecord({ protectedMemberId: "A", restrainedMemberId: "B", reference: "x" })).toMatch(/reference/);
    expect(validateRecord({ protectedMemberId: "A", restrainedMemberId: "B", reference: "DVO 123", from: "2026-05-01", to: "2026-01-01" })).toMatch(/after/);
  });
});

describe("in force", () => {
  it("active, started, not ended; end date inclusive", () => {
    expect(inForce(o(), NOW)).toBe(true);
    expect(inForce(o({ status: "lifted" }), NOW)).toBe(false);
    expect(inForce(o({ from: "2026-07-01" }), NOW)).toBe(false);
    expect(inForce(o({ to: "2026-06-15" }), NOW)).toBe(true);
    expect(inForce(o({ to: "2026-06-14" }), NOW)).toBe(false);
  });
});

describe("conflicts", () => {
  it("both named people in the same group, either order, none otherwise", () => {
    expect(conflictsIn([o()], ["x", "A", "B"], NOW)).toHaveLength(1);
    expect(conflictsIn([o()], ["B", "A"], NOW)).toHaveLength(1);
    expect(conflictsIn([o()], ["A", "x"], NOW)).toHaveLength(0);
    expect(conflictsIn([o({ status: "lifted" })], ["A", "B"], NOW)).toHaveLength(0);
  });
});

describe("lifting", () => {
  it("a different reviewer, with a reason", () => {
    expect(canLift(o(), "r1", "confirmed lifted by the court")).toMatch(/different reviewer/);
    expect(canLift(o(), "r2", "short")).toMatch(/why/);
    expect(canLift(o(), "r2", "confirmed lifted by the court")).toBeNull();
    expect(canLift(o({ status: "lifted" }), "r2", "confirmed lifted by the court")).toMatch(/already/);
  });
});

describe("blocking a placement", () => {
  const dbWith = (rows: Order[]) => ({ collection: () => ({ find: (q: { protectedMemberId: { $in: string[] }; restrainedMemberId: { $in: string[] } }) => ({ toArray: async () => rows.filter((r) => q.protectedMemberId.$in.includes(r.protectedMemberId) && q.restrainedMemberId.$in.includes(r.restrainedMemberId)) }) }) }) as never;
  it("refuses without saying who or why", async () => {
    const res = await blockIfKeptApart(dbWith([o()]), ["A", "B", "C"], { place: "team_roster", resourceId: "r:0" });
    expect(res?.status).toBe(409);
    const body = await res!.json();
    expect(body.code).toBe("PLACEMENT_RESTRICTED");
    expect(JSON.stringify(body)).not.toMatch(/DVO|ord-|"A"|"B"/);
  });
  it("allows everyone else, and groups of one", async () => {
    expect(await blockIfKeptApart(dbWith([o()]), ["A", "C"], { place: "x", resourceId: "y" })).toBeNull();
    expect(await blockIfKeptApart(dbWith([o()]), ["A"], { place: "x", resourceId: "y" })).toBeNull();
  });
});
