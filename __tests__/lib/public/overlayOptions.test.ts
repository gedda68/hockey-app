import { describe, it, expect } from "vitest";
import { parseOverlayOptions } from "@/lib/public/overlayOptions";

describe("parseOverlayOptions", () => {
  it("defaults to top-left, normal size, banner on", () => {
    expect(parseOverlayOptions({})).toEqual({ pos: "top-left", scale: 1, banner: true });
  });
  it("reads position, size and banner, ignoring rubbish", () => {
    expect(parseOverlayOptions({ pos: "bottom-center", scale: "1.5", banner: "0" })).toEqual({ pos: "bottom-center", scale: 1.5, banner: false });
    expect(parseOverlayOptions({ pos: "middle", scale: "abc" })).toMatchObject({ pos: "top-left", scale: 1 });
  });
  it("keeps the size sensible", () => {
    expect(parseOverlayOptions({ scale: "50" }).scale).toBe(3);
    expect(parseOverlayOptions({ scale: "0.1" }).scale).toBe(0.5);
  });
});
