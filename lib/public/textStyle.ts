// Fonts, sizes, colours and "pills" for the page editor. Everything here is an allow-list: the editor only offers these,
// and the server sanitiser only keeps matching values.

export const FONT_FAMILIES = [
  { label: "Default", value: "" },
  // Office fonts: shown as-is on Windows/Office devices, with a close fallback elsewhere.
  { label: "Aptos", value: "Aptos, 'Segoe UI', Calibri, Arial, sans-serif" },
  { label: "Calibri", value: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif" },
  { label: "Segoe UI", value: "'Segoe UI', Roboto, Arial, sans-serif" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Trebuchet", value: "'Trebuchet MS', Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
  { label: "Times", value: "'Times New Roman', Times, serif" },
  { label: "Courier", value: "'Courier New', Courier, monospace" },
  // Web fonts: loaded from Google Fonts only on pages that use them, so they look the same on every device.
  { label: "Open Sans", value: "'Open Sans', Arial, sans-serif" },
  { label: "Roboto", value: "Roboto, Arial, sans-serif" },
  { label: "Lato", value: "Lato, Arial, sans-serif" },
  { label: "Montserrat", value: "Montserrat, Arial, sans-serif" },
  { label: "Poppins", value: "Poppins, Arial, sans-serif" },
  { label: "Oswald", value: "Oswald, Impact, sans-serif" },
  { label: "Merriweather", value: "Merriweather, Georgia, serif" },
  { label: "Playfair Display", value: "'Playfair Display', Georgia, serif" },
] as const;

/** One stylesheet covering every web font above; the browser only downloads the ones a page actually uses. */
export const WEB_FONTS_URL =
  "https://fonts.googleapis.com/css2?family=Lato:wght@400;700&family=Merriweather:wght@400;700&family=Montserrat:wght@400;700&family=Open+Sans:wght@400;700&family=Oswald:wght@400;700&family=Playfair+Display:wght@400;700&family=Poppins:wght@400;700&family=Roboto:wght@400;700&display=swap";

/** True when saved page html uses one of the web fonts (so the stylesheet is worth loading). */
export const usesWebFonts = (html: string) => /font-family:[^;"]*(Open Sans|Roboto|Lato|Montserrat|Poppins|Oswald|Merriweather|Playfair Display)/i.test(html);

export const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64, 72, 96, 120] as const;

/** Colour swatches offered everywhere a colour is chosen. */
export const PALETTE = [
  "#0f172a", "#475569", "#ffffff", "#dc2626", "#ea580c", "#f59e0b", "#16a34a", "#0d9488",
  "#2563eb", "#4f46e5", "#9333ea", "#db2777", "#fee2e2", "#fef3c7", "#dcfce7", "#dbeafe", "#f1f5f9",
] as const;

const HEX = /^#[0-9a-f]{6}$/i;
export const cleanColor = (c: string | null | undefined): string | null => (c && HEX.test(c.trim()) ? c.trim().toLowerCase() : null);

/** Perceived brightness test, so a pill's default text colour stays readable on its background. */
export function readableOn(bg: string): string {
  const c = cleanColor(bg);
  if (!c) return "#0f172a";
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#0f172a" : "#ffffff";
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export interface TextStyle { fontFamily?: string; fontSize?: number; color?: string }

/** Wrap already-safe inner html in a span carrying the chosen font, size and colour. */
export function styledSpan(innerHtml: string, s: TextStyle): string {
  const parts: string[] = [];
  if (s.fontFamily && FONT_FAMILIES.some((f) => f.value === s.fontFamily)) parts.push(`font-family:${s.fontFamily.replace(/"/g, "'")}`);
  if (s.fontSize && (FONT_SIZES as readonly number[]).includes(s.fontSize)) parts.push(`font-size:${s.fontSize}px`);
  const col = cleanColor(s.color);
  if (col) parts.push(`color:${col}`);
  return parts.length ? `<span style="${parts.join(";")}">${innerHtml}</span>` : innerHtml;
}

/** A small rounded label with its own background and text colour. */
export function pillHtml(text: string, bg: string, fg: string): string | null {
  const t = text.trim();
  const b = cleanColor(bg), f = cleanColor(fg);
  if (!t || !b || !f) return null;
  return `<span style="display:inline-block;padding:2px 12px;border-radius:9999px;background-color:${b};color:${f};font-weight:600">${esc(t)}</span>&nbsp;`;
}

function setStyle(el: HTMLElement, s: TextStyle) {
  if (s.fontFamily && FONT_FAMILIES.some((f) => f.value === s.fontFamily)) el.style.fontFamily = s.fontFamily;
  if (s.fontSize && (FONT_SIZES as readonly number[]).includes(s.fontSize)) el.style.fontSize = `${s.fontSize}px`;
  const col = cleanColor(s.color);
  if (col) el.style.color = col;
}

/** Apply font, size and colour to whole cells (used when a row, column or table has been picked). */
export function styleCells(cells: HTMLElement[], s: TextStyle) {
  for (const c of cells) { setStyle(c, s); clearInside(c, s); }
}

function clearInside(el: HTMLElement, s: TextStyle) {
  for (const key of Object.keys(s) as (keyof TextStyle)[]) {
    if (s[key] === undefined) continue;
    el.querySelectorAll<HTMLElement>("[style]").forEach((d) => d.style.removeProperty(key === "fontFamily" ? "font-family" : key === "fontSize" ? "font-size" : "color"));
  }
}

/**
 * Style the selected text in place and return a range covering the styled text, so the caller can keep the words
 * selected while more attributes are chosen. Works text-node by text-node, so selections that cross paragraphs,
 * headings, lists or links are styled correctly and the document structure is never torn apart. A selection across
 * table cells (or the whole table) styles each cell instead, so the table stays intact.
 */
export function applyTextStyle(range: Range, s: TextStyle): Range | null {
  if (range.collapsed) return null;
  const root = range.commonAncestorContainer;
  const anc = root.nodeType === 1 ? (root as Element) : root.parentElement;
  if (anc && !anc.closest("td,th")) {
    const table = (anc.tagName === "TABLE" ? anc : anc.closest("table")) as HTMLTableElement | null;
    if (table) {
      const cells = Array.from(table.querySelectorAll<HTMLElement>("td,th")).filter((c) => range.intersectsNode(c));
      if (cells.length) {
        for (const c of cells) { setStyle(c, s); clearInside(c, s); }
        const all = document.createRange();
        all.selectNodeContents(table);
        return all;
      }
    }
  }

  const { startContainer: sc, startOffset: so, endContainer: ec, endOffset: eo } = range;
  const walker = document.createTreeWalker(root.nodeType === 3 ? (root.parentNode as Node) : root, 4 /* SHOW_TEXT */);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) if (range.intersectsNode(n)) nodes.push(n as Text);
  const spans: HTMLElement[] = [];
  for (let node of nodes) {
    const start = node === sc ? so : 0;
    const end = node === ec ? eo : node.data.length;
    if (start >= end) continue;
    if (!node.data.slice(start, end).trim() && nodes.length > 1) continue; // spacing between blocks
    if (end < node.data.length) node.splitText(end);
    if (start > 0) node = node.splitText(start);
    const parent = node.parentElement;
    let span: HTMLElement;
    if (parent && parent.tagName === "SPAN" && parent.hasAttribute("style") && parent.childNodes.length === 1) span = parent;
    else { span = document.createElement("span"); node.replaceWith(span); span.appendChild(node); }
    setStyle(span, s);
    clearInside(span, s);
    spans.push(span);
  }
  if (!spans.length) return null;
  const out = document.createRange();
  out.setStartBefore(spans[0]);
  out.setEndAfter(spans[spans.length - 1]);
  return out;
}

const firstFamily = (v: string) => v.split(",")[0].replace(/["']/g, "").trim().toLowerCase();

/** The font (as one of our listed values, or "" for the page default) and size in px that the given element is shown with. */
export function describeText(el: Element): { family: string; size: number } {
  const cs = getComputedStyle(el);
  const first = firstFamily(cs.fontFamily || "");
  const hit = FONT_FAMILIES.find((f) => f.value && firstFamily(f.value) === first);
  const size = Math.round(parseFloat(cs.fontSize) || 0);
  return { family: hit?.value ?? "", size };
}
