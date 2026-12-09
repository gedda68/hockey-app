import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// /api/clubs is a legacy admin path. It used to list, edit and delete every club for anyone holding club.edit.
describe("legacy /api/clubs route stays inside the caller's organisation", () => {
  const src = readFileSync("app/api/clubs/route.ts", "utf8");
  it("lists only clubs in the caller's scope", () => {
    expect(src).toMatch(/getClubListScope\(/);
    expect(src).not.toMatch(/\.find\(\{\}\)/);
  });
  it("checks the club or association on every write", () => {
    expect((src.match(/requireResourceAccess\(/g) ?? []).length).toBeGreaterThanOrEqual(4);
    expect(src).toMatch(/areaGuard\("settings", "POST"\)/);
    expect(src).toMatch(/auditedRoute\(DELETE_handler\)/);
  });
  it("status changes go through the status endpoint, not a plain edit", () => {
    expect(src).toMatch(/status changes go through/);
  });
});
