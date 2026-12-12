import { describe, it, expect } from "vitest";
import { orgChatsFromHoldings, type OrgInfo } from "@/lib/chat/orgGroups";

const orgs = new Map<string, OrgInfo>([
  ["club-chc", { orgType: "club", id: "club-chc", name: "Carina HC", associationId: "bha" }],
  ["bha", { orgType: "association", id: "bha", name: "Brisbane HA", associationId: "" }],
]);
const now = new Date("2026-12-12");

describe("committee and association chats", () => {
  it("puts a club committee member in their committee chat as an administrator, and in the association chat as a member", () => {
    const w = orgChatsFromHoldings([{ roleKey: "club:president", orgId: "club-chc", status: "active" }], orgs, now);
    expect(w.find((x) => x.groupId === "committee:club-chc")).toMatchObject({ kind: "committee", role: "moderator", clubId: "club-chc", associationId: "bha", name: "Carina HC · Committee" });
    expect(w.find((x) => x.groupId === "association:bha")).toMatchObject({ kind: "association", role: "member", name: "Brisbane HA · Clubs and committee" });
  });
  it("makes the association's own committee the administrators of the association chat", () => {
    const w = orgChatsFromHoldings([{ roleKey: "association:president-chair", orgId: "bha" }], orgs, now);
    expect(w.find((x) => x.groupId === "association:bha")?.role).toBe("moderator");
  });
  it("ignores ended or expired positions, players and unknown organisations", () => {
    expect(orgChatsFromHoldings([{ roleKey: "club:president", orgId: "club-chc", status: "ended" }], orgs, now)).toEqual([]);
    expect(orgChatsFromHoldings([{ roleKey: "club:president", orgId: "club-chc", expiresAt: "2026-01-01" }], orgs, now)).toEqual([]);
    expect(orgChatsFromHoldings([{ roleKey: "club:player", orgId: "club-chc" }], orgs, now)).toEqual([]);
    expect(orgChatsFromHoldings([{ roleKey: "club:president", orgId: "nowhere" }], orgs, now)).toEqual([]);
  });
});
