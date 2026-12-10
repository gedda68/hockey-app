import { describe, expect, it } from "vitest";
import { teamCostReport } from "@/lib/insights/money";
import { validEntry, type Row } from "@/lib/finance/books";

const exp = (cents: number, teamId?: string): Row => ({ id: String(Math.random()), date: "2027-03-01", direction: "expense", categoryId: "exp-x", description: "x", grossCents: cents, gstCents: 0, source: "manual", ...(teamId ? { teamId } : {}) });

describe("teamCostReport", () => {
  const teams = [{ teamId: "a", name: "U12", players: 10 }, { teamId: "b", name: "Open", players: 20 }];
  const r = teamCostReport([exp(30000, "a"), exp(60000), exp(5000, "b")], teams, { feeIncomeCents: 300000, players: 30 });
  it("counts tagged costs in full and shares the rest by players", () => {
    const a = r.rows.find((x) => x.teamId === "a")!, b = r.rows.find((x) => x.teamId === "b")!;
    expect(a).toMatchObject({ taggedCents: 30000, sharedCents: 20000, totalCents: 50000, costPerPlayerCents: 5000 });
    expect(b).toMatchObject({ taggedCents: 5000, sharedCents: 40000, totalCents: 45000, costPerPlayerCents: 2250 });
  });
  it("estimates fees from the average per player", () => {
    expect(r.feePerPlayerCents).toBe(10000);
    expect(r.rows.find((x) => x.teamId === "a")).toMatchObject({ feeIncomeCents: 100000, resultCents: 50000 });
  });
  it("ignores income", () => {
    const income: Row = { ...exp(99999, "a"), direction: "income" };
    expect(teamCostReport([income], teams, { feeIncomeCents: 0, players: 30 }).taggedCents).toBe(0);
  });
});
describe("validEntry team tag", () => {
  const base = { direction: "expense", date: "2027-03-01", amount: 10, gst: "GST", categoryId: "exp-umpires", description: "Umpires" };
  it("keeps the team on expenses only", () => {
    const e = validEntry({ ...base, teamId: "t1" });
    expect(e.ok && e.value.teamId).toBe("t1");
    const i = validEntry({ ...base, direction: "income", categoryId: "inc-sponsorship", teamId: "t1" });
    expect(i.ok && i.value.teamId).toBeUndefined();
  });
});
