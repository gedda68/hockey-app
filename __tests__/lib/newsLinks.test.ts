import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sanitizeRichText, sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("news content links", () => {
  it("the news editor has Link and Unlink", () => {
    const src = readFileSync("components/admin/NewsFormModal.tsx", "utf8");
    expect(src).toContain("<LinkIcon size={14} /> Link");
    expect(src).toContain("onClick={removeLink}");
    expect(src).toContain("Text to show");
  });
  it("external links survive saving and showing, javascript: ones do not", () => {
    const html = '<p><a href="https://example.com/x" target="_blank" rel="noopener noreferrer">site</a> <a href="javascript:alert(1)">bad</a></p>';
    for (const clean of [sanitizeRichText(html), sanitizeSiteHtml(html)]) {
      expect(clean).toContain('href="https://example.com/x"');
      expect(clean).not.toContain("javascript:");
    }
  });
});

describe("news article hero image", () => {
  it("uses the stored (relative) address, not the host-absolute one next/image rejects", () => {
    const src = readFileSync("app/(website)/news/[articleId]/page.tsx", "utf8");
    expect(src).toContain('const heroSrc = (item.imageUrl || item.image || "").trim();');
    expect(src).toContain("unoptimized\n");
  });
});

describe("news text colour and size", () => {
  it("keeps colour and font-size, drops other styles", () => {
    const html = '<p><span style="color: rgb(200, 0, 0); font-size: 24px; position: fixed">Big red</span></p>';
    const clean = sanitizeSiteHtml(html);
    expect(clean).toContain("color:rgb(200, 0, 0)");
    expect(clean).toContain("font-size:24px");
    expect(clean).not.toContain("position");
  });
  it("news is saved with the site sanitiser so styles survive", () => {
    for (const f of ["app/api/admin/news/route.ts", "app/api/admin/news/[id]/route.ts"]) {
      expect(readFileSync(f, "utf8")).toContain("sanitizeSiteHtml(content)");
    }
  });
  it("the editor offers Size and Colour controls", () => {
    const src = readFileSync("components/admin/NewsFormModal.tsx", "utf8");
    expect(src).toContain('aria-label="Text size"');
    expect(src).toContain('aria-label="Text colour"');
  });
});

describe("public uploads", () => {
  it("news pictures and event documents load for signed-out visitors", () => {
    const proxy = readFileSync("proxy.ts", "utf8");
    expect(proxy).toContain('"/uploads/news"');
    expect(proxy).toContain('"/uploads/events"');
  });
});
