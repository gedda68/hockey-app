import { describe, it, expect } from "vitest";
import { buildHistoryFilter, type ScopeCheck } from "@/lib/audit/historyQuery";

const check = (own: { assoc?: string; club?: string[] } = {}): ScopeCheck => ({
  associationOk: async (id) => id === own.assoc,
  clubOk: async (id) => (own.club ?? []).includes(id),
  clubsOfAssociation: async () => ["c1", "c2"],
});

describe("buildHistoryFilter", () => {
  it("refuses roles that are not administrators", async () => {
    const r = await buildHistoryFilter({ role: "player" }, {}, check());
    expect(r).toMatchObject({ ok: false, status: 403 });
  });
  it("lets a platform administrator see everything, or narrow to one club", async () => {
    expect(await buildHistoryFilter({ role: "super-admin" }, {}, check())).toEqual({ ok: true, filter: {} });
    const r = await buildHistoryFilter({ role: "super-admin" }, { clubId: "zzz" }, check());
    expect(r).toMatchObject({ ok: true });
  });
  it("defaults a club administrator to their own club", async () => {
    const r = await buildHistoryFilter({ role: "club-admin", clubId: "c1" }, {}, check({ club: ["c1"] }));
    expect(JSON.stringify(r)).toContain('"scope.clubId":"c1"');
  });
  it("blocks a club administrator asking for another club", async () => {
    const r = await buildHistoryFilter({ role: "club-admin", clubId: "c1" }, { clubId: "other" }, check({ club: ["c1"] }));
    expect(r).toMatchObject({ ok: false, status: 403 });
  });
  it("gives an association administrator their association and its clubs only", async () => {
    const ok = await buildHistoryFilter({ role: "association-admin", associationId: "bha" }, {}, check({ assoc: "bha" }));
    expect(JSON.stringify(ok)).toContain('"scope.associationId":"bha"');
    expect(JSON.stringify(ok)).toContain('"$in":["c1","c2"]');
    const no = await buildHistoryFilter({ role: "association-admin", associationId: "bha" }, { associationId: "qld" }, check({ assoc: "bha" }));
    expect(no).toMatchObject({ ok: false, status: 403 });
  });
  it("asks a non-super administrator with no organisation to choose one", async () => {
    const r = await buildHistoryFilter({ role: "association-admin" }, {}, check());
    expect(r).toMatchObject({ ok: false, status: 400 });
  });
  it("escapes the actor search so it cannot become a pattern", async () => {
    const r = await buildHistoryFilter({ role: "super-admin" }, { actor: "a.b+c" }, check());
    expect(JSON.stringify(r)).toContain("a\\\\.b\\\\+c");
  });
  it("applies date and cursor limits", async () => {
    const r = await buildHistoryFilter({ role: "super-admin" }, { from: "2026-11-01", to: "2026-11-30", before: "2026-11-20T00:00:00Z" }, check());
    expect(JSON.stringify(r)).toMatch(/\$gte.*\$lte.*\$lt/);
  });
});
