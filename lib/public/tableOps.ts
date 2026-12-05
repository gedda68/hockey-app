// Table editing for the page editor: build a table, add/delete rows and columns, switch the header row.
// Works on real DOM nodes so the editor can act on whatever table the cursor is in.

export function buildTable(rows: number, cols: number, header: boolean): string {
  const r = Math.min(Math.max(Math.floor(rows) || 3, 1), 30);
  const c = Math.min(Math.max(Math.floor(cols) || 3, 1), 12);
  const row = (tag: "td" | "th") => `<tr>${`<${tag}><br></${tag}>`.repeat(c)}</tr>`;
  return `<table><tbody>${header ? row("th") : ""}${row("td").repeat(header ? r - 1 || 1 : r)}</tbody></table><p><br></p>`;
}

export const cellOf = (node: Node | null): HTMLTableCellElement | null =>
  ((node && (node.nodeType === 1 ? (node as Element) : node.parentElement))?.closest("td,th") as HTMLTableCellElement | null) ?? null;

const rowsOf = (t: HTMLTableElement) => Array.from(t.rows);
const colIndex = (cell: HTMLTableCellElement) => cell.cellIndex;
const blank = (tag: string) => { const el = document.createElement(tag); el.innerHTML = "<br>"; return el; };

export const isHeaderRow = (row: HTMLTableRowElement) => row.cells.length > 0 && Array.from(row.cells).every((c) => c.tagName === "TH");

export function addRow(cell: HTMLTableCellElement, where: "above" | "below"): HTMLTableCellElement | null {
  const row = cell.parentElement as HTMLTableRowElement;
  const fresh = document.createElement("tr");
  for (let i = 0; i < row.cells.length; i++) fresh.appendChild(blank("td"));
  // Adding "above" the header row would make a body row sit over the header, so it goes below instead.
  if (where === "above" && !isHeaderRow(row)) row.before(fresh); else row.after(fresh);
  return fresh.cells[Math.min(colIndex(cell), fresh.cells.length - 1)] ?? null;
}

export function addColumn(cell: HTMLTableCellElement, where: "left" | "right") {
  const table = cell.closest("table") as HTMLTableElement;
  const at = colIndex(cell) + (where === "right" ? 1 : 0);
  for (const row of rowsOf(table)) {
    const header = isHeaderRow(row);
    const fresh = blank(header ? "th" : "td");
    const ref = row.cells[at] ?? null;
    row.insertBefore(fresh, ref);
  }
}

/** Removes the row (or the whole table when it is the last row). Returns false if the table was removed. */
export function deleteRow(cell: HTMLTableCellElement): boolean {
  const table = cell.closest("table") as HTMLTableElement;
  if (table.rows.length <= 1) { table.remove(); return false; }
  (cell.parentElement as HTMLTableRowElement).remove();
  return true;
}

export function deleteColumn(cell: HTMLTableCellElement): boolean {
  const table = cell.closest("table") as HTMLTableElement;
  const at = colIndex(cell);
  if ((table.rows[0]?.cells.length ?? 0) <= 1) { table.remove(); return false; }
  for (const row of rowsOf(table)) row.cells[at]?.remove();
  return true;
}

export const hasHeader = (table: HTMLTableElement) => !!table.rows[0] && isHeaderRow(table.rows[0]);

/** Turn the first row into a header row (th) or back into ordinary cells (td). */
export function toggleHeader(table: HTMLTableElement) {
  const first = table.rows[0];
  if (!first) return;
  const to = hasHeader(table) ? "td" : "th";
  for (const c of Array.from(first.cells)) {
    const n = document.createElement(to);
    n.innerHTML = c.innerHTML;
    c.replaceWith(n);
  }
}

export type CellScope = "cell" | "row" | "column" | "table";

/** Cells covered by a colour choice. */
export function cellsFor(cell: HTMLTableCellElement, scope: CellScope): HTMLTableCellElement[] {
  const table = cell.closest("table") as HTMLTableElement;
  if (scope === "cell") return [cell];
  if (scope === "row") return Array.from((cell.parentElement as HTMLTableRowElement).cells);
  if (scope === "column") return rowsOf(table).map((r) => r.cells[colIndex(cell)]).filter(Boolean);
  return rowsOf(table).flatMap((r) => Array.from(r.cells));
}

/** Set (or clear, with null) a cell background and/or text colour for a cell, row, column or the whole table. */
export function colourCells(cell: HTMLTableCellElement, scope: CellScope, c: { background?: string | null; text?: string | null }) {
  for (const el of cellsFor(cell, scope)) {
    if (c.background !== undefined) { if (c.background) el.style.backgroundColor = c.background; else el.style.removeProperty("background-color"); }
    if (c.text !== undefined) { if (c.text) el.style.color = c.text; else el.style.removeProperty("color"); }
    if (!el.getAttribute("style")) el.removeAttribute("style");
  }
}
