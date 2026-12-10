import { describe, expect, it } from "vitest";
import { addId, parseIds, removeId } from "@/lib/tournaments/idList";

describe("tournament association id list", () => {
  it("reads, trims and de-duplicates", () => {
    expect(parseIds(" gha, bha ,,gha")).toEqual(["gha", "bha"]);
    expect(parseIds("")).toEqual([]);
  });
  it("adds without duplicates", () => {
    expect(addId("gha", "bha")).toBe("gha, bha");
    expect(addId("gha, bha", "gha")).toBe("gha, bha");
    expect(addId("", "gha")).toBe("gha");
  });
  it("removes one and keeps the rest tidy", () => {
    expect(removeId("gha, bha, qld", "bha")).toBe("gha, qld");
    expect(removeId("gha", "gha")).toBe("");
  });
});
