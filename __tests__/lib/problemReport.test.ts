import { describe, expect, it } from "vitest";
import { cleanAgent, cleanPath, ProblemInput, reportEmail } from "@/lib/support/problemReport";

describe("problem report", () => {
  it("keeps only the path of the page", () => {
    expect(cleanPath("/clubs/chc/fixtures?token=abc#x")).toBe("/clubs/chc/fixtures");
    expect(cleanPath("https://chc.example.com/news/1?email=a@b.c")).toBe("/news/1");
    expect(cleanPath("javascript:alert(1)")).toBe("");
    expect(cleanPath(undefined)).toBe("");
  });
  it("trims the browser string to plain characters", () => {
    expect(cleanAgent("Mozilla\u0000é/5.0 " + "x".repeat(300)).length).toBe(160);
  });
  it("needs a real message and a known kind", () => {
    expect(ProblemInput.safeParse({ message: "no" }).success).toBe(false);
    expect(ProblemInput.safeParse({ message: "The ladder won't load", kind: "nope" }).success).toBe(false);
    expect(ProblemInput.parse({ message: "The ladder won't load" }).kind).toBe("other");
  });
  it("escapes what people typed in the email", () => {
    const m = reportEmail({ kind: "broken", message: "<script>alert(1)</script>", path: "/x" }, "https://a/admin/problem-reports");
    expect(m.html).not.toContain("<script>");
    expect(m.text).toContain("Page: /x");
    expect(m.subject).toMatch(/Problem reported/);
  });
});
