"use client";

/**
 * Sanitizes an HTML string using DOMPurify to prevent XSS attacks.
 * Only call this in client components — DOMPurify requires a DOM environment.
 *
 * @example
 *   dangerouslySetInnerHTML={{ __html: sanitizeHtml(content) }}
 */
export function sanitizeHtml(html: string): string {
  if (typeof window === "undefined") {
    // Should not be called server-side, but return empty string as a safe fallback.
    return "";
  }
  // Dynamic import keeps DOMPurify out of the server bundle.
  // We use the synchronous require() form here because this runs only in the browser.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const DOMPurify = require("dompurify");
  const clean: string = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p", "br", "b", "strong", "i", "em", "u", "s",
      "ul", "ol", "li", "a", "span", "h1", "h2", "h3", "h4", "font",
    ],
    ALLOWED_ATTR: ["href", "target", "rel", "class", "style", "color", "size"],
    FORCE_BODY: false,
  });
  // Inline styles: keep only text colour and size (nothing that can move or overlay content).
  const box = document.createElement("div");
  box.innerHTML = clean;
  box.querySelectorAll<HTMLElement>("[style]").forEach((el) => {
    const keep = el.getAttribute("style")!
      .split(";")
      .map((d) => d.trim())
      .filter((d) => /^(color|font-size)\s*:\s*(#[0-9a-f]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|\d{1,3}(\.\d+)?(px|em|rem|%))$/i.test(d));
    if (keep.length) el.setAttribute("style", keep.join("; "));
    else el.removeAttribute("style");
  });
  return box.innerHTML;
}
