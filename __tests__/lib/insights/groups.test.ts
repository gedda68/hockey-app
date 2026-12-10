import { describe, expect, it } from "vitest";
import { groupOfKind, groupTabs, INSIGHT_GROUPS, insightMenuItems, isGroupKey } from "@/lib/insights/groups";
import { KINDS } from "@/lib/insights/server";

describe("insight groups", () => {
  it("puts every report in exactly one group", () => {
    const all = INSIGHT_GROUPS.flatMap((g) => g.kinds);
    for (const k of [...KINDS, "archive"]) expect(all.filter((x) => x === k), k).toHaveLength(1);
    expect(new Set(all).size).toBe(all.length);
  });
  it("shows only the reports a person has, and only groups that have any", () => {
    const g = groupTabs(["sales", "counts", "safety", "archive"]);
    expect(g.map((x) => x.key)).toEqual(["money", "people", "safety", "saved"]);
    expect(g[0].kinds).toEqual(["sales"]);
  });
  it("never loses a report that is in no group", () => {
    expect(groupTabs(["sales", "brand-new"]).at(-1)).toMatchObject({ key: "more", kinds: ["brand-new"] });
  });
  it("gives the menu one entry per group, opening the page on that group", () => {
    const items = insightMenuItems();
    expect(items).toHaveLength(INSIGHT_GROUPS.length);
    expect(items.every((i) => i.href.startsWith("/admin/insights?group=") && isGroupKey(i.href.split("=")[1]))).toBe(true);
    expect(groupOfKind("mostgames")).toBe("people");
  });
});
