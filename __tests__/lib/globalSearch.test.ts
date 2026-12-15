import { describe, expect, it } from "vitest";
import { clubHits, flattenMenu, matchPages, memberHits } from "@/lib/admin/globalSearch";

const menu = [
  { label: "Members", href: "/admin/members", description: "People in your club", subItems: [{ label: "Import members", href: "/admin/members/import" }] },
  { label: "Fixtures", href: "/admin/fixtures" },
  { label: "Duplicate", href: "/admin/members" },
  { label: "Soon", href: "#" },
];

describe("global search", () => {
  it("flattens sub-pages once and skips placeholders", () => {
    const flat = flattenMenu(menu);
    expect(flat.map((f) => f.href)).toEqual(["/admin/members", "/admin/members/import", "/admin/fixtures"]);
    expect(flat[1]!.parent).toBe("Members");
  });
  it("matches every word, names starting with the text first", () => {
    expect(matchPages(menu, "import mem").map((h) => h.href)).toEqual(["/admin/members/import"]);
    expect(matchPages(menu, "mem")[0]!.title).toBe("Members");
    expect(matchPages(menu, "zzz")).toEqual([]);
    expect(matchPages(menu, "  ")).toEqual([]);
  });
  it("shapes member and club hits", () => {
    const m = memberHits([{ memberId: "CHC-1", personalInfo: { firstName: "Ann", lastName: "Lee" }, membership: { clubName: "Chargers", status: "Active" } }, {}]);
    expect(m).toEqual([{ kind: "member", key: "member:CHC-1", title: "Ann Lee", subtitle: "CHC-1 · Chargers · Active", href: "/admin/members/CHC-1" }]);
    expect(clubHits([{ id: "chc", name: "Chargers" }, { name: "x" }])).toHaveLength(1);
    expect(memberHits(undefined)).toEqual([]);
  });
});
