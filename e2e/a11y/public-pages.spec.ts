import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * Accessibility and mobile checks for pages anyone can open (no login, no database needed).
 * Runs at a phone width and a desktop width. Fails on serious or critical WCAG 2 A/AA problems,
 * on sideways scrolling at phone width, and on a missing viewport tag.
 * Add a page by adding its path to PAGES.
 */
const PAGES = ["/login", "/login/forgot-password", "/privacy"];
const SIZES = [
  { name: "phone", width: 375, height: 667 },
  { name: "desktop", width: 1280, height: 800 },
];

async function open(page: Page, path: string) {
  const res = await page.goto(path, { waitUntil: "networkidle", timeout: 60_000 });
  expect(res?.status(), `${path} should load`).toBeLessThan(400);
}

for (const size of SIZES) {
  for (const path of PAGES) {
    test(`${path} is accessible at ${size.name} width`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await open(page, path);

      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(
        bad.map((v) => `${v.id} (${v.impact}): ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(", ")}`),
      ).toEqual([]);
    });
  }
}

for (const path of PAGES) {
  test(`${path} fits a phone screen`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await open(page, path);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, "page scrolls sideways on a phone").toBeLessThanOrEqual(1);
    await expect(page.locator('meta[name="viewport"]')).toHaveCount(1);
    await expect(page.locator("html")).toHaveAttribute("lang", /.+/);
  });
}
