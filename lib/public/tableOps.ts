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
const blank = (tag: string) => { const el = document.createElement(tag); el.innerHTML = "<br>"; return el; };
const span = (c: HTMLTableCellElement, k: "colSpan" | "rowSpan") => Math.max(1, Number(c[k]) || 1);

export const isHeaderRow = (row: HTMLTableRowElement) => row.cells.length > 0 && Array.from(row.cells).every((c) => c.tagName === "TH");

/** Where every cell sits once merged cells (colspan/rowspan) are taken into account. */
interface Grid { rows: (HTMLTableCellElement | undefined)[][]; pos: Map<HTMLTableCellElement, { r: number; c: number }>; width: number }
function gridOf(table: HTMLTableElement): Grid {
  const trs = rowsOf(table);
  const rows: (HTMLTableCellElement | undefined)[][] = trs.map(() => []);
  const pos = new Map<HTMLTableCellElement, { r: number; c: number }>();
  trs.forEach((tr, r) => {
    let c = 0;
    for (const cell of Array.from(tr.cells)) {
      while (rows[r][c]) c++;
      pos.set(cell, { r, c });
      for (let i = 0; i < Math.min(span(cell, "rowSpan"), trs.length - r); i++) for (let j = 0; j < span(cell, "colSpan"); j++) rows[r + i][c + j] = cell;
      c += span(cell, "colSpan");
    }
  });
  return { rows, pos, width: Math.max(0, ...rows.map((r) => r.length)) };
}
const setSpan = (c: HTMLTableCellElement, k: "colspan" | "rowspan", n: number) => { if (n > 1) c.setAttribute(k, String(n)); else c.removeAttribute(k); };
/** Put `cell` into row `tr` at grid column `col`, before the first cell that starts at or after it. */
function insertAt(tr: HTMLTableRowElement, cell: HTMLElement, col: number, g: Grid) {
  const ref = Array.from(tr.cells).find((x) => (g.pos.get(x)?.c ?? Infinity) >= col) ?? null;
  tr.insertBefore(cell, ref);
}

export function addRow(cell: HTMLTableCellElement, where: "above" | "below"): HTMLTableCellElement | null {
  const table = cell.closest("table") as HTMLTableElement;
  const g = gridOf(table);
  const p = g.pos.get(cell)!;
  const trs = rowsOf(table);
  // Nothing goes above the header row (that would put a body row over it), so it goes below instead.
  const at = where === "above" && !isHeaderRow(trs[p.r]) ? p.r : p.r + span(cell, "rowSpan");
  const fresh = document.createElement("tr");
  const grown = new Set<HTMLTableCellElement>();
  for (let col = 0; col < g.width; col++) {
    const over = at < trs.length ? g.rows[at][col] : undefined;
    if (over && (g.pos.get(over)?.r ?? at) < at) { if (!grown.has(over)) { grown.add(over); setSpan(over, "rowspan", span(over, "rowSpan") + 1); } continue; }
    fresh.appendChild(blank("td"));
  }
  if (at < trs.length) trs[at].before(fresh);
  else (table.tBodies[table.tBodies.length - 1] ?? table).appendChild(fresh);
  return fresh.cells[0] ?? null;
}

export function addColumn(cell: HTMLTableCellElement, where: "left" | "right") {
  const table = cell.closest("table") as HTMLTableElement;
  const g = gridOf(table);
  const p = g.pos.get(cell)!;
  const at = where === "left" ? p.c : p.c + span(cell, "colSpan");
  const grown = new Set<HTMLTableCellElement>();
  rowsOf(table).forEach((tr, r) => {
    const over = g.rows[r][at];
    if (over && (g.pos.get(over)?.c ?? at) < at) { if (!grown.has(over)) { grown.add(over); setSpan(over, "colspan", span(over, "colSpan") + 1); } return; }
    insertAt(tr, blank(isHeaderRow(tr) ? "th" : "td"), at, g);
  });
}

/** Removes the row (or the whole table when it is the last row). Returns false if the table was removed. */
export function deleteRow(cell: HTMLTableCellElement): boolean {
  const table = cell.closest("table") as HTMLTableElement;
  const trs = rowsOf(table);
  if (trs.length <= 1) { table.remove(); return false; }
  const g = gridOf(table);
  const r = g.pos.get(cell)!.r;
  for (const c of new Set(g.rows[r].filter(Boolean) as HTMLTableCellElement[])) {
    const at = g.pos.get(c)!;
    if (at.r < r) setSpan(c, "rowspan", span(c, "rowSpan") - 1);
    else if (span(c, "rowSpan") > 1 && trs[r + 1]) {
      // A merged cell that starts here carries on into the next row.
      const moved = c.cloneNode(true) as HTMLTableCellElement;
      setSpan(moved, "rowspan", span(c, "rowSpan") - 1);
      insertAt(trs[r + 1], moved, at.c, g);
    }
  }
  trs[r].remove();
  return true;
}

export function deleteColumn(cell: HTMLTableCellElement): boolean {
  const table = cell.closest("table") as HTMLTableElement;
  const g = gridOf(table);
  if (g.width <= 1) { table.remove(); return false; }
  const col = g.pos.get(cell)!.c;
  const seen = new Set<HTMLTableCellElement>();
  for (const row of g.rows) {
    const c = row[col];
    if (!c || seen.has(c)) continue;
    seen.add(c);
    if (span(c, "colSpan") > 1) setSpan(c, "colspan", span(c, "colSpan") - 1); else c.remove();
  }
  return true;
}

export const hasHeader = (table: HTMLTableElement) => !!table.rows[0] && isHeaderRow(table.rows[0]);

/** A second header row (a sub-heading band) sits directly under the first header row. */
export const hasSubHeader = (table: HTMLTableElement) => hasHeader(table) && !!table.rows[1] && isHeaderRow(table.rows[1]);

/** Turn the second row into a sub-header row (th) or back into ordinary cells. Needs a first header row. */
export function toggleSubHeader(table: HTMLTableElement): boolean {
  if (!hasHeader(table) || !table.rows[1]) return false;
  swapRow(table.rows[1], isHeaderRow(table.rows[1]) ? "td" : "th");
  return true;
}

/** Turn the first row into a header row (th) or back into ordinary cells (td), keeping merges and colours. Turning it off also clears a sub-header. */
export function toggleHeader(table: HTMLTableElement) {
  const first = table.rows[0];
  if (!first) return;
  const turningOff = hasHeader(table);
  if (turningOff && hasSubHeader(table)) swapRow(table.rows[1], "td");
  swapRow(first, turningOff ? "td" : "th");
}

function swapRow(row: HTMLTableRowElement, to: "td" | "th") {
  for (const c of Array.from(row.cells)) {
    const n = document.createElement(to);
    for (const a of Array.from(c.attributes)) n.setAttribute(a.name, a.value);
    n.innerHTML = c.innerHTML;
    c.replaceWith(n);
  }
}

/** The cell reached by Tab (next / prev) or an arrow key (up / down / left / right), or null at the table edge. */
export function neighbourCell(cell: HTMLTableCellElement, dir: "next" | "prev" | "up" | "down" | "left" | "right"): HTMLTableCellElement | null {
  const table = cell.closest("table") as HTMLTableElement;
  const g = gridOf(table);
  const p = g.pos.get(cell);
  if (!p) return null;
  if (dir === "next" || dir === "prev") {
    const all = rowsOf(table).flatMap((tr) => Array.from(tr.cells));
    return all[all.indexOf(cell) + (dir === "next" ? 1 : -1)] ?? null;
  }
  const hit = (r: number, c: number) => { const x = g.rows[r]?.[c]; return x && x !== cell ? x : null; };
  if (dir === "up") return hit(p.r - 1, p.c);
  if (dir === "down") return hit(p.r + span(cell, "rowSpan"), p.c);
  if (dir === "left") return hit(p.r, p.c - 1);
  return hit(p.r, p.c + span(cell, "colSpan"));
}

const isBlank = (c: HTMLTableCellElement) => !(c.textContent ?? "").trim() && !c.querySelector("img,video,iframe");
function absorb(into: HTMLTableCellElement, other: HTMLTableCellElement) {
  if (!isBlank(other)) { if (isBlank(into)) into.innerHTML = other.innerHTML; else into.innerHTML += "<br>" + other.innerHTML; }
  other.remove();
}

/** Join a cell with the one to its right. Returns false when the neighbour is not the same height (cannot merge cleanly). */
export function mergeRight(cell: HTMLTableCellElement): boolean {
  const g = gridOf(cell.closest("table") as HTMLTableElement);
  const p = g.pos.get(cell)!;
  const next = g.rows[p.r][p.c + span(cell, "colSpan")];
  if (!next || next === cell || g.pos.get(next)!.r !== p.r || span(next, "rowSpan") !== span(cell, "rowSpan")) return false;
  setSpan(cell, "colspan", span(cell, "colSpan") + span(next, "colSpan"));
  absorb(cell, next);
  return true;
}

/** Join a cell with the one below it. */
export function mergeDown(cell: HTMLTableCellElement): boolean {
  const g = gridOf(cell.closest("table") as HTMLTableElement);
  const p = g.pos.get(cell)!;
  const below = g.rows[p.r + span(cell, "rowSpan")]?.[p.c];
  if (!below || below === cell || g.pos.get(below)!.c !== p.c || span(below, "colSpan") !== span(cell, "colSpan")) return false;
  setSpan(cell, "rowspan", span(cell, "rowSpan") + span(below, "rowSpan"));
  absorb(cell, below);
  return true;
}

/** Join every cell in this cell's row into one. */
export function mergeRow(cell: HTMLTableCellElement): number {
  let n = 0;
  while (mergeRight(cell)) n++;
  return n;
}

/** Join every cell in this cell's column into one. */
export function mergeColumn(cell: HTMLTableCellElement): number {
  let n = 0;
  while (mergeDown(cell)) n++;
  return n;
}

export const isMerged = (cell: HTMLTableCellElement) => span(cell, "colSpan") > 1 || span(cell, "rowSpan") > 1;

/** Split a merged cell back into single cells (the text stays in the first one). */
export function unmerge(cell: HTMLTableCellElement): boolean {
  if (!isMerged(cell)) return false;
  const table = cell.closest("table") as HTMLTableElement;
  const g = gridOf(table);
  const p = g.pos.get(cell)!;
  const cs = span(cell, "colSpan"), rs = span(cell, "rowSpan");
  const tag = cell.tagName.toLowerCase();
  const trs = rowsOf(table);
  cell.removeAttribute("colspan"); cell.removeAttribute("rowspan");
  for (let i = 0; i < rs; i++) {
    for (let j = 0; j < cs; j++) {
      if (i === 0 && j === 0) continue;
      const fresh = blank(tag);
      const bg = cell.style.backgroundColor;
      if (bg) fresh.style.backgroundColor = bg;
      // Cells already placed in this row (to the left) keep their order: insert before the first one that starts after this column.
      const row = trs[p.r + i];
      if (!row) continue;
      const ref = Array.from(row.cells).find((x) => { const q = g.pos.get(x); return q ? q.c > p.c + j : false; }) ?? null;
      row.insertBefore(fresh, ref);
    }
  }
  return true;
}

export type CellScope = "cell" | "row" | "column" | "table";

/** Cells covered by a colour choice. */
export function cellsFor(cell: HTMLTableCellElement, scope: CellScope): HTMLTableCellElement[] {
  const table = cell.closest("table") as HTMLTableElement;
  if (scope === "cell") return [cell];
  if (scope === "row") return Array.from((cell.parentElement as HTMLTableRowElement).cells);
  if (scope === "column") { const g = gridOf(table); const c = g.pos.get(cell)!.c; return [...new Set(g.rows.map((r) => r[c]).filter(Boolean) as HTMLTableCellElement[])]; }
  return rowsOf(table).flatMap((r) => Array.from(r.cells));
}

/** Cells touched by a text selection that runs across several cells. */
export function cellsInRange(range: Range, table: HTMLTableElement): HTMLTableCellElement[] {
  return Array.from(table.querySelectorAll<HTMLTableCellElement>("td,th")).filter((c) => range.intersectsNode(c));
}

/** Set (or clear, with null) a background and/or text colour on the given cells. */
export function colourList(cells: HTMLTableCellElement[], c: { background?: string | null; text?: string | null }) {
  for (const el of cells) {
    if (c.background !== undefined) { if (c.background) el.style.backgroundColor = c.background; else el.style.removeProperty("background-color"); }
    if (c.text !== undefined) { if (c.text) el.style.color = c.text; else el.style.removeProperty("color"); }
    if (!el.getAttribute("style")) el.removeAttribute("style");
  }
}

/** Set (or clear, with null) a cell background and/or text colour for a cell, row, column or the whole table. */
export function colourCells(cell: HTMLTableCellElement, scope: CellScope, c: { background?: string | null; text?: string | null }) {
  colourList(cellsFor(cell, scope), c);
}
