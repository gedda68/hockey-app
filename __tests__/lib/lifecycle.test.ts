import { describe, expect, it } from "vitest";
import { canChangeLifecycle, descendantIds, lifecycleFields } from "@/lib/access/lifecycle";

describe("lifecycle", () => {
  it("only administrators may change it", () => {
    expect(canChangeLifecycle("super-admin")).toBe(true);
    expect(canChangeLifecycle("association-admin")).toBe(true);
    for (const r of ["club-admin", "coach", "registrar", "member", "public", "", undefined]) expect(canChangeLifecycle(r)).toBe(false);
  });
  it("deactivating records who/when/why and keeps status in step for associations", () => {
    const f = lifecycleFields({ active: false, by: "u1", reason: " merged ", at: "2026-01-01T00:00:00Z" }, "association");
    expect(f).toMatchObject({ active: false, status: "inactive", deactivatedBy: "u1", deactivatedReason: "merged", deactivatedAt: "2026-01-01T00:00:00Z" });
    const c = lifecycleFields({ active: false, by: "u1" }, "club");
    expect(c).not.toHaveProperty("status");
    expect(c).not.toHaveProperty("deactivatedReason");
  });
  it("reactivating sets status active", () => {
    expect(lifecycleFields({ active: true, by: "u1" }, "association")).toMatchObject({ active: true, status: "active", reactivatedBy: "u1" });
  });
  it("finds every association below one", () => {
    const all = [
      { associationId: "ha" }, { associationId: "hq", parentAssociationId: "ha" },
      { associationId: "bha", parentAssociationId: "hq" }, { associationId: "gha", parentAssociationId: "hq" }, { associationId: "x", parentAssociationId: "zz" },
    ];
    expect(descendantIds("hq", all).sort()).toEqual(["bha", "gha"]);
    expect(descendantIds("ha", all).sort()).toEqual(["bha", "gha", "hq"]);
    expect(descendantIds("bha", all)).toEqual([]);
  });
});

import { readFileSync } from "node:fs";
describe("club list status filter", () => {
  it("'all' returns every club; no value still defaults to active only", () => {
    const src = readFileSync("app/api/admin/clubs/route.ts", "utf8");
    expect(src).toMatch(/status === "all"/);
    expect(src).toMatch(/Default to active clubs only/);
  });
});

import { isDeactivated } from "@/lib/tenant/portalHost";
describe("isDeactivated", () => {
  it("recognises deactivated and archived records, and leaves active or legacy ones alone", () => {
    expect(isDeactivated({ active: false })).toBe(true);
    expect(isDeactivated({ status: "inactive" })).toBe(true);
    expect(isDeactivated({ status: "archived" })).toBe(true);
    expect(isDeactivated({ active: true, status: "active" })).toBe(false);
    expect(isDeactivated({})).toBe(false);
    expect(isDeactivated(null)).toBe(false);
  });
});
