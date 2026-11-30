import { vi, describe, it, expect, beforeEach } from "vitest";
import { NextRequest } from "next/server";

const { calls, state } = vi.hoisted(() => ({
  calls: [] as { col: string; op: string; filter: unknown; update?: unknown }[],
  state: { ladder: null as unknown, req: null as unknown, win: null as unknown },
}));

vi.mock("@/lib/audit/auditedRoute", () => ({ auditedRoute: (h: unknown) => h }));
vi.mock("@/lib/auth/middleware", () => ({ requirePermission: vi.fn(async () => ({ response: null })) }));
vi.mock("@/lib/auth/session", () => ({ getSession: vi.fn(async () => ({ userId: "u1", role: "association-admin", associationId: "a1" })) }));
vi.mock("@/lib/auth/scopeGuard", () => ({ assertScopeMatch: vi.fn(async () => null) }));
vi.mock("@/lib/mongodb", () => ({
  default: Promise.resolve({
    db: () => ({
      collection: (col: string) => ({
        findOne: async () => {
          if (col === "credential_ladders") return state.ladder;
          if (col === "officiating_requirements") return state.req;
          if (col === "nomination_windows") return state.win;
          return null;
        },
        updateOne: async (filter: unknown, update: unknown) => { calls.push({ col, op: "updateOne", filter, update }); },
        updateMany: async (filter: unknown, update: unknown) => { calls.push({ col, op: "updateMany", filter, update }); },
      }),
    }),
  }),
}));

import { PUT } from "@/app/api/admin/credential-ladders/[associationId]/route";

const put = (body: unknown) => PUT(new NextRequest("http://localhost/api/admin/credential-ladders/a1", { method: "PUT", body: JSON.stringify(body) }), { params: Promise.resolve({ associationId: "a1" }) });
const lv = (...labels: string[]) => labels.map((l) => ({ key: l.toLowerCase().replace(/\s+/g, "-"), label: l }));

describe("PUT credential ladder", () => {
  beforeEach(() => { calls.length = 0; state.ladder = { levels: [{ key: "a", label: "A", rank: 1 }, { key: "b", label: "B", rank: 2 }, { key: "c", label: "C", rank: 3 }] }; state.req = null; state.win = null; });

  it("re-ranks credentials when the order changes", async () => {
    const res = await put({ kind: "umpire", levels: [{ key: "b", label: "B" }, { key: "a", label: "A" }, { key: "c", label: "C" }] });
    expect(res.status).toBe(200);
    const rerank = calls.filter((c) => c.col === "member_credentials" && c.op === "updateMany");
    const forB = rerank.find((c) => (c.filter as { levelKey: string }).levelKey === "b");
    expect((forB?.update as { $set: { levelRank: number } }).$set.levelRank).toBe(1);
  });

  it("a removed level stops counting (rank 0)", async () => {
    const res = await put({ kind: "umpire", levels: [{ key: "a", label: "A" }, { key: "b", label: "B" }] });
    expect(res.status).toBe(200);
    const zero = calls.find((c) => c.col === "member_credentials" && JSON.stringify(c.filter).includes('"$in":["c"]'));
    expect((zero?.update as { $set: { levelRank: number } }).$set.levelRank).toBe(0);
  });

  it("refuses to remove a level a minimum-level rule uses", async () => {
    state.req = { rules: [{ minLevelKey: "c" }] };
    const res = await put({ kind: "umpire", levels: [{ key: "a", label: "A" }, { key: "b", label: "B" }] });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/minimum-level rule/);
    expect(calls.length).toBe(0);
  });

  it("refuses to remove a coach level a window requires", async () => {
    state.win = { title: "U18 Head Coach", requiredAccreditation: { minLevelKey: "c" } };
    const res = await put({ kind: "coach", levels: [{ key: "a", label: "A" }, { key: "b", label: "B" }] });
    expect(res.status).toBe(422);
    expect((await res.json()).error).toMatch(/U18 Head Coach/);
  });

  it("needs two levels, each named", async () => {
    expect((await put({ kind: "umpire", levels: lv("Only") })).status).toBe(422);
    expect((await put({ kind: "umpire", levels: [{ key: "x", label: "" }, { key: "y", label: "Y" }] })).status).toBe(422);
  });
});
