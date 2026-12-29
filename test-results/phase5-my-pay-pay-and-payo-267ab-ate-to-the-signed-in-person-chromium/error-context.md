# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase5-my-pay.spec.ts >> pay and payout details are private to the signed-in person
- Location: e2e\phase5-my-pay.spec.ts:21:5

# Error details

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 401
Received: 404
```

# Test source

```ts
  1  | import { test, expect, request } from "@playwright/test";
  2  | import AxeBuilder from "@axe-core/playwright";
  3  | import { openOrSkip } from "./helpers/server";
  4  | 
  5  | /** Phase 5: My pay and payout details. Signed-out behaviour needs no login; skips when the server isn't running. */
  6  | const HOST = process.env.PORTAL_E2E_HOST ?? "bha.localhost:3000";
  7  | 
  8  | test("My pay asks a signed-out visitor to sign in", async ({ page }) => {
  9  |   await openOrSkip(page, `http://${HOST}/my-pay`);
  10 |   await expect(page.getByRole("heading", { name: "My pay" })).toBeVisible();
  11 |   const login = page.getByRole("link", { name: "Log in" });
  12 |   await expect(login).toHaveAttribute("href", /callbackUrl=\/my-pay/);
  13 | });
  14 | 
  15 | test("the My pay sign-in prompt is accessible", async ({ page }) => {
  16 |   await openOrSkip(page, `http://${HOST}/my-pay`);
  17 |   const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  18 |   expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
  19 | });
  20 | 
  21 | test("pay and payout details are private to the signed-in person", async () => {
  22 |   const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
  23 |   const ctx = await request.newContext({ baseURL: base, extraHTTPHeaders: { host: HOST, "x-forwarded-host": HOST } });
  24 |   let get;
  25 |   try { get = await ctx.get("/api/member/my-pay"); } catch { test.skip(true, "dev server not running"); return; }
> 26 |   expect(get.status()).toBe(401);
     |                        ^ Error: expect(received).toBe(expected) // Object.is equality
  27 |   expect((await ctx.get("/api/member/payout-details")).status()).toBe(401);
  28 |   expect((await ctx.put("/api/member/payout-details", { data: { method: "payid", payid: "a@b.co" } })).status()).toBe(401);
  29 |   expect((await ctx.get("/api/member/my-umpire-payments")).status()).toBe(401);
  30 | });
  31 | 
  32 | test("staff-only pay endpoints refuse a signed-out caller", async () => {
  33 |   const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
  34 |   const ctx = await request.newContext({ baseURL: base, extraHTTPHeaders: { host: HOST, "x-forwarded-host": HOST } });
  35 |   let r;
  36 |   try { r = await ctx.get("/api/admin/umpire-payments/central"); } catch { test.skip(true, "dev server not running"); return; }
  37 |   expect([401, 403]).toContain(r.status());
  38 |   expect([401, 403]).toContain((await ctx.get("/api/admin/finance/association/bha/paid-services")).status());
  39 |   expect([401, 403]).toContain((await ctx.patch("/api/admin/season-competitions/x/fixtures/y/attendance", { data: { umpireId: "u", attendance: "no_show" } })).status());
  40 | });
  41 | 
```