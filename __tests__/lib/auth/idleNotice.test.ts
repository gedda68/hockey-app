import { describe, expect, it } from "vitest";
import { isIdleLanding, withoutIdleMarker } from "@/lib/auth/idleNotice";

describe("idle landing notice", () => {
  it("recognises the idle marker", () => {
    expect(isIdleLanding("?reason=idle")).toBe(true);
    expect(isIdleLanding("?reason=other")).toBe(false);
    expect(isIdleLanding("")).toBe(false);
  });
  it("returns to the plain address and keeps other parameters", () => {
    expect(withoutIdleMarker("/", "?reason=idle")).toBe("/");
    expect(withoutIdleMarker("/clubs/chc", "?reason=idle&portal=chc", "#top")).toBe("/clubs/chc?portal=chc#top");
  });
});
