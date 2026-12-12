import { describe, it, expect } from "vitest";
import { themeWarnings, ratioOnWhite, rgbOf } from "@/lib/brand/themeCheck";

describe("theme check", () => {
  it("is quiet for dark, readable colours", () => {
    expect(themeWarnings({ primaryColor: "#06054e", secondaryColor: "#1a1870", accentColor: "#ffd700" }).filter((w) => w.level === "warn")).toEqual([]);
  });
  it("warns about a light primary colour and says what the site does about it", () => {
    const w = themeWarnings({ primaryColor: "#ffe9a8", secondaryColor: "#1a1870", accentColor: "#ffd700" });
    const p = w.find((x) => x.colour === "primary");
    expect(p?.level).toBe("warn");
    expect(p?.message).toMatch(/darker shade/);
    expect(p?.message).toMatch(/#[0-9a-f]{6}/);
  });
  it("warns about a colour that isn't a valid code", () => {
    expect(themeWarnings({ primaryColor: "blue" }).some((x) => x.colour === "primary" && /valid colour code/.test(x.message))).toBe(true);
  });
  it("notes a light accent without alarm", () => {
    const a = themeWarnings({ primaryColor: "#06054e", accentColor: "#ffff99" }).find((x) => x.colour === "accent");
    expect(a?.level).toBe("info");
  });
  it("measures contrast on white", () => {
    expect(ratioOnWhite("#000000")).toBeCloseTo(21, 0);
    expect(ratioOnWhite("#ffffff")).toBeCloseTo(1, 1);
    expect(ratioOnWhite("nope")).toBeNull();
    expect(rgbOf("#fff")).toEqual([255, 255, 255]);
  });
});
