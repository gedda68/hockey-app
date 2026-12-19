import { describe, expect, it } from "vitest";
import { loadMatchCache, saveMatchCache, type StorageLike } from "@/lib/scoring/offlineCtx";

const mem = (): StorageLike & { m: Map<string, string> } => { const m = new Map<string, string>(); return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) }; };

describe("offline match cache", () => {
  it("returns what was saved, with when", () => {
    const s = mem();
    saveMatchCache(s, "scorer:f1", { home: "A" }, 1000);
    expect(loadMatchCache(s, "scorer:f1", 5000)).toEqual({ value: { home: "A" }, at: 1000 });
  });
  it("forgets details older than 12 hours and anything unreadable", () => {
    const s = mem();
    saveMatchCache(s, "k", { a: 1 }, 0);
    expect(loadMatchCache(s, "k", 13 * 3600_000)).toBeNull();
    expect(s.m.size).toBe(0);
    s.setItem("k:ctx", "{not json");
    expect(loadMatchCache(s, "k")).toBeNull();
  });
  it("copes with no storage", () => {
    expect(() => saveMatchCache(null, "k", 1)).not.toThrow();
    expect(loadMatchCache(undefined, "k")).toBeNull();
  });
});
