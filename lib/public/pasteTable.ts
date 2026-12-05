// Turns a table copied from Excel, Google Sheets, Word or Google Docs (or plain tab-separated text) into clean table html
// for the page editor. Keeps the text, line breaks, bold, merged cells and cell colours; drops everything else.

const MAX_ROWS = 200;
const MAX_COLS = 30;
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function toHex(v: string): string | null {
  const s = v.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) return "#" + s.slice(1).split("").map((c) => c + c).join("");
  const m = s.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
  return m ? "#" + [m[1], m[2], m[3]].map((n) => Math.min(255, Number(n)).toString(16).padStart(2, "0")).join("") : null;
}

/** Background colour from a cell's inline style, ignoring white/transparent (the default). */
function cellBackground(el: Element): string | null {
  const style = el.getAttribute("style") ?? "";
  const m = style.match(/(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i);
  const hex = m ? toHex(m[1].split(/\s+/).find((p) => toHex(p)) ?? "") : null;
  return hex && hex !== "#ffffff" ? hex : null;
}

function cellInner(el: Element): string {
  let out = "";
  const walk = (n: Node, bold: boolean) => {
    if (n.nodeType === 3) { const t = (n.textContent ?? "").replace(/\s+/g, " "); if (t.trim() || out) out += bold && t.trim() ? `<b>${esc(t)}</b>` : esc(t); return; }
    if (n.nodeType !== 1) return;
    const e = n as Element;
    const tag = e.tagName.toLowerCase();
    if (tag === "br") { out += "<br>"; return; }
    const w = /font-weight\s*:\s*(bold|[6-9]00)/i.test(e.getAttribute("style") ?? "");
    const isBold = bold || tag === "b" || tag === "strong" || w;
    const block = tag === "p" || tag === "div";
    if (block && out && !out.endsWith("<br>")) out += "<br>";
    e.childNodes.forEach((c) => walk(c, isBold));
  };
  el.childNodes.forEach((c) => walk(c, false));
  return out.replace(/(<br>)+$/, "").trim() || "<br>";
}

function fromHtmlTable(table: HTMLTableElement): string | null {
  const rows = Array.from(table.rows).slice(0, MAX_ROWS);
  if (!rows.length) return null;
  const body = rows.map((r) => {
    const cells = Array.from(r.cells).slice(0, MAX_COLS).map((c) => {
      const tag = c.tagName === "TH" ? "th" : "td";
      const attrs: string[] = [];
      for (const k of ["colspan", "rowspan"] as const) { const n = Number(c.getAttribute(k)); if (n > 1 && n <= MAX_COLS) attrs.push(`${k}="${n}"`); }
      const bg = cellBackground(c);
      if (bg) attrs.push(`style="background-color:${bg}"`);
      return `<${tag}${attrs.length ? " " + attrs.join(" ") : ""}>${cellInner(c)}</${tag}>`;
    });
    return `<tr>${cells.join("")}</tr>`;
  });
  return `<table><tbody>${body.join("")}</tbody></table><p><br></p>`;
}

function fromTabs(text: string): string | null {
  const lines = text.replace(/\r/g, "").split("\n");
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  if (lines.length === 0 || !lines.some((l) => l.includes("\t"))) return null;
  const rows = lines.slice(0, MAX_ROWS).map((l) => l.split("\t").slice(0, MAX_COLS));
  const width = Math.max(...rows.map((r) => r.length));
  const body = rows.map((r) => `<tr>${Array.from({ length: width }, (_, i) => `<td>${esc((r[i] ?? "").replace(/^"([\s\S]*)"$/, "$1").trim()) || "<br>"}</td>`).join("")}</tr>`);
  return `<table><tbody>${body.join("")}</tbody></table><p><br></p>`;
}

/** Clean table html for what was copied, or null when the clipboard does not hold a table. */
export function tableFromClipboard(html: string, text: string): string | null {
  if (html && /<table[\s>]/i.test(html) && typeof DOMParser !== "undefined") {
    const table = new DOMParser().parseFromString(html, "text/html").querySelector("table");
    const out = table ? fromHtmlTable(table as HTMLTableElement) : null;
    if (out) return out;
  }
  return fromTabs(text ?? "");
}
