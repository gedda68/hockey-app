import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/ui/readableText";
import { frameFrom, inkFrom, portalPalette, textOn } from "@/lib/brand/portalPalette";

const rgb = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

describe("portalPalette", () => {
  it("falls back to the default look when colours are missing or malformed", () => {
    const p = portalPalette({ primaryColor: "navy", accentColor: "" });
    expect(p["--brand-primary"]).toBe("#06054e");
    expect(p["--brand-accent"]).toBe("#ffd700");
  });
  it("reads dark text on gold and white text on maroon", () => {
    const p = portalPalette({ primaryColor: "#7b1e3a", secondaryColor: "#ffffff", accentColor: "#ffc72c" });
    expect(p["--brand-on-accent"]).toBe("#0f172a");
    expect(p["--brand-on-primary"]).toBe("#ffffff");
    expect(p["--brand-on-secondary"]).toBe("#0f172a");
  });
  it("keeps frame and ink colours readable even for a pale primary", () => {
    for (const c of ["#ffd700", "#ffffff", "#00843d", "#c8102e"]) {
      expect(contrastRatio(rgb(frameFrom(c)), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(rgb(inkFrom(c)), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("leaves an already dark colour alone", () => {
    expect(frameFrom("#06054e")).toBe("#06054e");
    expect(textOn("#000000")).toBe("#ffffff");
  });
});

import { ASSOCIATION_COLOURS } from "@/lib/brand/associationColours";
describe("association colours", () => {
  it("gives every body readable text on its colours", () => {
    for (const c of Object.values(ASSOCIATION_COLOURS)) {
      const p = portalPalette(c);
      for (const [bg, fg] of [["--brand-primary", "--brand-on-primary"], ["--brand-accent", "--brand-on-accent"], ["--brand-secondary", "--brand-on-secondary"]]) {
        expect(contrastRatio(rgb(p[bg]), rgb(p[fg]))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
