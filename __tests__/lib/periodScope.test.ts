import { describe, expect, it } from "vitest";
import { memberViewer, periodOwnerFor, visiblePeriodsFilter } from "@/lib/nominations/periodScope";

const db = (assocs: Record<string, string | undefined>, clubs: Record<string, string>) => ({
  collection: (n: string) => ({
    findOne: async (q: { $or: Record<string, unknown>[] }) => {
      const key = String(Object.values(q.$or[0])[0] ?? "");
      const k = (q.$or[0].associationId ?? q.$or[0].id) as string | { $in: string[] };
      const id = typeof k === "string" ? k : k.$in[0];
      void key;
      return n === "clubs" ? (clubs[id] ? { parentAssociationId: clubs[id] } : null) : { parentAssociationId: assocs[id] };
    },
  }),
}) as never;

describe("nomination period ownership", () => {
  it("association tournaments share down by default; club ones do not", () => {
    expect(periodOwnerFor({ hostType: "association", hostId: "qld" })).toEqual({ owner: { type: "association", id: "qld" }, sharing: { childAssociations: true, clubs: true } });
    expect(periodOwnerFor({ hostType: "club", hostId: "chc" })?.sharing).toEqual({ childAssociations: false, clubs: false });
    expect(periodOwnerFor(null)).toBeNull();
  });
  it("a super admin sees all; others see own, shared down and unowned legacy periods", async () => {
    expect(await visiblePeriodsFilter(db({}, {}), { superAdmin: true, clubKeys: [] })).toEqual({});
    const f = (await visiblePeriodsFilter(db({ brisbane: "qld", qld: undefined }, { chc: "brisbane" }), { clubKeys: ["chc"], associationId: "brisbane" })) as { $or: Record<string, unknown>[] };
    expect(f.$or[0]).toEqual({ ownerId: { $exists: false } });
    expect(f.$or[1]).toEqual({ ownerId: { $in: ["chc", "brisbane"] } });
    expect(f.$or.some((c) => c["sharing.clubs"] === true && (c.ownerId as { $in: string[] }).$in.join() === "brisbane,qld")).toBe(true);
  });
  it("reads a member's own club and association", () => {
    expect(memberViewer({ role: "member" } as never, { membership: { clubId: "chc", associationId: "bhl" } })).toEqual({ superAdmin: false, clubKeys: ["chc"], associationId: "bhl", loanFilters: [] });
  });
});
