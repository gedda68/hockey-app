import { describe, it, expect } from "vitest";
import { pickPlayers } from "@/lib/tournaments/finalSquad";

describe("final squad to tournament players", () => {
  it("orders by squad order, drops shadows and people without a member record", () => {
    const r = pickPlayers([
      { memberId: "m2", nomineeName: "B", squadOrder: 2 },
      { memberId: "m1", nomineeName: "A", squadOrder: 1 },
      { memberId: "m3", nomineeName: "C", squadOrder: 3, isShadow: true },
      { nomineeType: "user", nomineeId: "u1", nomineeName: "D", squadOrder: 4 },
      { nomineeType: "member", nomineeId: "m5", nomineeName: "E", squadOrder: 5, isReserve: true },
      { memberId: "m1", nomineeName: "A again", squadOrder: 6 },
      { memberId: "m9", nomineeName: "not picked" },
    ]);
    expect(r.map((p) => p.memberId)).toEqual(["m1", "m2", "m5"]);
    expect(r[2].isReserve).toBe(true);
  });
});
