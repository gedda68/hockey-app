import { describe, expect, it } from "vitest";
import { evaluateFixtureUmpireAssignments } from "@/lib/officiating/umpireCoiAndAvailability";

type Row = Record<string, unknown>;
const parentOf = (id: string) => ({ relatedMemberId: id, relationshipType: "parent" });
interface World { register: Row | null; members: Row[]; teams: Row[] }

function db(w: World) {
  const matches = (m: Row, q: Row): boolean => Object.entries(q).every(([k, v]) => {
    if (k === "$or") return (v as Row[]).some((o) => matches(m, o));
    if (k === "familyRelationships.relatedMemberId") return ((m.familyRelationships as Row[] | undefined) ?? []).some((r) => r.relatedMemberId === v);
    if (k === "contact.email" || k === "contact.primaryEmail") return (m.contact as Row | undefined)?.[k.split(".")[1]] === v;
    if (v && typeof v === "object" && "$in" in (v as Row)) return ((v as { $in: unknown[] }).$in).includes(m[k]);
    return m[k] === v;
  });
  return {
    collection: (n: string) => ({
      find: (q: Row = {}) => { const rows = n === "members" ? w.members.filter((m) => matches(m, q)) : []; const c = { project: () => c, limit: () => c, sort: () => c, toArray: async () => rows }; return c; },
      findOne: async (q: Row) => n === "association_official_register" ? w.register : n === "members" ? w.members.find((m) => matches(m, q)) ?? null : n === "teams" ? w.teams.find((t) => t.teamId === q.teamId) ?? null : null,
    }),
  } as never;
}
const teams = [{ teamId: "h", clubId: "c1", roster: [{ memberId: "kid", status: "active" }] }, { teamId: "a", clubId: "c2", roster: [] }];
const run = (w: World) => evaluateFixtureUmpireAssignments(db(w), { associationId: "bha", homeTeamId: "h", awayTeamId: "a", proposedUmpires: [{ umpireType: "umpire", umpireId: "u1" }] });
const codes = async (w: World) => { const r = (await run(w)).slots[0]; return { block: r.blockingIssues.map((i) => i.code), warn: r.warnings.map((i) => i.code) }; };

describe("family check without a memberId on the register", () => {
  it("finds the person through the slot id when that is a member", async () => {
    const w = { register: { umpireNumber: "U9" }, members: [{ memberId: "u1", familyRelationships: [{ ...parentOf("x"), relatedMemberId: "kid" }] }], teams };
    const r = await codes(w);
    expect(r.block).toContain("family_on_roster");
    expect(r.warn).not.toContain("family_check_skipped");
  });
  it("finds the person through the register email", async () => {
    const w = { register: { umpireNumber: "U9", email: "Ump@x.com" }, members: [{ memberId: "m5", contact: { email: "ump@x.com" }, familyRelationships: [{ ...parentOf("x"), relatedMemberId: "kid" }] }], teams };
    expect((await codes(w)).block).toContain("family_on_roster");
  });
  it("still says the check was skipped when nobody can be found", async () => {
    expect((await codes({ register: { umpireNumber: "U9" }, members: [], teams })).warn).toContain("family_check_skipped");
  });
});

describe("family recorded only on the player", () => {
  it("blocks when a rostered player lists the official as a parent", async () => {
    const w = { register: { memberId: "m1" }, members: [{ memberId: "m1", familyRelationships: [] }, { memberId: "kid", familyRelationships: [parentOf("m1")] }], teams };
    expect((await codes(w)).block).toContain("family_on_roster");
  });
  it("does not block an unrelated official", async () => {
    const w = { register: { memberId: "m1" }, members: [{ memberId: "m1", familyRelationships: [] }, { memberId: "kid", familyRelationships: [parentOf("other")] }], teams };
    expect((await codes(w)).block).not.toContain("family_on_roster");
  });
});
