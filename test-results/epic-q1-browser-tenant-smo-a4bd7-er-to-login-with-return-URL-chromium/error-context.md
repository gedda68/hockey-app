# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: epic-q1-browser-tenant-smoke.spec.ts >> unauthenticated /admin sends user to login with return URL
- Location: e2e\epic-q1-browser-tenant-smoke.spec.ts:8:5

# Error details

```
Error: expect(received).toBeTruthy()

Received: false
```

# Page snapshot

```yaml
- main [ref=e2]:
  - generic [ref=e4]:
    - heading "404" [level=1] [ref=e5]
    - heading "This page could not be found." [level=2] [ref=e7]
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | 
  3  | /**
  4  |  * Q1 — lightweight browser smoke (tenant host + auth redirect).
  5  |  * Requires dev server on port 3000; `*.localhost` should resolve to 127.0.0.1.
  6  |  */
  7  | 
  8  | test("unauthenticated /admin sends user to login with return URL", async ({
  9  |   page,
  10 | }) => {
  11 |   try {
  12 |     await page.goto("/admin/associations/test-assoc/competitions", {
  13 |       timeout: 5_000,
  14 |       waitUntil: "domcontentloaded",
  15 |     });
  16 |   } catch {
  17 |     test.skip(true, "dev server not running on localhost:3000");
  18 |     return;
  19 |   }
  20 | 
  21 |   const url = page.url();
  22 |   const atLogin =
  23 |     url.includes("/login") ||
  24 |     url.includes("/admin/login") ||
  25 |     url.includes("/api/auth/sso");
> 26 |   expect(atLogin).toBeTruthy();
     |                   ^ Error: expect(received).toBeTruthy()
  27 |   if (url.includes("/login") || url.includes("/admin/login")) {
  28 |     expect(url).toContain("callbackUrl");
  29 |   }
  30 | });
  31 | 
  32 | test("tenant subdomain home loads (gallery / layout smoke)", async ({ page }) => {
  33 |   try {
  34 |     await page.goto("http://bha.localhost:3000/", {
  35 |       timeout: 5_000,
  36 |       waitUntil: "domcontentloaded",
  37 |     });
  38 |   } catch {
  39 |     test.skip(true, "dev server not running or bha.localhost not resolving");
  40 |     return;
  41 |   }
  42 | 
  43 |   expect(page.url()).toContain("bha.localhost");
  44 |   const title = await page.title();
  45 |   expect(title.length).toBeGreaterThan(0);
  46 | });
  47 | 
  48 | test("tenant subdomain /news loads", async ({ page }) => {
  49 |   try {
  50 |     await page.goto("http://bha.localhost:3000/news", {
  51 |       timeout: 5_000,
  52 |       waitUntil: "domcontentloaded",
  53 |     });
  54 |   } catch {
  55 |     test.skip(true, "dev server not running or bha.localhost not resolving");
  56 |     return;
  57 |   }
  58 | 
  59 |   expect(page.url()).toContain("bha.localhost");
  60 |   await expect(page.locator("body")).toBeVisible();
  61 | });
  62 | 
```