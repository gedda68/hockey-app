import { describe, expect, it } from "vitest";
import { liveMinute, isLiveNow } from "@/lib/public/liveClock";
import { readableOn } from "@/lib/public/colour";
import { liveLabel } from "@/lib/public/clubLive";

const start = "2026-12-05T08:00:00.000Z";
const at = (min: number) => new Date(start).getTime() + min * 60_000;

describe("liveMinute", () => {
  it("counts up from the scheduled start", () => {
    expect(liveMinute(start, at(0))).toBe("1'");
    expect(liveMinute(start, at(66))).toBe("67'");
  });
  it("shows LIVE before the start and caps long games", () => {
    expect(liveMinute(start, at(-5))).toBe("LIVE");
    expect(liveMinute(start, at(120))).toBe("70'+");
  });
  it("ignores a stale in-progress flag", () => {
    expect(isLiveNow(start, at(30))).toBe(true);
    expect(isLiveNow(start, at(60 * 5))).toBe(false);
    expect(isLiveNow(start, at(-60))).toBe(false);
  });
});

describe("liveLabel", () => {
  it("adds the gender when the grade doesn't say it", () => {
    expect(liveLabel("BHL 1", "mens")).toBe("BHL 1 Mens");
    expect(liveLabel("U14", "junior-girls")).toBe("U14 Girls");
    expect(liveLabel("J1 Boys", "junior-boys")).toBe("J1 Boys");
    expect(liveLabel("", "womens")).toBe("Womens");
  });
});

describe("readableOn", () => {
  it("white on navy, dark on yellow", () => {
    expect(readableOn("#06054e")).toBe("#ffffff");
    expect(readableOn("#facc15")).toBe("#0f172a");
    expect(readableOn("nonsense")).toBe("#ffffff");
  });
});
