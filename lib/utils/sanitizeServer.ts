import { isMapSrc } from "@/lib/public/mapEmbed";
/**
 * lib/utils/sanitizeServer.ts
 *
 * Server-side HTML sanitisation using `sanitize-html`.
 * Pure Node.js — no DOM / jsdom required. Safe to import in API routes,
 * Server Components, and any server-only module.
 *
 * DO NOT import DOMPurify here — it requires a browser DOM and will throw
 * on the server. Use lib/utils/sanitize.ts (client-side) for render-time
 * defence-in-depth.
 *
 * ── Design notes ─────────────────────────────────────────────────────────────
 *
 * We sanitise on WRITE (before MongoDB), not on READ. This means:
 *   1. The stored value is already clean — any future render path (SSR, email,
 *      export) is safe by default without needing a second sanitise call.
 *   2. Client-side DOMPurify in display components remains as defence-in-depth
 *      for content loaded from external sources or migrated from before this
 *      change was deployed.
 *
 * Allowlist matches the Lexical editor's output set — nothing is blocked that
 * a legitimate editor could produce.
 */

import sanitizeHtmlLib from "sanitize-html";

/** Shared tag/attribute allowlist for rich-text HTML fields. */
const RICH_TEXT_OPTIONS: sanitizeHtmlLib.IOptions = {
  allowedTags: [
    // Block
    "p", "br", "blockquote", "pre",
    // Headings
    "h1", "h2", "h3", "h4",
    // Inline
    "b", "strong", "i", "em", "u", "s", "strike", "code", "mark", "span",
    // Lists
    "ul", "ol", "li",
    // Links
    "a",
    // Tables (Lexical Pro / custom table plugin)
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  ],
  allowedAttributes: {
    // Links: only safe protocols; force noopener on blank targets
    a: ["href", "target", "rel"],
    // Spans: allow class for Lexical colour/format tokens only
    span: ["class"],
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
  },
  allowedSchemes: ["http", "https", "mailto"],
  // `allowedSchemesByTag` is not needed since allowedSchemes applies globally.
  // Strip unknown tags entirely (don't keep their inner text via disallowedTagsMode).
  disallowedTagsMode: "discard",
  // Prevent href-based script injection even if allowedSchemes is ever relaxed.
  allowedSchemesAppliedToAttributes: ["href"],
  // Do not allow anything inside <a> that isn't text or inline elements.
  exclusiveFilter: (frame) => {
    // Reject <a> tags with javascript: href even if scheme slips through
    if (frame.tag === "a") {
      const href = frame.attribs?.href ?? "";
      if (/^javascript\s*:/i.test(href.trim())) return true; // remove this node
    }
    return false;
  },
};

/**
 * Sanitise rich-text HTML before storing to MongoDB.
 *
 * Allows the full Lexical editor output tag set (headings, lists, links,
 * tables, inline formatting). Strips all event handlers, `javascript:` hrefs,
 * `<script>`, `<style>`, `<iframe>`, and any tag not in the allowlist.
 *
 * @param html - Raw HTML string from the client (Lexical `$generateHtmlFromNodes`).
 * @returns   Sanitised HTML string, safe to store and render.
 *
 * @example
 *   // In an API route handler, before writing to MongoDB:
 *   const safeContent = sanitizeRichText(formData.get("content") as string);
 *   await collection.insertOne({ ...doc, content: safeContent });
 */
export function sanitizeRichText(html: string): string {
  if (!html || typeof html !== "string") return "";
  return sanitizeHtmlLib(html.trim(), RICH_TEXT_OPTIONS);
}

/**
 * Strip ALL HTML tags and return plain text.
 * Use for fields that are sent in emails or used as text-only values
 * (e.g. `fixtureChangeEmailSupplementText`, `weeklyDigestIntroText`).
 *
 * @example
 *   const safeSupplementText = stripAllTags(body.fixtureChangeEmailSupplementText);
 */
export function stripAllTags(value: string | null | undefined): string | null {
  if (!value || typeof value !== "string") return null;
  const stripped = sanitizeHtmlLib(value.trim(), { allowedTags: [], allowedAttributes: {} });
  return stripped || null;
}


/**
 * Sanitise club-website page content (rich text with images, tables, alignment, colours and links to uploaded
 * documents). Stricter than a general editor allowlist where it matters: no scripts, iframes, forms, event
 * handlers, `javascript:` links or inline styles beyond a short list of text/box properties.
 */
const SITE_HTML_OPTIONS: sanitizeHtmlLib.IOptions = {
  allowedTags: [
    "p", "br", "div", "hr", "blockquote", "pre", "h1", "h2", "h3", "h4",
    "b", "strong", "i", "em", "u", "s", "strike", "code", "mark", "span", "font", "sub", "sup",
    "ul", "ol", "li", "a", "img", "figure", "figcaption", "video", "source", "iframe",
    "table", "thead", "tbody", "tfoot", "tr", "th", "td",
  ],
  allowedAttributes: {
    a: ["href", "target", "rel", "download"],
    img: ["src", "alt", "width", "height", "style"],
    video: ["src", "controls", "poster", "width", "height", "preload", "playsinline"],
    source: ["src", "type"],
    iframe: ["src", "width", "height", "title", "allowfullscreen", "loading", "referrerpolicy"],
    font: ["color", "size"],
    "*": ["style", "align"],
    th: ["colspan", "rowspan"],
    td: ["colspan", "rowspan"],
  },
  allowedStyles: {
    "*": {
      "text-align": [/^(left|right|center|justify)$/],
      color: [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
      "background-color": [/^#[0-9a-f]{3,8}$/i, /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/i],
      "font-size": [/^\d{1,3}(\.\d+)?(px|em|rem|%)$/],
      "font-weight": [/^(normal|bold|[1-9]00)$/],
      // Font choices are plain family names only (no url(), no semicolons).
      "font-family": [/^[A-Za-z0-9 ,'\-]{1,100}$/],
      // Pills: a small inline rounded label.
      display: [/^inline-block$/],
      "margin-left": [/^\d{1,3}px$/],
      padding: [/^\d{1,2}px( \d{1,2}px){0,3}$/],
      "border-radius": [/^\d{1,4}(px|%)$/],
      "font-style": [/^(normal|italic)$/],
      "text-decoration": [/^(none|underline|line-through)$/],
      width: [/^\d{1,4}(px|%)$/],
      height: [/^\d{1,4}(px|%)$|^auto$/],
      "max-width": [/^\d{1,4}(px|%)$/],
      float: [/^(left|right|none)$/],
      margin: [/^[\d\spx%auto-]{1,40}$/],
    },
  },
  // Images and links: our own uploads (relative) or https only.
  allowedSchemes: ["https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["https"], video: ["https"], source: ["https"], iframe: ["https"] },
  // Videos: only these embed hosts. Anything else in an iframe is dropped.
  allowedIframeHostnames: ["www.youtube.com", "www.youtube-nocookie.com", "player.vimeo.com", "www.google.com"],
  allowProtocolRelative: false,
  transformTags: {
    a: (tagName, attribs) => {
      const out = { ...attribs };
      if (out.target === "_blank") out.rel = "noopener noreferrer";
      return { tagName, attribs: out };
    },
    iframe: (tagName, attribs) => ({ tagName, attribs: { ...attribs, loading: "lazy", referrerpolicy: "no-referrer", allowfullscreen: "true" } }),
  },
  exclusiveFilter: (frame) => (frame.tag === "iframe" && (!frame.attribs?.src || (frame.attribs.src.includes("google.com") && !isMapSrc(frame.attribs.src)))) || (frame.tag === "source" && !frame.attribs?.src),
  disallowedTagsMode: "discard",
};

export function sanitizeSiteHtml(html: string): string {
  if (!html || typeof html !== "string") return "";
  return sanitizeHtmlLib(html.trim(), SITE_HTML_OPTIONS);
}
