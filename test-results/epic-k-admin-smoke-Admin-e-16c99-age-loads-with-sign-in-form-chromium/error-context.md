# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: epic-k-admin-smoke.spec.ts >> Admin entry smoke >> admin login page loads with sign-in form
- Location: e2e\epic-k-admin-smoke.spec.ts:8:7

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('heading', { name: /teams management/i })
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 5000ms
  - waiting for getByRole('heading', { name: /teams management/i })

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
  2  | 
  3  | /**
  4  |  * Epic K4 — lightweight E2E smoke (requires dev server: `pnpm dev`).
  5  |  * Run: `pnpm exec playwright install` once, then `pnpm test:e2e`.
  6  |  */
  7  | test.describe("Admin entry smoke", () => {
  8  |   test("admin login page loads with sign-in form", async ({ page }) => {
  9  |     try {
  10 |       await page.goto("/admin/login");
  11 |     } catch {
  12 |       test.skip(true, "dev server not running on localhost:3000");
  13 |     }
  14 |     await expect(
  15 |       page.getByRole("heading", { name: /teams management/i }),
> 16 |     ).toBeVisible();
     |       ^ Error: expect(locator).toBeVisible() failed
  17 |     await expect(page.getByRole("button", { name: /sign in/i })).toBeVisible();
  18 |     await expect(page.getByLabel(/username or email/i)).toBeVisible();
  19 |   });
  20 | });
  21 | 
```