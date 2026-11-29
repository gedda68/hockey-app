import { describe, it, expect, vi } from "vitest";

vi.mock("@/lib/auth/scopeGuard", () => ({
  // Grants access only to club "club-a" and association "assoc-1".
  assertScopeMatch: vi.fn(async (_s: unknown, type: string, id: string) =>
    (type === "club" && id === "club-a") || (type === "association" && id === "assoc-1")
      ? null
      : new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 })),
}));

import { decisionScope, guardNominationDecision, isOwnNomination } from "@/lib/nominations/decisionScope";

const session = (over: Record<string, unknown> = {}) => ({ userId: "u1", role: "club-admin", memberId: "m1", clubId: "club-a", ...over }) as never;

describe("decisionScope", () => {
  it("uses the window's owner, else the nominating club", () => {
    expect(decisionScope({ clubId: "club-b" }, { scopeType: "association", scopeId: "assoc-1" })).toEqual({ type: "association", id: "assoc-1" });
    expect(decisionScope({ clubId: "club-b" }, null)).toEqual({ type: "club", id: "club-b" });
    expect(decisionScope({}, null)).toBeNull();
  });
});

describe("guardNominationDecision", () => {
  it("lets a club admin decide a nomination in their own club window", async () => {
    expect(await guardNominationDecision(session(), { clubId: "club-a", nomineeId: "m9" }, { scopeType: "club", scopeId: "club-a" })).toBeNull();
  });
  it("blocks a club admin deciding another club's nomination", async () => {
    const r = await guardNominationDecision(session(), { clubId: "club-b", nomineeId: "m9" }, { scopeType: "club", scopeId: "club-b" });
    expect(r?.status).toBe(403);
  });
  it("blocks a club admin deciding an association rep-team nomination", async () => {
    const r = await guardNominationDecision(session(), { clubId: "club-a", nomineeId: "m9" }, { scopeType: "association", scopeId: "assoc-2" });
    expect(r?.status).toBe(403);
  });
  it("lets an association selector decide inside their association", async () => {
    expect(await guardNominationDecision(session({ role: "assoc-selector", clubId: null, associationId: "assoc-1" }), { clubId: "club-b", nomineeId: "m9" }, { scopeType: "association", scopeId: "assoc-1" })).toBeNull();
  });
  it("blocks roles that can't decide at all", async () => {
    const r = await guardNominationDecision(session({ role: "player" }), { clubId: "club-a", nomineeId: "m9" }, { scopeType: "club", scopeId: "club-a" });
    expect(r?.status).toBe(403);
  });
  it("blocks deciding your own nomination, even in scope", async () => {
    const r = await guardNominationDecision(session(), { clubId: "club-a", nomineeId: "m1" }, { scopeType: "club", scopeId: "club-a" });
    expect(r?.status).toBe(403);
  });
  it("super-admin may decide anything", async () => {
    expect(await guardNominationDecision(session({ role: "super-admin" }), { clubId: "x", nomineeId: "m1" }, null)).toBeNull();
  });
  it("refuses a nomination with no owning organisation", async () => {
    const r = await guardNominationDecision(session(), { nomineeId: "m9" }, null);
    expect(r?.status).toBe(409);
  });
});

describe("isOwnNomination", () => {
  it("matches on user id or member id", () => {
    expect(isOwnNomination({ userId: "u1", memberId: "m1" }, { nomineeId: "u1" })).toBe(true);
    expect(isOwnNomination({ userId: "u1", memberId: "m1" }, { memberId: "m1" })).toBe(true);
    expect(isOwnNomination({ userId: "u1", memberId: null }, { nomineeId: "m1" })).toBe(false);
  });
});
