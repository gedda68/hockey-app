import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sections, stockBadge } from "@/components/shop/ShopFront";

const front = readFileSync("components/shop/ShopFront.tsx", "utf8");

describe("stock pills", () => {
  it("never shows the count: Sold out at 0, Low stock under 10, nothing otherwise", () => {
    expect(stockBadge(0)).toEqual({ text: "Sold out", tone: "red" });
    expect(stockBadge(1)?.text).toBe("Low stock");
    expect(stockBadge(9)?.text).toBe("Low stock");
    expect(stockBadge(10)).toBeUndefined();
    expect(stockBadge(null)).toBeUndefined();
    expect(front).not.toContain("{x.remaining} left");
  });
  it("sold-out options cannot be picked, and a fully sold-out item has no buy controls", () => {
    expect(front).toContain("disabled: x.remaining === 0");
    expect(front).toContain("!p.variants.every((x) => x.remaining === 0)");
  });
  it("options use the type-ahead dropdown", () => {
    expect(front).toContain("<TypeaheadSelect");
  });
});

describe("shop sections", () => {
  const item = (kind: string, categoryId: string) => ({ productId: `${kind}-${categoryId}`, kind, categoryId, variants: [] }) as never;
  it("groups into playing kit, merchandise, event tickets and fundraising (empty ones left out)", () => {
    const r = sections([item("merch", "inc-uniform"), item("merch", "inc-merchandise"), item("event", "inc-fundraising"), item("merch", "inc-fundraising"), item("merch", "inc-other")]);
    expect(r.map((x) => [x.title, x.items.length])).toEqual([["Playing kit", 1], ["Merchandise", 2], ["Event tickets", 1], ["Fundraising", 1]]);
    expect(sections([item("merch", "inc-merchandise")]).map((x) => x.title)).toEqual(["Merchandise"]);
  });
  it("renders each section as an expandable block", () => {
    expect(front).toContain("<details");
    expect(front).toContain("<summary");
  });
});

describe("club website Shop page", () => {
  it("renders the club's items, still honouring an external shop address", () => {
    const page = readFileSync("app/(website)/clubs/[clubId]/shop/page.tsx", "utf8");
    expect(page).toContain('<ShopFront scopeType="club" scopeId={club.id}');
    expect(page).toContain("redirect(url)");
  });
});

describe("photo lightbox", () => {
  it("steps through photos and wraps round", async () => {
    const { stepIndex } = await import("@/components/shop/ShopFront");
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
  it("opens on click, has arrows for several photos, keyboard control, and is drawn on the page body", () => {
    expect(front).toContain('aria-label="Enlarge photo"');
    expect(front).toContain('aria-label={dir === "prev" ? "Previous photo" : "Next photo"}');
    expect(front).toContain('"ArrowLeft"');
    expect(front).toContain("createPortal(");
    expect(front).toContain("images.length > 1");
  });
});

describe("photo button and count", () => {
  it("shows a count circle bottom-right of the photo when there are several", () => {
    expect(front).toContain("absolute bottom-2 right-2");
    const admin = readFileSync("app/(admin)/admin/shop/page.tsx", "utf8");
    expect(admin).toContain("absolute bottom-1 right-1");
  });
  it("the admin Add a photo control is a proper button", () => {
    const admin = readFileSync("app/(admin)/admin/shop/page.tsx", "utf8");
    expect(admin).toContain('htmlFor="p-photo" className="inline-flex cursor-pointer');
    expect(admin).toContain('type="file" className="sr-only"');
  });
});
