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

import { validProduct } from "@/lib/shop/rules";
describe("gender on playing kit and merchandise", () => {
  const base = { kind: "merch", name: "Playing shirt", variants: [{ label: "M", limit: "" }], tiers: [{ label: "Price", price: 60 }] };
  const gender = (b: Record<string, unknown>) => { const r = validProduct(b); return r.ok ? r.value.gender : "invalid"; };
  it("accepts Male, Female and Unisex, defaulting to Unisex", () => {
    expect(gender({ ...base, gender: "male" })).toBe("male");
    expect(gender({ ...base, gender: "female" })).toBe("female");
    expect(gender({ ...base, gender: "unisex" })).toBe("unisex");
    expect(gender(base)).toBe("unisex");
    expect(gender({ ...base, gender: "other" })).toBe("unisex");
  });
  it("is not stored on event tickets", () => {
    expect(gender({ ...base, kind: "event", gender: "male", eventDate: "2026-12-20T09:00:00.000Z" })).toBeUndefined();
  });
  it("is chosen in the admin form and shown on the public card", () => {
    expect(readFileSync("app/(admin)/admin/shop/page.tsx", "utf8")).toContain('ariaLabel="Gender"');
    expect(front).toContain("GENDERS.find");
  });
});

describe("sale and member discount in the shop", () => {
  it("shows the old price crossed out with a red line, the new price, and a sale pill", () => {
    expect(front).toContain("decoration-red-600");
    expect(front).toContain("salePrice(t.cents, pct)");
    expect(front).toContain("Sale {p.salePercent}% off");
  });
  it("itemises the member discount in the order summary", () => {
    expect(front).toContain("Member discount ({MEMBER_DISCOUNT_PERCENT}%)");
  });
  it("the admin form has a Sale tick box with a whole-number percent", () => {
    const admin = readFileSync("app/(admin)/admin/shop/page.tsx", "utf8");
    expect(admin).toContain("On sale (take a % off this item)");
    expect(admin).toContain('id="p-salepct"');
  });
});

describe("early birds and member line on the pay page", () => {
  it("the admin form has early bird and super early bird offers", () => {
    const admin = readFileSync("app/(admin)/admin/shop/page.tsx", "utf8");
    expect(admin).toContain("Early bird discounts");
    expect(admin).toContain("Super early bird");
  });
  it("the pay page itemises the member discount only when there is one", () => {
    const pay = readFileSync("app/(website)/shop-order/[orderId]/page.tsx", "utf8");
    expect(pay).toContain("Member discount ({MEMBER_DISCOUNT_PERCENT}%)");
    expect(pay).toContain("memberOff > 0 &&");
  });
});

describe("shopping cart page", () => {
  it("Proceed to Cart goes to a cart page that holds the order form and starts payment", () => {
    expect(front).toContain('router.push(cartPath)');
    expect(front).toContain("`/shop/${scopeType}/${scopeId}/cart`");
    expect(front).toContain('mode === "cart" && cart.length > 0');
    expect(front).toContain("window.location.assign(to)");
    expect(front).toContain("\"Proceed to Payment\"");
    const page = readFileSync("app/(website)/shop/[scopeType]/[scopeId]/cart/page.tsx", "utf8");
    expect(page).toContain('mode="cart"');
  });
  it("the cart follows the customer between pages and can be edited", () => {
    expect(front).toContain("sessionStorage.setItem(cartKey0");
    expect(front).toContain("How many ${p.name}");
    expect(front).toContain("Continue shopping");
  });
});

describe("payment page", () => {
  const pay = readFileSync("app/(website)/shop-order/[orderId]/page.tsx", "utf8");
  it("sits inside the site frame and shows details, a full summary and every common payment method", () => {
    for (const s of ["Your details", "Order summary", "Total to pay", "GST included", "Payment method", "stripe:", "paypal:", "payid:", "transfer:", "cash:"]) expect(pay).toContain(s);
  });
  it("is no longer outside the website route group", () => {
    expect(() => readFileSync("app/shop-order/[orderId]/page.tsx", "utf8")).toThrow();
  });
});

describe("stays on the customer's own domain", () => {
  it("the order, pay and email links use the request's host, and the cart redirects by path", () => {
    expect(readFileSync("app/api/public/shop/[scopeType]/[scopeId]/orders/route.ts", "utf8")).toContain("requestOrigin(request)");
    expect(readFileSync("app/api/public/shop-orders/[orderId]/pay/route.ts", "utf8")).toContain("requestOrigin(request)");
    expect(front).toContain("`${u.pathname}${u.search}`");
    expect(front).toContain("Taking you to payment");
  });
});

describe("payment page methods and return banners", () => {
  const pay = readFileSync("app/(website)/shop-order/[orderId]/page.tsx", "utf8");
  it("lists every common method, with what to expect and the details needed", () => {
    for (const s of ["Credit or debit card", "processed by Stripe", "PayPal", "PayID", "Bank transfer", "Cash", "What you will need", "Not set up for this club or association yet"]) expect(pay).toContain(s);
  });
  it("shows success, failed, cancelled and confirming banners when back from the provider", () => {
    for (const s of ["Payment successful", "Payment failed:", "Payment cancelled, you have not been charged", "We are confirming your payment"]) expect(pay).toContain(s);
  });
  it("the order API returns every method with whether it is set up, and the manual details", () => {
    const api = readFileSync("app/api/public/shop-orders/[orderId]/route.ts", "utf8");
    expect(api).toContain("METHODS.map");
    expect(api).toContain("manualInstructions(id, settings, reference");
  });
});

describe("club Join page without an invite link", () => {
  it("opens the sign-up wizard from the club's own options instead of showing Invite link invalid", () => {
    const page = readFileSync("app/(website)/clubs/[clubId]/register/page.tsx", "utf8");
    expect(page).toContain("/registration-options");
    expect(page).toContain('token ? "Invite link invalid" : "Sign-up unavailable"');
    const api = readFileSync("app/api/clubs/[clubId]/register/route.ts", "utf8");
    expect(api).toContain('"public-join"');
    expect(api).toContain('rateLimitResponse(request, "club-register")');
  });
});

describe("club categories", () => {
  it("the member steps read the club's own lists, and the admin has a Categories page and menu entry", () => {
    for (const f of ["PersonalInfoStep", "EmergencyContactStep", "AddressStep", "MedicalStep", "MembershipStep"]) expect(readFileSync(`components/admin/members/wizard/${f}.tsx`, "utf8")).toContain("useClubLists");
    expect(readFileSync("app/(admin)/admin/members/create/page.tsx", "utf8")).toContain("<ClubListsProvider clubKey={formData.clubId}>");
    expect(readFileSync("app/(admin)/admin/global-config/menuConfig.ts", "utf8")).toContain('href: "/admin/categories"');
    const page = readFileSync("app/(admin)/admin/categories/page.tsx", "utf8");
    for (const s of ["Reset to platform list", "Add", "Save"]) expect(page).toContain(s);
  });
});

describe("detailed public registration", () => {
  const page = readFileSync("app/(website)/clubs/[clubId]/register/page.tsx", "utf8");
  it("has the same steps as Add Member and uses the club's own type-ahead lists", () => {
    for (const s of ["Personal", "Contact", "Emergency", "Address", "Membership", "Medical", "Review", "/registration-lists", "TypeaheadSelect", "Health insurance provider", "Membership type", "What will you do at the club?"]) expect(page).toContain(s);
    for (const k of ['pick("salutation"', 'pick("gender"', 'pick("relationship"', 'pick("state"', 'pick("insurer"']) expect(page).toContain(k);
  });
  it("the server checks every choice against the club's lists and needs the declaration", () => {
    const api = readFileSync("app/api/clubs/[clubId]/register/route.ts", "utf8");
    expect(api).toContain("activeLists(db, canonicalClubId)");
    expect(api).toContain("isn't one of this club's options");
    expect(api).toContain("Please confirm the declaration to register.");
    expect(api).toContain("requestedMembershipRoles");
  });
});

describe("registration fees and photo", () => {
  it("fees come from the fee schedule for what the member does, and the client sends only the choices", () => {
    const api = readFileSync("app/api/clubs/[clubId]/register/route.ts", "utf8");
    expect(api).toContain("quoteFor(levels");
    expect(api).toContain("payable(quote, chosen)");
    expect(readFileSync("app/(website)/clubs/[clubId]/register/page.tsx", "utf8")).toContain("/registration-fees");
  });
  it("a new member can upload a photo or pick an avatar", () => {
    const page = readFileSync("app/(website)/clubs/[clubId]/register/page.tsx", "utf8");
    for (const s of ["Upload a photo", "Or choose an avatar", "add one later in My Profile", "/registration-photo"]) expect(page).toContain(s);
    expect(readFileSync("app/api/clubs/[clubId]/registration-photo/route.ts", "utf8")).toContain("sniffPublicFile");
    expect(readFileSync("public/avatars/avatar-1.svg", "utf8")).toContain("<svg");
  });
});
