// Fonts, sizes, colours and "pills" for the page editor. Everything here is an allow-list: the editor only offers these,
// and the server sanitiser only keeps matching values.

export const FONT_FAMILIES = [
  { label: "Default", value: "" },
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Trebuchet", value: "'Trebuchet MS', Helvetica, sans-serif" },
  { label: "Georgia", value: "Georgia, 'Times New Roman', serif" },
  { label: "Times", value: "'Times New Roman', Times, serif" },
  { label: "Courier", value: "'Courier New', Courier, monospace" },
] as const;

export const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48] as const;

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
