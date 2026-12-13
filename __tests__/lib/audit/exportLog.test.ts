import { describe, it, expect } from "vitest";
import { brisbaneDay, buildExportFilter, classifyDownload, logToCsv, monthsBefore, resolveRange, sanitiseFilters, summarise, type ExportEntry } from "@/lib/audit/exportLog";

const h = (o: Record<string, string>) => ({ get: (n: string) => o[n.toLowerCase()] ?? null });

describe("what counts as a download", () => {
  it("recognises attachments and file types", () => {
    expect(classifyDownload(h({ "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="a.csv"' }))).toEqual({ format: "csv", filename: "a.csv" });
    expect(classifyDownload(h({ "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": "attachment; filename=b.xlsx" }))?.format).toBe("xlsx");
    expect(classifyDownload(h({ "content-type": "application/json", "content-disposition": 'attachment; filename="x.json"' }))?.format).toBe("json");
    expect(classifyDownload(h({ "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="x.zip"' }))?.format).toBe("zip");
    expect(classifyDownload(h({ "content-type": "application/octet-stream", "content-disposition": "attachment" }))?.format).toBe("other");
  });
  it("treats an inline csv as a download but ordinary data as not", () => {
    expect(classifyDownload(h({ "content-type": "text/csv" }))?.format).toBe("csv");
    expect(classifyDownload(h({ "content-type": "application/json" }))).toBeNull();
    expect(classifyDownload(h({ "content-type": "text/html" }))).toBeNull();
  });
});

describe("filters kept with an entry", () => {
  it("keeps useful query values and drops anything credential-like", () => {
    expect(sanitiseFilters(new URLSearchParams("year=2026&from=2026-01-01&token=abc&apiKey=z&secret=1&code=9&format=csv"))).toEqual({ year: "2026", from: "2026-01-01", format: "csv" });
  });
});

describe("date ranges", () => {
  const now = new Date("2026-12-13T08:00:00Z"); // 6pm Brisbane
  it("works out Brisbane's day", () => { expect(brisbaneDay(new Date("2026-12-13T15:00:00Z"))).toBe("2026-12-14"); });
  it("gives the standard last 3, 6 and 12 months ending today", () => {
    expect(resolveRange({ range: "3m" }, now)).toEqual({ ok: true, from: "2026-09-13", to: "2026-12-13", range: "3m" });
    expect(resolveRange({ range: "6m" }, now)).toMatchObject({ from: "2026-06-13" });
    expect(resolveRange({ range: "12m" }, now)).toMatchObject({ from: "2025-12-13" });
  });
  it("defaults to 3 months, and 'all' has no dates", () => {
    expect(resolveRange({}, now)).toMatchObject({ from: "2026-09-13", range: "3m" });
    expect(resolveRange({ range: "all" }, now)).toEqual({ ok: true, range: "all" });
  });
  it("two dates beat a preset, either may be open, and bad ones are refused", () => {
    expect(resolveRange({ range: "12m", from: "2026-01-01", to: "2026-03-31" }, now)).toEqual({ ok: true, from: "2026-01-01", to: "2026-03-31", range: "custom" });
    expect(resolveRange({ from: "2026-01-01" }, now)).toEqual({ ok: true, from: "2026-01-01", to: undefined, range: "custom" });
    expect(resolveRange({ from: "2026-04-01", to: "2026-03-01" }, now).ok).toBe(false);
    expect(resolveRange({ from: "31/12/2026" }, now).ok).toBe(false);
  });
  it("steps back by calendar months, clamping the end of short months", () => {
    expect(monthsBefore("2026-05-31", 3)).toBe("2026-02-28");
    expect(monthsBefore("2024-03-31", 1)).toBe("2024-02-29");
    expect(monthsBefore("2026-01-15", 3)).toBe("2025-10-15");
  });
});

describe("who may see what", () => {
  const check = { associationOk: async (id: string) => id === "city", clubOk: async (id: string) => id === "chc", clubsOfAssociation: async () => ["chc", "xyz"] };
  it("limits association admins to their association and its clubs", async () => {
    const r = await buildExportFilter({ role: "association-admin", associationId: "city" }, {}, check);
    expect(r.ok && JSON.stringify(r.filter)).toContain('"scope.clubId":{"$in":["chc","xyz"]}');
    expect(await buildExportFilter({ role: "association-admin", associationId: "city" }, { associationId: "other" }, check)).toMatchObject({ ok: false, status: 403 });
  });
  it("limits club admins to their club, and refuses everyone else", async () => {
    const r = await buildExportFilter({ role: "club-admin", clubId: "chc" }, {}, check);
    expect(r.ok && JSON.stringify(r.filter)).toContain('"actorScope.clubId":"chc"');
    expect(await buildExportFilter({ role: "coach" }, {}, check)).toMatchObject({ ok: false, status: 403 });
    expect(await buildExportFilter({ role: "club-admin", clubId: "chc" }, { clubId: "zzz" }, check)).toMatchObject({ ok: false, status: 403 });
  });
  it("lets a platform admin see everything and narrow by any filter, dates in Brisbane time", async () => {
    const all = await buildExportFilter({ role: "super-admin" }, {}, check);
    expect(all).toEqual({ ok: true, filter: {} });
    const r = await buildExportFilter({ role: "super-admin" }, { from: "2026-01-01", to: "2026-03-31", person: "a.b+c", report: "committee-report", format: "csv", level: "personal", role: "association-admin", text: "fees" }, check);
    const s = r.ok ? JSON.stringify(r.filter) : "";
    expect(s).toContain("2026-01-01T00:00:00+10:00");
    expect(s).toContain("2026-03-31T23:59:59.999+10:00");
    expect(s).toContain("a\\\\.b\\\\+c"); // regex characters in the person search are escaped
    for (const part of ['"report":"committee-report"', '"format":"csv"', '"level":"personal"', '"role":"association-admin"']) expect(s).toContain(part);
    // an unknown file type or sensitivity is ignored rather than matching nothing
    const odd = await buildExportFilter({ role: "super-admin" }, { format: "exe", level: "huge" }, check);
    expect(odd).toEqual({ ok: true, filter: {} });
  });
});

const e = (o: Partial<ExportEntry>): ExportEntry => ({ exportId: "x", at: "2026-12-01T01:00:00Z", userId: "u1", userEmail: "a@x.org", userName: "Ann", role: "association-admin", report: "r1", reportLabel: "Report one", level: "counts", format: "csv", path: "/p", ...o });
describe("summary and file", () => {
  it("counts by report, person, type, sensitivity and day", () => {
    const s = summarise([e({ bytes: 100, rows: 5 }), e({ level: "personal", bytes: 50, rows: 2 }), e({ userId: "u2", userEmail: "b@x.org", userName: "Bob", report: "r2", reportLabel: "Report two", level: "sensitive", format: "xlsx", at: "2026-12-02T01:00:00Z" })]);
    expect(s).toMatchObject({ total: 3, people: 2, bytes: 150, rows: 7, personal: 2 });
    expect(s.byReport[0]).toEqual({ report: "r1", label: "Report one", count: 2 });
    expect(s.byPerson[0]).toEqual({ person: "Ann (a@x.org)", count: 2, personal: 1 });
    expect(s.byLevel[0].level).toBe("sensitive");
    expect(s.byDay.map((d) => d.day)).toEqual(["2026-12-01", "2026-12-02"]);
  });
  it("writes a spreadsheet file that can't run a formula", () => {
    const csv = logToCsv([e({ userName: "=HYPERLINK(\"x\")", filters: { year: "2026" }, bytes: 2048, rows: 3 })]);
    const [head, row] = csv.split("\n");
    expect(head).toContain("When (Brisbane)");
    expect(row).toContain("\"'=HYPERLINK(");
    expect(row).toContain("year=2026");
    expect(row).toContain(",2,");
  });
});
