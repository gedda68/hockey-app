import { describe, expect, it } from "vitest";
import { TtlCache } from "@/lib/cache/ttlCache";

const make = () => { let t = 0; const c = new TtlCache<string>({ maxEntries: 2, now: () => t }); return { c, tick: (ms: number) => { t += ms; } }; };

describe("TtlCache", () => {
  it("serves a kept value until it expires, then reloads", async () => {
    const { c, tick } = make(); let n = 0;
    const load = async () => ({ value: `v${++n}`, ttlMs: 1000 });
    expect(await c.get("a", load)).toBe("v1");
    expect(await c.get("a", load)).toBe("v1");
    tick(1001);
    expect(await c.get("a", load)).toBe("v2");
  });
  it("shares one load between simultaneous requests", async () => {
    const { c } = make(); let n = 0;
    const load = async () => { await Promise.resolve(); return { value: `v${++n}`, ttlMs: 1000 }; };
    const r = await Promise.all([c.get("a", load), c.get("a", load), c.get("a", load)]);
    expect(r).toEqual(["v1", "v1", "v1"]); expect(n).toBe(1);
  });
  it("doesn't keep a value given a zero lifetime", async () => {
    const { c } = make(); let n = 0;
    const load = async () => ({ value: `v${++n}`, ttlMs: 0 });
    await c.get("a", load); await c.get("a", load);
    expect(n).toBe(2); expect(c.size).toBe(0);
  });
  it("serves the last good value when a reload fails, but throws with nothing to fall back on", async () => {
    const { c, tick } = make();
    await c.get("a", async () => ({ value: "good", ttlMs: 10 }));
    tick(11);
    expect(await c.get("a", async () => { throw new Error("db down"); })).toBe("good");
    await expect(c.get("b", async () => { throw new Error("db down"); })).rejects.toThrow("db down");
  });
  it("evicts the oldest past the limit, and can be invalidated", async () => {
    const { c } = make();
    for (const k of ["a", "b", "c"]) await c.get(k, async () => ({ value: k, ttlMs: 1000 }));
    expect(c.size).toBe(2);
    c.invalidate("b"); expect(c.size).toBe(1);
    c.invalidate(); expect(c.size).toBe(0);
  });
});
