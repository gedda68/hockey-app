import { describe, it, expect, vi, beforeEach } from "vitest";

const inserted: Record<string, unknown>[] = [];
vi.mock("@/lib/mongodb", () => ({ default: Promise.resolve({ db: () => ({ collection: () => ({ insertOne: async (d: Record<string, unknown>) => { inserted.push(d); }, createIndex: async () => "ok" }) }) }) }));
vi.mock("@/lib/dbName", () => ({ dbName: () => "t" }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => ({ userId: "u1", email: "a@x.org", name: "Ann", role: "association-admin", associationId: "city", clubId: null }) }));

import { auditedExport } from "@/lib/audit/auditedExport";

const csvRes = () => new Response("a,b\n1,2\n3,4\n", { headers: { "Content-Type": "text/csv", "Content-Disposition": 'attachment; filename="r.csv"' } });
const okCsv = async (r: Request, c?: unknown) => { void r; void c; return csvRes(); };
const jsonRes = async (r: Request) => { void r; return new Response("{}", { headers: { "Content-Type": "application/json" } }); };
const failRes = async (r: Request) => { void r; return new Response("no", { status: 403, headers: { "Content-Type": "text/csv" } }); };
const req = (url: string) => new Request(url, { headers: { "x-forwarded-for": "1.2.3.4", "user-agent": "t" } });
beforeEach(() => { inserted.length = 0; });

describe("auditedExport", () => {
  it("records who, what, filters and size for a download, and returns the file untouched", async () => {
    const h = auditedExport(okCsv, { report: "x", label: "X report", level: "personal" });
    const res = await h(req("https://a.test/api/admin/insights/association/city/report/counts?year=2026&token=abc"), { params: Promise.resolve({ scopeType: "association", scopeId: "city", kind: "counts" }) });
    expect(await res.text()).toBe("a,b\n1,2\n3,4\n");
    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ userId: "u1", userEmail: "a@x.org", role: "association-admin", report: "x", reportLabel: "X report", level: "personal", format: "csv", filename: "r.csv", rows: 3, ip: "1.2.3.4", scope: { associationId: "city" }, filters: { year: "2026" }, path: "/api/admin/insights/[scopeType]/[scopeId]/report/[kind]" });
    expect((inserted[0].filters as Record<string, string>).token).toBeUndefined();
    expect(inserted[0].bytes).toBe(12);
  });
  it("names the report from the request when asked", async () => {
    const h = auditedExport(okCsv, { report: (p) => `insight-${p.kind}`, label: "L", level: () => "counts" });
    await h(req("https://a.test/x"), { params: Promise.resolve({ kind: "money" }) });
    expect(inserted[0]).toMatchObject({ report: "insight-money", level: "counts" });
  });
  it("ignores ordinary data responses and failures", async () => {
    const json = auditedExport(jsonRes, { report: "x", label: "X", level: "counts" });
    await json(req("https://a.test/x"));
    const bad = auditedExport(failRes, { report: "x", label: "X", level: "counts" });
    await bad(req("https://a.test/x"));
    expect(inserted).toHaveLength(0);
  });
});
