import { test, type Page } from "@playwright/test";

/** Opens a URL, skipping the test (not failing it) when the dev server or the *.localhost host isn't there. */
export async function openOrSkip(page: Page, url: string): Promise<void> {
  try {
    const res = await page.goto(url, { timeout: 10_000, waitUntil: "domcontentloaded" });
    if (!res) test.skip(true, `no response from ${url}`);
  } catch {
    test.skip(true, `dev server not running, or ${url} does not resolve`);
  }
}
