# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: a11y\public-pages.spec.ts >> /login/forgot-password is accessible at desktop width
- Location: e2e\a11y\public-pages.spec.ts:23:9

# Error details

```
Error: /login/forgot-password should load

expect(received).toBeLessThan(expected)

Expected: < 400
Received:   404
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
  1  | import { test, expect, type Page } from "@playwright/test";
  2  | import AxeBuilder from "@axe-core/playwright";
  3  | 
  4  | /**
  5  |  * Accessibility and mobile checks for pages anyone can open (no login, no database needed).
  6  |  * Runs at a phone width and a desktop width. Fails on serious or critical WCAG 2 A/AA problems,
  7  |  * on sideways scrolling at phone width, and on a missing viewport tag.
  8  |  * Add a page by adding its path to PAGES.
  9  |  */
  10 | const PAGES = ["/login", "/login/forgot-password", "/privacy"];
  11 | const SIZES = [
  12 |   { name: "phone", width: 375, height: 667 },
  13 |   { name: "desktop", width: 1280, height: 800 },
  14 | ];
  15 | 
  16 | async function open(page: Page, path: string) {
  17 |   const res = await page.goto(path, { waitUntil: "networkidle", timeout: 60_000 });
> 18 |   expect(res?.status(), `${path} should load`).toBeLessThan(400);
     |                                                ^ Error: /login/forgot-password should load
  19 | }
  20 | 
  21 | for (const size of SIZES) {
  22 |   for (const path of PAGES) {
  23 |     test(`${path} is accessible at ${size.name} width`, async ({ page }) => {
  24 |       await page.setViewportSize({ width: size.width, height: size.height });
  25 |       await open(page, path);
  26 | 
  27 |       const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  28 |       const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  29 |       expect(
  30 |         bad.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`),
  31 |       ).toEqual([]);
  32 |     });
  33 |   }
  34 | }
  35 | 
  36 | for (const path of PAGES) {
  37 |   test(`${path} fits a phone screen`, async ({ page }) => {
  38 |     await page.setViewportSize({ width: 375, height: 667 });
  39 |     await open(page, path);
  40 |     const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  41 |     expect(overflow, "page scrolls sideways on a phone").toBeLessThanOrEqual(1);
  42 |     await expect(page.locator('meta[name="viewport"]')).toHaveCount(1);
  43 |     await expect(page.locator("html")).toHaveAttribute("lang", /.+/);
  44 |   });
  45 | }
  46 | 
```