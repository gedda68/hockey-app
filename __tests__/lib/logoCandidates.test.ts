import { describe, expect, it } from "vitest";
import { associationLogoUrls, clubLogoUrls } from "@/lib/brand/logoCandidates";

describe("logoCandidates", () => {
  it("association: saved logo first, then every format by id", () => {
    const u = associationLogoUrls("gha", " /x.png ");
    expect(u[0]).toBe("/x.png");
    expect(u).toContain("/icons/associations/gha.svg");
    expect(u).toContain("/icons/associations/gha.jpeg");
  });
  it("club: tries SHORT upper-case and id, skipping blanks", () => {
    const u = clubLogoUrls(["lab", undefined, ""], null);
    expect(u[0]).toBe("/icons/clubs/LAB.png");
    expect(u).toContain("/icons/clubs/lab.jpg");
  });
});
