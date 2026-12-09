import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/mongodb", () => ({ default: Promise.resolve({}) }));
vi.mock("@/lib/data/matches", () => ({}));
vi.mock("@/lib/data/publicNews", () => ({}));
vi.mock("@/lib/events/visibility", () => ({}));
vi.mock("@/lib/public/clubSite", () => ({}));
vi.mock("@/lib/public/publicClubs", () => ({}));
vi.mock("@/lib/public/publicLeagues", () => ({}));

import { associationLogo } from "@/lib/public/portalFrame";

describe("associationLogo", () => {
  it("uses the logo the association saved", () => {
    expect(associationLogo({ associationId: "hq", branding: { logoUrl: "https://x/hq.png" } })).toBe("https://x/hq.png");
    expect(associationLogo({ associationId: "hq", branding: { logo: "/a.png", logoUrl: "/b.png" } })).toBe("/a.png");
    expect(associationLogo({ associationId: "hq", logo: "/c.png" })).toBe("/c.png");
  });
  it("otherwise looks for public/icons/associations/<id>.png", () => {
    expect(associationLogo({ associationId: "gha" })).toBe("/icons/associations/gha.png");
    expect(associationLogo({ associationId: "gha", branding: { logo: "  " } })).toBe("/icons/associations/gha.png");
  });
});

import { associationLogoCandidates } from "@/lib/public/portalFrame";
describe("associationLogoCandidates", () => {
  it("tries saved logo then every supported format", () => {
    const c = associationLogoCandidates({ associationId: "gha", branding: { logoUrl: "/x.png" } });
    expect(c[0]).toBe("/x.png");
    expect(c).toEqual(expect.arrayContaining(["/icons/associations/gha.jpg", "/icons/associations/gha.jpeg", "/icons/associations/gha.svg", "/icons/associations/gha.png"]));
  });
});
