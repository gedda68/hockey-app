import { describe, expect, it } from "vitest";
import { privacyClockReport } from "@/lib/insights/privacyClock";

const now = new Date("2027-03-20T00:00:00Z");
const req = (id: string, type: string, received: string, status: string, extra: object = {}) => ({ requestId: id, type, status, receivedAt: `${received}T00:00:00Z`, dueAt: new Date(Date.parse(`${received}T00:00:00Z`) + 30 * 86_400_000).toISOString(), steps: [], ...extra });

describe("privacyClockReport", () => {
  const r = privacyClockReport({ from: "2027-01-01", to: "2027-12-31", now, incidents: [], requests: [
    req("r1", "access", "2027-01-01", "completed", { completedAt: "2027-01-20T00:00:00Z" }),
    req("r2", "erasure", "2027-01-01", "completed", { completedAt: "2027-02-15T00:00:00Z" }),
    req("r3", "access", "2027-02-10", "in_progress", { identityVerified: true }),
    req("r4", "correction", "2027-03-01", "received"),
    req("r5", "access", "2027-01-05", "refused", { completedAt: "2027-01-10T00:00:00Z", refusal: { ground: "legal_obligation", reason: "tax records kept" } }),
  ] as never });
  it("counts open, overdue and due soon", () => {
    expect(r.totals).toMatchObject({ received: 5, open: 2, overdue: 1, unverified: 1 });
    expect(r.open[0]).toMatchObject({ requestId: "r3", state: "overdue" });
  });
  it("measures on-time closing and refusals", () => {
    expect(r.totals).toMatchObject({ closedInPeriod: 3, onTimePct: 66.7, refused: 1 });
    expect(r.refusals).toHaveLength(1);
  });
  it("lists open breaches against their assessment deadline", () => {
    const b = privacyClockReport({ from: "2027-01-01", to: "2027-12-31", now, requests: [], incidents: [{ incidentId: "i1", title: "Lost laptop", becameAwareAt: "2027-01-01T00:00:00Z", jurisdictions: ["AU"], status: "reported", steps: [] }] as never }).breaches;
    expect(b).toMatchObject({ open: 1, overdue: 1 });
  });
});
