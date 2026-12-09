import { describe, expect, it } from "vitest";
import { DEFAULT_TECH_ROLES, rolesInUse, slugKey, validEntryRoles, validRoleList } from "@/lib/officiating/technicalRegister";

describe("technical official roles", () => {
  it("starts with the standard roles", () => {
    expect(DEFAULT_TECH_ROLES.map((r) => r.label)).toEqual([
      "Competition Director", "Tournament Director", "Technical Officer", "Umpire Manager", "Assistant Umpires Manager",
      "Technical Manager", "Manager", "Timing Judge", "Videographer", "Technical Delegate", "Lead Umpires Manager",
    ]);
    expect(new Set(DEFAULT_TECH_ROLES.map((r) => r.key)).size).toBe(11);
  });
  it("makes stable keys from names", () => {
    expect(slugKey(" Assistant Umpires Manager ")).toBe("assistant-umpires-manager");
    expect(slugKey("Video Referee!")).toBe("video-referee");
  });
  it("accepts a clean list and rejects empty, duplicate and unusable names", () => {
    expect(validRoleList([{ label: " Timing  Judge " }, { label: "Video Referee" }])).toEqual({ ok: true, roles: [{ key: "timing-judge", label: "Timing Judge" }, { key: "video-referee", label: "Video Referee" }] });
    expect(validRoleList([]).ok).toBe(false);
    expect(validRoleList([{ label: "A" }, { label: "a" }]).ok).toBe(false);
    expect(validRoleList([{ label: "!!!" }]).ok).toBe(false);
    expect(validRoleList([{ label: "x".repeat(61) }]).ok).toBe(false);
  });
  it("lets a person hold several roles from the list, and no others", () => {
    expect(validEntryRoles(["timing-judge", "videographer", "timing-judge"], DEFAULT_TECH_ROLES)).toEqual({ ok: true, roleKeys: ["timing-judge", "videographer"] });
    expect(validEntryRoles([], DEFAULT_TECH_ROLES).ok).toBe(false);
    expect(validEntryRoles(["goalkeeper"], DEFAULT_TECH_ROLES).ok).toBe(false);
  });
  it("will not drop a role someone still holds", () => {
    const entries = [{ roleKeys: ["timing-judge", "manager"] }, { roleKeys: ["videographer"] }];
    expect(rolesInUse(entries, DEFAULT_TECH_ROLES)).toEqual([]);
    expect(rolesInUse(entries, DEFAULT_TECH_ROLES.filter((r) => r.key !== "videographer"))).toEqual(["videographer"]);
  });
});
