import { describe, expect, it } from "vitest";
import { windowScope } from "@/lib/public/repPages";

// A tiny association tree: bha sits under hq, which sits under ha.
const parents: Record<string, string | undefined> = { bha: "hq", hq: "ha", ha: undefined };
const db = { collection: () => ({ findOne: async (q: { $or: { associationId?: string }[] }) => ({ parentAssociationId: parents[q.$or[0].associationId ?? ""] }) }) } as never;

describe("windowScope", () => {
  it("is unrestricted on the main site", async () => {
    expect(await windowScope(db, null)).toEqual({});
  });
  it("limits a portal to its own windows and those shared down from above", async () => {
    const s = (await windowScope(db, "bha")) as { $or: Record<string, unknown>[] };
    expect(s.$or[0]).toEqual({ scopeType: "association", scopeId: "bha" });
    const shared = s.$or.slice(1);
    expect(shared.length).toBeGreaterThan(0);
    expect(JSON.stringify(shared)).toContain("hq");
    expect(JSON.stringify(shared)).not.toContain('"bha"');
  });
});
