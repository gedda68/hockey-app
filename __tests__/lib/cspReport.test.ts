import { describe, expect, it } from "vitest";
import { parseCspReports } from "@/lib/security/cspReport";
import { CSP_REPORT_ONLY } from "@/lib/security/headers";

describe("csp reports", () => {
  it("reads the older format and keeps only the rule and the host", () => {
    expect(parseCspReports({ "csp-report": { "effective-directive": "script-src-elem", "blocked-uri": "https://evil.test/a/b.js?x=1", "document-uri": "http://club.test/members/123" } }))
      .toEqual([{ directive: "script-src-elem", blocked: "evil.test" }]);
  });
  it("reads the newer list format", () => {
    expect(parseCspReports([{ type: "csp-violation", body: { effectiveDirective: "img-src", blockedURL: "inline" } }, { type: "other" }]))
      .toEqual([{ directive: "img-src", blocked: "inline" }]);
  });
  it("ignores anything else", () => {
    expect(parseCspReports(null)).toEqual([]);
    expect(parseCspReports("x")).toEqual([]);
    expect(parseCspReports({})).toEqual([]);
  });
  it("is the report address the policy names", () => {
    expect(CSP_REPORT_ONLY).toContain("report-uri /api/public/csp-report");
  });
});
