import { describe, expect, it } from "vitest";
import { selectorViewTeams } from "@/lib/rsvp/access";

const db = (rows: unknown[]) => ({ collection: () => ({ find: () => ({ project: undefined, limit: () => ({ toArray: async () => rows }) }) }) }) as never;
const rows = [{ teamId: "t1", clubId: "c1", name: "U12" }, { teamId: "t2", clubId: "c1", displayName: "Open Men" }];

describe("selectorViewTeams", () => {
  it("gives a team selector their club's teams to look at", async () => {
    const t = await selectorViewTeams({ role: "team-selector", clubId: "c1" } as never, db(rows));
    expect(t.map((x) => x.name)).toEqual(["U12", "Open Men"]);
  });
  it("gives nobody else anything, nor a selector with no club", async () => {
    expect(await selectorViewTeams({ role: "coach", clubId: "c1" } as never, db(rows))).toEqual([]);
    expect(await selectorViewTeams({ role: "team-selector" } as never, db(rows))).toEqual([]);
  });
});
