import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CATEGORIES, categoryById } from "@/lib/finance/books";

describe("Playing Uniform income category", () => {
  it("is an income category", () => {
    expect(categoryById("inc-uniform")).toMatchObject({ label: "Playing Uniform", direction: "income" });
    expect(CATEGORIES.filter((c) => c.direction === "income").map((c) => c.id)).toContain("inc-uniform");
  });
  it("is a type-ahead choice in the shop product form", () => {
    const src = readFileSync("app/(admin)/admin/shop/page.tsx", "utf8");
    expect(src).toContain('ariaLabel="Counts as income"');
    expect(src).not.toContain('<select id="p-cat"');
  });
});
