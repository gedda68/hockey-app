import { describe, expect, it } from "vitest";
import type { Db } from "mongodb";
import { RETENTION_RULES, problemReportCutoff } from "@/lib/retention/schedule";
import { runOperationalRetention } from "@/lib/retention/run";
import { RETENTION_YEARS } from "@/lib/privacy/rules";

describe("retention schedule", () => {
  it("reads its periods from the real settings", () => {
    expect(RETENTION_RULES.find((r) => r.id === "members")!.keep).toContain(`${RETENTION_YEARS} years`);
    expect(new Set(RETENTION_RULES.map((r) => r.id)).size).toBe(RETENTION_RULES.length);
  });
  it("keeps the audit trail and competition records out of automatic deletion", () => {
    for (const id of ["audit", "competition"]) expect(RETENTION_RULES.find((r) => r.id === id)!.how).toBe("kept");
  });
  it("clears only resolved reports older than twelve months", async () => {
    const now = new Date("2026-12-17T00:00:00Z");
    expect(problemReportCutoff(now).slice(0, 10)).toBe("2025-12-17");
    let seen: unknown;
    const db = { collection: () => ({ deleteMany: async (f: unknown) => { seen = f; return { deletedCount: 3 }; }, countDocuments: async () => 5 }) } as unknown as Db;
    expect(await runOperationalRetention(db, now)).toEqual({ problemReports: 3, dryRun: false });
    expect(seen).toMatchObject({ status: "resolved" });
    expect(await runOperationalRetention(db, now, true)).toEqual({ problemReports: 5, dryRun: true });
  });
});
