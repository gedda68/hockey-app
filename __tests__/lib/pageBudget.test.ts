import { describe, expect, it } from "vitest";
import { bucketOf, EDGES, METRICS, normalisePath, percentile, verdict } from "@/lib/perf/budget";

describe("page speed budget", () => {
  it("files a value in the right bucket", () => {
    expect(bucketOf("LCP", 400)).toBe(0);
    expect(bucketOf("LCP", 2500)).toBe(4);
    expect(bucketOf("LCP", 99999)).toBe(EDGES.LCP.length);
    expect(bucketOf("CLS", 0.05)).toBe(2);
  });
  it("reads the 75th percentile from a histogram", () => {
    // 100 visits: 60 in the first bucket, 20 in the second, 20 in the fifth → 75% reached in the second bucket
    expect(percentile("LCP", [60, 20, 0, 0, 20])).toBe(1000);
    expect(percentile("LCP", [0, 0, 0, 0, 0])).toBeNull();
    expect(percentile("LCP", [1, 0, 0, 0, 0, 0, 0, 0, 0, 9])).toBe(EDGES.LCP[EDGES.LCP.length - 1] * 2);
  });
  it("judges against Google's limits", () => {
    expect(verdict("LCP", 2400)).toBe("good");
    expect(verdict("LCP", 3500)).toBe("needs-work");
    expect(verdict("LCP", 5000)).toBe("poor");
    expect(verdict("INP", null)).toBe("no-data");
    expect(METRICS).toHaveLength(5);
  });
  it("turns pages into patterns and drops queries and ids", () => {
    expect(normalisePath("/clubs/chc/news?token=abc#x")).toBe("/clubs/chc/news");
    expect(normalisePath("/competitions/12345/matches")).toBe("/competitions/:id/matches");
    expect(normalisePath("/admin/members/3f2a9c1e-77aa-4b1c-9d00-aabbccddeeff")).toBe("/admin/members/:id");
    expect(normalisePath("https://x.example.com/play/")).toBe("/play");
    expect(normalisePath("javascript:1")).toBe("");
    expect(normalisePath("")).toBe("");
  });
});
