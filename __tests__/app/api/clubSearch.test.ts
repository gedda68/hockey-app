import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const calls: { coll: string; filter: Record<string, unknown> }[] = [];
let clubDoc: Record<string, unknown> | null = { id: "club-chc" };

vi.mock("@/lib/mongodb", () => ({
  default: Promise.resolve({
    db: () => ({
      collection: (coll: string) => ({
        findOne: async (f: Record<string, unknown>) => { calls.push({ coll, filter: f }); return coll === "clubs" || coll === "associations" ? clubDoc : null; },
        find: (f: Record<string, unknown>) => {
          calls.push({ coll, filter: f });
          const c = { sort: () => c, limit: () => c, project: () => c, toArray: async () => (coll === "clubs" ? [{ id: "club-chc" }] : []) };
          return c;
        },
      }),
    }),
  }),
}));
vi.mock("@/lib/tenant/requestTenant", () => ({ getPublicTenantFromRequest: async () => null }));
vi.mock("@/lib/search/playerSearch", () => ({ searchPublicPlayers: vi.fn(async (_db: unknown, _q: string, o: { allowedClubIds: string[] | null }) => { calls.push({ coll: "players", filter: { allowed: o.allowedClubIds } }); return []; }) }));

import { GET } from "@/app/api/search/route";

const req = (qs: string) => new NextRequest(`http://localhost/api/search?${qs}`);
beforeEach(() => { calls.length = 0; clubDoc = { id: "club-chc" }; });

describe("club-scoped search", () => {
  it("looks at that club only: its news, its teams, its players, and never the club list", async () => {
    await GET(req("q=smith&club=chc"));
    expect(calls.find((c) => c.coll === "news")!.filter).toMatchObject({ scopeType: "club", scopeId: "club-chc", active: true });
    expect(calls.find((c) => c.coll === "teams")!.filter).toMatchObject({ clubId: { $in: ["club-chc"] } });
    expect(calls.find((c) => c.coll === "players")!.filter).toEqual({ allowed: ["club-chc"] });
    expect(calls.filter((c) => c.coll === "clubs").every((c) => "$or" in c.filter && !("name" in c.filter))).toBe(true);
    expect(calls.some((c) => c.coll === "clubs" && JSON.stringify(c.filter).includes("$regex"))).toBe(false);
  });
  it("finds only active clubs, and returns nothing for an unknown or inactive one", async () => {
    clubDoc = null;
    const r = await GET(req("q=smith&club=nope"));
    expect(((await r.json()) as { results: unknown[] }).results).toEqual([]);
    expect(calls.find((c) => c.coll === "clubs")!.filter).toMatchObject({ active: true });
    expect(calls.some((c) => c.coll === "news")).toBe(false);
  });
  it("ignores the club and the site's own host when Everywhere is chosen", async () => {
    await GET(req("q=smith&club=chc&all=1"));
    expect(calls.some((c) => c.coll === "clubs" && "$or" in c.filter && JSON.stringify(c.filter).includes("chc") && !JSON.stringify(c.filter).includes("$regex"))).toBe(false);
    expect(calls.find((c) => c.coll === "players")!.filter).toEqual({ allowed: null });
  });
  it("searches one association only when asked", async () => {
    clubDoc = { associationId: "bha" };
    await GET(req("q=smith&assoc=bha"));
    expect(calls.find((c) => c.coll === "news")!.filter).toMatchObject({ scopeType: "association", scopeId: "bha" });
  });
});
