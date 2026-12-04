import { describe, expect, it } from "vitest";
import { searchClubMembers, clubRefsFor } from "@/lib/meetings/people";

function fakeDb(members: unknown[], clubs: unknown[] = []) {
  return {
    collection: (name: string) => ({
      find: (q: unknown) => ({
        sort: () => ({ limit: () => ({ toArray: async () => members }) }),
        limit: () => ({ toArray: async () => clubs }),
        _q: q,
      }),
    }),
  } as never;
}

describe("meeting people search", () => {
  it("returns members with a current flag and ignores short or club-less queries", async () => {
    const db = fakeDb([
      { memberId: "M1", personalInfo: { firstName: "Ann", lastName: "Lee" }, membership: { status: "Financial" } },
      { memberId: "M2", personalInfo: { firstName: "Bob", lastName: "Ray" }, membership: { status: "Lapsed" } },
    ]);
    const r = await searchClubMembers(db, ["chc"], "an");
    expect(r.map((x) => [x.memberId, x.current])).toEqual([["M1", true], ["M2", false]]);
    expect(await searchClubMembers(db, ["chc"], "a")).toEqual([]);
    expect(await searchClubMembers(db, [], "ann")).toEqual([]);
  });
  it("covers an association's clubs and the id itself", async () => {
    const db = fakeDb([], [{ id: "c1", slug: "chc" }]);
    expect((await clubRefsFor(db, "assoc")).sort()).toEqual(["assoc", "c1", "chc"]);
  });
});
