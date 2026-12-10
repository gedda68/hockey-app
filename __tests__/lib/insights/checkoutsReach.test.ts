import { describe, expect, it } from "vitest";
import { checkoutReport } from "@/lib/insights/checkouts";
import { reachReport } from "@/lib/insights/reach";

const now = new Date("2027-03-10T12:00:00Z");
describe("checkoutReport", () => {
  const at = (d: string) => new Date(d);
  const r = checkoutReport({ from: "2027-03-01", to: "2027-03-31", now, paymentStatus: new Map([["p2", "paid"], ["p3", "pending"]]), attempts: [
    { attemptId: "a1", method: "stripe", totalCents: 5000, status: "paid", createdAt: at("2027-03-02T01:00:00Z"), paymentIds: ["p1"] },
    { attemptId: "a2", method: "stripe", totalCents: 3000, status: "started", createdAt: at("2027-03-03T01:00:00Z"), paymentIds: ["p2"] },
    { attemptId: "a3", method: "paypal", totalCents: 2000, status: "started", createdAt: at("2027-03-04T01:00:00Z"), paymentIds: ["p3"] },
    { attemptId: "a4", method: "paypal", totalCents: 900, status: "started", createdAt: at("2027-03-10T11:30:00Z"), paymentIds: ["p4"] },
    { attemptId: "a5", method: "stripe", totalCents: 100, status: "paid", createdAt: at("2027-02-01T00:00:00Z"), paymentIds: ["p5"] },
  ] });
  it("separates paid, abandoned and in progress", () => {
    expect(r.totals).toMatchObject({ started: 4, paid: 1, abandoned: 2, inProgress: 1, completionPct: 33.3, abandonedCents: 5000, recoveredCents: 3000, stillUnpaidCents: 2000 });
  });
  it("splits by method", () => {
    expect(r.byMethod.find((m) => m.method === "stripe")).toMatchObject({ started: 2, paid: 1, abandoned: 1, completionPct: 50 });
  });
});

describe("reachReport", () => {
  const d = (memberId: string, channel: "email" | "sms", status: "sent" | "failed", error?: string) => ({ memberId, channel, status, at: "2027-03-01T00:00:00Z", dedupeKey: "k1", category: "announcements", error });
  const r = reachReport({ from: "2027-03-01", to: "2027-03-31", deliveries: [d("a", "email", "sent"), d("b", "email", "failed", "Mailbox full"), d("c", "sms", "failed", "Mailbox full")], inbox: [
    { type: "x", createdAt: "2027-03-01T00:00:00Z", readAt: "2027-03-02T00:00:00Z" }, { type: "x", createdAt: "2027-03-01T00:00:00Z", readAt: "2027-03-20T00:00:00Z" }, { type: "y", createdAt: "2027-03-01T00:00:00Z", readAt: null }, { type: "y", createdAt: "2027-03-01T00:00:00Z" },
  ] });
  it("computes delivery and failure reasons", () => {
    expect(r.channels.find((c) => c.channel === "email")).toMatchObject({ sent: 1, failed: 1, successPct: 50 });
    expect(r.errors[0]).toEqual({ error: "Mailbox full", count: 2 });
  });
  it("computes in-app read rates", () => {
    expect(r.inApp).toMatchObject({ total: 4, read: 2, readPct: 50, readWithin2DaysPct: 25 });
  });
});
