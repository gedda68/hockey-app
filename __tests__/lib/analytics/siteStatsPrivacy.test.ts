import { describe, it, expect, vi, beforeEach } from "vitest";
import { canNamePlayer, namablePlayerIds } from "@/lib/analytics/namedPlayers";

const adult = { memberId: "ADU1", personalInfo: { dateOfBirth: "1990-05-05" } };
const child = { memberId: "KID1", personalInfo: { dateOfBirth: "2015-05-05" } };
const noDob = { memberId: "UNK1", personalInfo: {} };
const prot = { memberId: "PRO1", personalInfo: { dateOfBirth: "1985-01-01" }, privacy: { protected: true } };

describe("who site statistics may name", () => {
  it("only known adults who aren't protected", () => {
    expect(canNamePlayer(adult)).toBe(true);
    expect(canNamePlayer(child)).toBe(false);
    expect(canNamePlayer(noDob)).toBe(false);
    expect(canNamePlayer(prot)).toBe(false);
    expect(canNamePlayer(null)).toBe(false);
  });
  it("filters a list of ids", async () => {
    const db = { collection: () => ({ find: () => ({ toArray: async () => [adult, child, noDob, prot] }) }) } as never;
    expect([...(await namablePlayerIds(db, ["ADU1", "KID1", "UNK1", "PRO1", "ZZ"]))]).toEqual(["ADU1"]);
  });
});

const upserts: unknown[][] = [];
vi.mock("@/lib/mongodb", () => ({ default: Promise.resolve({ db: () => ({ collection: (n: string) => (n === "members" ? { find: () => ({ toArray: async () => [adult, child] }) } : { updateOne: async (...a: unknown[]) => { upserts.push(a); } }) }) }) }));
vi.mock("@/lib/dbName", () => ({ dbName: () => "t" }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
vi.mock("@/lib/tenant/publicTenantRequest", () => ({ resolvePublicTenantFromRequest: async () => ({ kind: "club", id: "c1" }) }));

const post = async (body: unknown) => {
  const { POST } = await import("@/app/api/public/site-event/route");
  const res = await POST(new Request("http://x/api", { method: "POST", headers: { "user-agent": "Mozilla/5.0 Firefox" }, body: JSON.stringify(body) }) as never);
  return res.json();
};

describe("POST /api/public/site-event", () => {
  beforeEach(() => { upserts.length = 0; });
  it("keeps only daily counts: scope, what, day and a count, with nothing about the visitor", async () => {
    expect((await post({ kind: "page", path: "/news?utm=1" })).counted).toBe(true);
    const [filter, update] = upserts[0] as [Record<string, unknown>, Record<string, Record<string, unknown>>];
    expect(Object.keys(filter).sort()).toEqual(["day", "kind", "ref", "scopeId", "scopeType"]);
    expect(Object.keys(update.$inc)).toEqual(["count"]);
    const stored = [...Object.keys(update.$set), ...Object.keys(update.$setOnInsert ?? {})];
    expect(stored.every((k) => ["updatedAt", "createdAt", "label", "division"].includes(k))).toBe(true);
  });
  it("counts an adult's profile view by name but never a child's", async () => {
    expect((await post({ kind: "player", memberId: "ADU1", label: "Pat Adult" })).counted).toBe(true);
    expect((await post({ kind: "player", memberId: "KID1", label: "Kid Child" })).counted).toBe(false);
    expect(upserts).toHaveLength(1);
  });
});
