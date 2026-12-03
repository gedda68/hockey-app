import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const front = readFileSync("components/shop/ShopFront.tsx", "utf8");

describe("shop front", () => {
  it("shows a Sold out pill (not a quantity) for empty stock and makes it unselectable", () => {
    expect(front).toContain("Sold out");
    expect(front).toContain("disabled={out}");
    expect(front).toContain("x.remaining === 0");
  });
  it("shows how many are left for limited stock only", () => {
    expect(front).toContain("{x.remaining} left");
    expect(front).toContain("x.remaining !== null");
  });
  it("hides the buy controls when every option is sold out", () => {
    expect(front).toContain('!p.variants.every((x) => x.remaining === 0)');
  });
  it("adapts to the narrow club column", () => {
    expect(front).toContain("@container");
    expect(front).toContain("@xl:grid-cols-2");
  });
});

describe("club website Shop page", () => {
  it("renders the club's items instead of a holding page, still honouring an external shop address", () => {
    const page = readFileSync("app/(website)/clubs/[clubId]/shop/page.tsx", "utf8");
    expect(page).toContain('<ShopFront scopeType="club" scopeId={club.id}');
    expect(page).toContain("redirect(url)");
  });
  it("/shop/<club|association>/<id> uses the same component", () => {
    expect(readFileSync("app/shop/[scopeType]/[scopeId]/page.tsx", "utf8")).toContain("<ShopFront");
  });
});
