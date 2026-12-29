# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: phase5-portal-frame.spec.ts >> the frame wraps the page: menu, side rail and a way past the menu
- Location: e2e\phase5-portal-frame.spec.ts:13:5

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('complementary', { name: 'News, nominations and ladder' })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 5000ms
  - waiting for getByRole('complementary', { name: 'News, nominations and ladder' })

```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - main [ref=e2]:
    - generic [ref=e4]:
      - heading "404" [level=1] [ref=e5]
      - heading "This page could not be found." [level=2] [ref=e7]
  - generic [ref=e12] [cursor=pointer]:
    - button "Open Next.js Dev Tools" [ref=e13]:
      - img [ref=e14]
    - generic [ref=e17]:
      - button "Open issues overlay" [ref=e18]:
        - generic [ref=e19]:
          - generic [ref=e20]: "0"
          - generic [ref=e21]: "1"
        - generic [ref=e22]: Insight
      - button "Collapse issues badge" [ref=e23]:
        - img [ref=e24]
  - alert [ref=e26]
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | import AxeBuilder from "@axe-core/playwright";
  3  | import { openOrSkip } from "./helpers/server";
  4  | import { createHostApiContext } from "./helpers/tenantApiContext";
  5  | 
  6  | /**
  7  |  * Phase 5: the association portal frame (menu, rail, club and association logos) on a tenant site.
  8  |  * Needs the dev server and seeded data. Skips when they aren't there.
  9  |  */
  10 | const HOST = process.env.PORTAL_E2E_HOST ?? "bha.localhost:3000";
  11 | const OTHER = process.env.PORTAL_E2E_OTHER_HOST ?? "gha.localhost:3000";
  12 | 
  13 | test("the frame wraps the page: menu, side rail and a way past the menu", async ({ page }) => {
  14 |   await openOrSkip(page, `http://${HOST}/news`);
> 15 |   await expect(page.getByRole("complementary", { name: "News, nominations and ladder" })).toBeVisible();
     |                                                                                           ^ Error: expect(locator).toBeVisible() failed
  16 |   const skip = page.getByRole("link", { name: "Skip to the page" });
  17 |   await expect(skip).toHaveCount(1);
  18 |   await page.keyboard.press("Tab");
  19 |   await expect(skip).toBeFocused();
  20 |   await page.keyboard.press("Enter");
  21 |   await expect(page.locator("#portal-content")).toBeFocused();
  22 | });
  23 | 
  24 | test("every logo link in the footer has a name a screen reader can say", async ({ page }) => {
  25 |   await openOrSkip(page, `http://${HOST}/`);
  26 |   const links = page.locator('section[aria-label="Member clubs"] a, section[aria-label="Member associations"] a, section[aria-label="Related associations"] a');
  27 |   const n = await links.count();
  28 |   test.skip(n === 0, "no club or association logos on this site");
  29 |   for (let i = 0; i < n; i++) {
  30 |     const name = await links.nth(i).getAttribute("aria-label");
  31 |     expect(name?.trim().length, `logo link ${i} needs an aria-label`).toBeGreaterThan(2);
  32 |   }
  33 | });
  34 | 
  35 | test("the frame passes an accessibility scan at phone and desktop widths", async ({ page }) => {
  36 |   for (const [w, h] of [[375, 667], [1280, 800]]) {
  37 |     await page.setViewportSize({ width: w, height: h });
  38 |     await openOrSkip(page, `http://${HOST}/news`);
  39 |     await page.waitForLoadState("networkidle").catch(() => undefined);
  40 |     const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  41 |     const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  42 |     expect(bad.map((v) => `${v.id}: ${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(", ")}`), `at ${w}px`).toEqual([]);
  43 |   }
  44 | });
  45 | 
  46 | test("a repeat page view is served from the kept frame, not a fresh load", async ({ page }) => {
  47 |   await openOrSkip(page, `http://${HOST}/news`); // warms the frame
  48 |   const t = Date.now();
  49 |   const res = await page.goto(`http://${HOST}/news`, { waitUntil: "domcontentloaded" });
  50 |   expect(res?.status()).toBeLessThan(400);
  51 |   expect(Date.now() - t, "a kept frame should load quickly").toBeLessThan(4000);
  52 | });
  53 | 
  54 | test("each association's site lists only its own competitions", async () => {
  55 |   let a, b;
  56 |   try { a = await createHostApiContext(HOST); b = await createHostApiContext(OTHER); } catch { test.skip(true, "no server"); return; }
  57 |   const [ra, rb] = await Promise.all([a.get("/api/public/leagues"), b.get("/api/public/leagues")]).catch(() => [null, null] as const);
  58 |   test.skip(!ra || !rb || !ra.ok() || !rb.ok(), "leagues API not reachable for both hosts");
  59 |   const ids = async (r: NonNullable<typeof ra>) => ((await r.json()).leagues ?? []).map((l: { seasonCompetitionId?: string; id?: string }) => String(l.seasonCompetitionId ?? l.id));
  60 |   const [ia, ib] = await Promise.all([ids(ra!), ids(rb!)]);
  61 |   expect(ia.filter((x: string) => ib.includes(x)), "a competition showed on both associations' sites").toEqual([]);
  62 | });
  63 | 
```