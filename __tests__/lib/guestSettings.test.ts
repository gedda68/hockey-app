import { describe, expect, it } from "vitest";
import { getGuestSetting, setGuestSetting } from "@/lib/officiating/guestSettings";

type Row = Record<string, unknown>;
function db(rows: Row[]) {
  return {
    collection: () => ({
      find: (q: Row) => { const c = { limit: () => c, toArray: async () => rows.filter((r) => r.memberId === q.memberId) }; return c; },
      updateMany: async (q: Row, u: { $set: Row }) => { const hit = rows.filter((r) => r.memberId === q.memberId); hit.forEach((r) => Object.assign(r, u.$set)); return { matchedCount: hit.length }; },
    }),
  } as never;
}

describe("guest settings", () => {
  it("defaults to available, and says when someone is not on a register", async () => {
    expect(await getGuestSetting(db([{ memberId: "m1" }]), "m1")).toEqual({ onRegister: true, associations: 1, guestAvailable: true });
    expect(await getGuestSetting(db([]), "m1")).toMatchObject({ onRegister: false });
  });
  it("switches off across every register the person is on", async () => {
    const rows = [{ memberId: "m1" }, { memberId: "m1" }, { memberId: "other" }];
    const d = db(rows);
    expect(await setGuestSetting(d, "m1", false)).toBe(2);
    expect(await getGuestSetting(d, "m1")).toMatchObject({ guestAvailable: false });
    expect(rows[2]).toEqual({ memberId: "other" });
  });
  it("switches back on", async () => {
    const d = db([{ memberId: "m1", guestAvailable: false }]);
    await setGuestSetting(d, "m1", true);
    expect(await getGuestSetting(d, "m1")).toMatchObject({ guestAvailable: true });
  });
});
