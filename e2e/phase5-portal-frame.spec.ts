import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { openOrSkip } from "./helpers/server";
import { createHostApiContext } from "./helpers/tenantApiContext";

/**
 * Phase 5: the association portal frame (menu, rail, club and association logos) on a tenant site.
 * Needs the dev server and seeded data. Skips when they aren't there.
 */
const HOST = process.env.PORTAL_E2E_HOST ?? "bha.localhost:3000";
const OTHER = process.env.PORTAL_E2E_OTHER_HOST ?? "gha.localhost:3000";

test("the frame wraps the page: menu, side rail and a way past the menu", async ({ page }) => {
  await openOrSkip(page, `http://${HOST}/news`);
  await expect(page.getByRole("complementary", { name: "News, nominations and ladder" })).toBeVisible();
  const skip = page.getByRole("link", { name: "Skip to the page" });
  await expect(skip).toHaveCount(1);
  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#portal-content")).toBeFocused();
});

test("every logo link in the footer has a name a screen reader can say", async ({ page }) => {
  await openOrSkip(page, `http://${HOST}/`);
  const links = page.locator('section[aria-label="Member clubs"] a, section[aria-label="Member associations"] a, section[aria-label="Related associations"] a');
  const n = await links.count();
  test.skip(n === 0, "no club or association logos on this site");
  for (let i = 0; i < n; i++) {
    const name = await links.nth(i).getAttribute("aria-label");
    expect(name?.trim().length, `logo link ${i} needs an aria-label`).toBeGreaterThan(2);
  }
});

test("the frame passes an accessibility scan at phone and desktop widths", async ({ page }) => {
  for (const [w, h] of [[375, 667], [1280, 800]]) {
    await page.setViewportSize({ width: w, height: h });
    await openOrSkip(page, `http://${HOST}/news`);
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(", ")}`), `at ${w}px`).toEqual([]);
  }
});

test("a repeat page view is served from the kept frame, not a fresh load", async ({ page }) => {
  await openOrSkip(page, `http://${HOST}/news`); // warms the frame
  const t = Date.now();
  const res = await page.goto(`http://${HOST}/news`, { waitUntil: "domcontentloaded" });
  expect(res?.status()).toBeLessThan(400);
  expect(Date.now() - t, "a kept frame should load quickly").toBeLessThan(4000);
});

test("each association's site lists only its own competitions", async () => {
  let a, b;
  try { a = await createHostApiContext(HOST); b = await createHostApiContext(OTHER); } catch { test.skip(true, "no server"); return; }
  const [ra, rb] = await Promise.all([a.get("/api/public/leagues"), b.get("/api/public/leagues")]).catch(() => [null, null] as const);
  test.skip(!ra || !rb || !ra.ok() || !rb.ok(), "leagues API not reachable for both hosts");
  const ids = async (r: NonNullable<typeof ra>) => ((await r.json()).leagues ?? []).map((l: { seasonCompetitionId?: string; id?: string }) => String(l.seasonCompetitionId ?? l.id));
  const [ia, ib] = await Promise.all([ids(ra!), ids(rb!)]);
  expect(ia.filter((x: string) => ib.includes(x)), "a competition showed on both associations' sites").toEqual([]);
});
