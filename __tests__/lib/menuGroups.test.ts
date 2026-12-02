import { describe, expect, it } from "vitest";
import { activeGroupKey, buildMenuForUser, groupMenuBySection, PINNED_SECTIONS } from "@/lib/admin/buildMenu";

const user = (role: string) => ({ role, clubId: "c1", clubSlug: "chc", associationId: "bha", scopedRoles: [], username: "x" }) as never;

describe("grouped sidebar", () => {
  const groups = groupMenuBySection(buildMenuForUser(user("club-admin")));
  it("keeps the organisation and dashboard as pinned links and groups the rest", () => {
    expect(groups.filter((g) => PINNED_SECTIONS.has(g.key)).map((g) => g.key)).toEqual(["workspace", "overview"]);
    expect(groups.filter((g) => !PINNED_SECTIONS.has(g.key)).length).toBeGreaterThanOrEqual(6);
  });
  it("opens the group that holds the current page, including sub pages", () => {
    expect(activeGroupKey(groups, "/admin/players")).toBe("competition");
    expect(activeGroupKey(groups, "/admin/players/new")).toBe("competition");
    expect(activeGroupKey(groups, "/admin/umpires")).toBe("competition");
    expect(activeGroupKey(groups, "/admin/nowhere")).toBeNull();
  });
  it("a player's menu is small and has no admin groups", () => {
    const p = groupMenuBySection(buildMenuForUser(user("player")));
    const keys = p.map((g) => g.key);
    expect(keys).not.toContain("finance");
    expect(keys).not.toContain("governance");
    expect(p.reduce((n, g) => n + g.items.length, 0)).toBeLessThan(25);
  });
});
