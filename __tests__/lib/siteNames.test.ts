import { describe, expect, it } from "vitest";
import { headerTitleFor } from "@/lib/brand/siteNames";

describe("headerTitleFor", () => {
  it("uses the association's own saved site header name", () => {
    expect(headerTitleFor({ associationId: "gha", displayName: "Gold Coast Hockey Association", saved: " Gold Coast Hockey " })).toBe("Gold Coast Hockey");
    expect(headerTitleFor({ associationId: "bha", displayName: "Brisbane Hockey Association", saved: "Brisbane Hockey" })).toBe("Brisbane Hockey");
  });
  it("keeps Hockey Brisbane for BHA until it saves its own, otherwise the full name", () => {
    expect(headerTitleFor({ associationId: "bha", displayName: "Brisbane Hockey Association" })).toBe("Hockey Brisbane");
    expect(headerTitleFor({ associationId: "gha", displayName: "Gold Coast Hockey Association" })).toBe("Gold Coast Hockey Association");
    expect(headerTitleFor({ displayName: "Some Club", saved: "   " })).toBe("Some Club");
  });
  it("caps the length", () => {
    expect(headerTitleFor({ displayName: "x", saved: "a".repeat(200) })).toHaveLength(80);
  });
});
