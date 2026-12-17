import { describe, it, expect } from "vitest";
import { dropMisplacedPersonas } from "@/lib/auth/personaValidity";

const o = (role: string, scopeType: string) => ({ role, scopeType });

describe("misplaced personas", () => {
  it("drops an association role held at a club when it is also held at an association", () => {
    const r = dropMisplacedPersonas([o("association-admin", "club"), o("association-admin", "association"), o("club-admin", "club")]);
    expect(r).toEqual([o("association-admin", "association"), o("club-admin", "club")]);
  });
  it("keeps a misplaced role when it is the only way the person holds it", () => {
    expect(dropMisplacedPersonas([o("association-admin", "club")])).toEqual([o("association-admin", "club")]);
  });
  it("keeps roles that fit both levels", () => {
    const l = [o("umpire", "club"), o("umpire", "association"), o("coach", "team"), o("coach", "club")];
    expect(dropMisplacedPersonas(l)).toEqual(l);
  });
});

import { activePersonaKeyFromSession, primaryScopeOfSession } from "@/lib/auth/sessionPersona";
import type { SessionData } from "@/lib/auth/session";

describe("primary scope of a session", () => {
  const s = (o: Record<string, unknown>) => o as unknown as SessionData;
  it("an association administrator who also has a club is working at the association", () => {
    expect(primaryScopeOfSession(s({ role: "association-admin", clubId: "c1", associationId: "bha" }))).toEqual({ scopeType: "association", scopeId: "bha" });
    expect(activePersonaKeyFromSession(s({ role: "association-admin", clubId: "c1", associationId: "bha" }))).toBe("association-admin::association::bha");
  });
  it("a club role stays at the club, and a login with only an association is at the association", () => {
    expect(primaryScopeOfSession(s({ role: "club-admin", clubId: "c1", associationId: "bha" }))).toEqual({ scopeType: "club", scopeId: "c1" });
    expect(primaryScopeOfSession(s({ role: "umpire", associationId: "bha" }))).toEqual({ scopeType: "association", scopeId: "bha" });
  });
});
