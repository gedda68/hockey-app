/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { sessionCoversOrg, eventOwner, type ScopeSession } from "@/lib/access/orgScope";
import { fakeMongo } from "../helpers/fakeMongo";

const superAdmin: ScopeSession = { role: "super-admin" };
const assocA: ScopeSession = { role: "association-admin", associationId: "assoc-a" };
const clubA: ScopeSession = { role: "club-admin", clubId: "club-a", clubSlug: "club-a-slug", associationId: "assoc-a" };
const clubB: ScopeSession = { role: "club-admin", clubId: "club-b", clubSlug: "club-b-slug", associationId: "assoc-b" };
// Signed in as a player at club D, then switched to club admin at club A: the old list still names the player role at D.
const switchedUp: ScopeSession = { role: "club-admin", clubId: "club-a", associationId: "assoc-a", scopedRoles: [{ role: "player", scopeType: "club", scopeId: "club-d" }] };
// Signed in as club admin at A, then switched to player at club D: the old list still names the admin role at A.
const switchedDown: ScopeSession = { role: "player", clubId: "club-d", associationId: "assoc-d", scopedRoles: [{ role: "club-admin", scopeType: "club", scopeId: "club-a" }] };

describe("one rule for who covers an organisation", () => {
  it("super-admin covers everything", () => {
    expect(sessionCoversOrg(superAdmin, { type: "club", id: "any" })).toBe(true);
    expect(sessionCoversOrg(superAdmin, { type: "association", id: "any" })).toBe(true);
  });
  it("a club admin covers their own club (by id or slug) and nothing else", () => {
    expect(sessionCoversOrg(clubA, { type: "club", id: "club-a" })).toBe(true);
    expect(sessionCoversOrg(clubA, { type: "club", id: "club-a-slug" })).toBe(true);
    expect(sessionCoversOrg(clubA, { type: "club", id: "club-b" })).toBe(false);
    expect(sessionCoversOrg(clubB, { type: "club", id: "club-a" })).toBe(false);
  });
  it("a club admin does not cover their own association", () => {
    expect(sessionCoversOrg(clubA, { type: "association", id: "assoc-a" })).toBe(false);
  });
  it("a club admin cannot reach a club under the same association", () => {
    expect(sessionCoversOrg(clubA, { type: "club", id: "club-sibling" }, "assoc-a")).toBe(false);
  });
  it("an association admin covers their association and its clubs, not another association's", () => {
    expect(sessionCoversOrg(assocA, { type: "association", id: "assoc-a" })).toBe(true);
    expect(sessionCoversOrg(assocA, { type: "association", id: "assoc-b" })).toBe(false);
    expect(sessionCoversOrg(assocA, { type: "club", id: "club-a" }, "assoc-a")).toBe(true);
    expect(sessionCoversOrg(assocA, { type: "club", id: "club-b" }, "assoc-b")).toBe(false);
    expect(sessionCoversOrg(assocA, { type: "club", id: "club-x" }, null)).toBe(false);
  });
  it("only the role being used counts: a role held in another club adds nothing (switching organisation)", () => {
    expect(sessionCoversOrg(switchedUp, { type: "club", id: "club-a" })).toBe(true);
    expect(sessionCoversOrg(switchedUp, { type: "club", id: "club-d" })).toBe(false); // the player role at D must not widen the admin role at A
    expect(sessionCoversOrg(switchedDown, { type: "club", id: "club-d" })).toBe(true);
    expect(sessionCoversOrg(switchedDown, { type: "club", id: "club-a" })).toBe(false); // the old admin role at A is not in use now
  });
  it("nobody and blank ids cover nothing", () => {
    expect(sessionCoversOrg(null, { type: "club", id: "club-a" })).toBe(false);
    expect(sessionCoversOrg(clubA, { type: "club", id: "" })).toBe(false);
  });
});

describe("who owns an event", () => {
  it("is the organisation named on it; a team's event belongs to the team's club", () => {
    expect(eventOwner({ organization: { type: "club", id: "club-a" } })).toEqual({ type: "club", id: "club-a" });
    expect(eventOwner({ organization: { type: "association", id: "assoc-a" } })).toEqual({ type: "association", id: "assoc-a" });
    expect(eventOwner({ organization: { type: "team", id: "t1" }, references: { clubId: "club-a" } })).toEqual({ type: "club", id: "club-a" });
    expect(eventOwner({ organization: { type: "team", id: "t1" } })).toBeNull();
    expect(eventOwner({})).toBeNull();
  });
});

// ── The events API: a club admin can't touch another club's events ─────────────────────────────────────────────
let session: any;
let data: Record<string, any[]>;
vi.mock("@/lib/auth/sessionFreshness", () => ({ getFreshSession: async () => session }));
vi.mock("@/lib/mongodb", () => ({
  default: Promise.resolve({ db: () => (globalThis as any).__db }),
  getDatabaseName: () => "x",
}));
const { guardEvent, sessionCoversOrgDb } = await import("@/lib/events/eventAccess");

beforeEach(() => {
  data = { clubs: [{ id: "club-a", slug: "club-a-slug", parentAssociationId: "assoc-a" }, { id: "club-b", slug: "club-b-slug", parentAssociationId: "assoc-b" }] };
  (globalThis as any).__db = fakeMongo(data);
});

const eventOf = (type: string, id: string) => ({ organization: { type, id } });
const status = async (e: object) => (await guardEvent(e))?.status ?? 200;

describe("events cross-club", () => {
  it.each([
    ["club A admin → own club's event", clubA, eventOf("club", "club-a"), 200],
    ["club A admin → club B's event", clubA, eventOf("club", "club-b"), 403],
    ["club A admin → their association's event", clubA, eventOf("association", "assoc-a"), 403],
    ["club B admin → club A's event", clubB, eventOf("club", "club-a"), 403],
    ["association A admin → club A's event", assocA, eventOf("club", "club-a"), 200],
    ["association A admin → club B's event", assocA, eventOf("club", "club-b"), 403],
    ["association A admin → association B's event", assocA, eventOf("association", "assoc-b"), 403],
    ["association A admin → own association's event", assocA, eventOf("association", "assoc-a"), 200],
    ["super admin → anything", superAdmin, eventOf("club", "club-b"), 200],
    ["club admin → an event with no owner", clubA, {}, 403],
    ["super admin → an event with no owner", superAdmin, {}, 200],
  ])("%s", async (_n, who, ev, want) => {
    session = who;
    expect(await status(ev as object)).toBe(want);
  });
  it("a signed-out request covers nothing", async () => {
    session = null;
    expect(await sessionCoversOrgDb({ type: "club", id: "club-a" })).toBe(false);
  });
});

// ── Menu, page and API agree about who may use the news and events tools ───────────────────────────────────────
import { canOpenAdminPath } from "@/lib/auth/adminRouteAccess";
import { MEDIA_CONTENT_ADMIN_ROLES } from "@/lib/auth/mediaContentRoles";
const ALL_ROLES = ["super-admin","association-admin","assoc-committee","assoc-coach","assoc-selector","assoc-registrar","assoc-competition","media-marketing","club-admin","club-committee","registrar","coach","manager","team-selector","volunteer","umpire","technical-official","player","member","parent"];
describe("menu / page / API agree", () => {
  it.each(["/admin/news", "/admin/events"])("%s: the roles the page lets in are the roles the API lets in", (path) => {
    const page = ALL_ROLES.filter((r) => canOpenAdminPath(path, [r]));
    expect(page.sort()).toEqual([...MEDIA_CONTENT_ADMIN_ROLES].sort());
  });
});

// ── Switching organisation: roles held elsewhere don't open pages here ─────────────────────────────────────────
import { activeScopedRoles, evaluateAdminRouteAccess } from "@/lib/auth/adminRouteAccess";
describe("pages after switching organisation", () => {
  const staleAdmin = { role: "player", clubId: "club-d", associationId: "assoc-d", scopedRoles: [{ role: "club-admin", scopeType: "club" as const, scopeId: "club-a" }] };
  it("a player (who signed in as a club admin elsewhere) can't open the accounts page", () => {
    // before the fix the stale admin entry opened it
    expect(evaluateAdminRouteAccess("/admin/accounts", staleAdmin)).toBe("allow"); // raw list: the leak
    expect(evaluateAdminRouteAccess("/admin/accounts", { ...staleAdmin, scopedRoles: activeScopedRoles(staleAdmin) })).toBe("deny");
  });
  it("keeps the entry for the role and organisation in use", () => {
    const s = { role: "club-admin", clubId: "club-a", scopedRoles: [{ role: "club-admin", scopeType: "club" as const, scopeId: "club-a" }, { role: "club-admin", scopeType: "club" as const, scopeId: "club-b" }] };
    expect(activeScopedRoles(s)).toEqual([{ role: "club-admin", scopeType: "club", scopeId: "club-a" }]);
    expect(evaluateAdminRouteAccess("/admin/accounts", { ...s, scopedRoles: activeScopedRoles(s) })).toBe("allow");
  });
  it("an association admin keeps their association entry; a global entry needs the same role", () => {
    expect(activeScopedRoles({ role: "association-admin", associationId: "assoc-a", scopedRoles: [{ role: "association-admin", scopeType: "association", scopeId: "assoc-a" }] })).toHaveLength(1);
    expect(activeScopedRoles({ role: "player", scopedRoles: [{ role: "super-admin", scopeType: "global" }] })).toHaveLength(0);
  });
});
