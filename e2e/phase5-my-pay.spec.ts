import { test, expect, request } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openOrSkip } from "./helpers/server";

/** Phase 5: My pay and payout details. Signed-out behaviour needs no login; skips when the server isn't running. */
const HOST = process.env.PORTAL_E2E_HOST ?? "bha.localhost:3000";

test("My pay asks a signed-out visitor to sign in", async ({ page }) => {
  await openOrSkip(page, `http://${HOST}/my-pay`);
  await expect(page.getByRole("heading", { name: "My pay" })).toBeVisible();
  const login = page.getByRole("link", { name: "Log in" });
  await expect(login).toHaveAttribute("href", /callbackUrl=\/my-pay/);
});

test("the My pay sign-in prompt is accessible", async ({ page }) => {
  await openOrSkip(page, `http://${HOST}/my-pay`);
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(r.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => v.id)).toEqual([]);
});

test("pay and payout details are private to the signed-in person", async () => {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
  const ctx = await request.newContext({ baseURL: base, extraHTTPHeaders: { host: HOST, "x-forwarded-host": HOST } });
  let get;
  try { get = await ctx.get("/api/member/my-pay"); } catch { test.skip(true, "dev server not running"); return; }
  expect(get.status()).toBe(401);
  expect((await ctx.get("/api/member/payout-details")).status()).toBe(401);
  expect((await ctx.put("/api/member/payout-details", { data: { method: "payid", payid: "a@b.co" } })).status()).toBe(401);
  expect((await ctx.get("/api/member/my-umpire-payments")).status()).toBe(401);
});

test("staff-only pay endpoints refuse a signed-out caller", async () => {
  const base = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
  const ctx = await request.newContext({ baseURL: base, extraHTTPHeaders: { host: HOST, "x-forwarded-host": HOST } });
  let r;
  try { r = await ctx.get("/api/admin/umpire-payments/central"); } catch { test.skip(true, "dev server not running"); return; }
  expect([401, 403]).toContain(r.status());
  expect([401, 403]).toContain((await ctx.get("/api/admin/finance/association/bha/paid-services")).status());
  expect([401, 403]).toContain((await ctx.patch("/api/admin/season-competitions/x/fixtures/y/attendance", { data: { umpireId: "u", attendance: "no_show" } })).status());
});
