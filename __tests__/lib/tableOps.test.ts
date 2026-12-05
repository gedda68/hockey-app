// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { addColumn, addRow, buildTable, deleteColumn, deleteRow, hasHeader, toggleHeader } from "@/lib/public/tableOps";

function setup(rows = 3, cols = 3, header = true) {
  document.body.innerHTML = buildTable(rows, cols, header);
  const table = document.querySelector("table") as HTMLTableElement;
  return { table, cell: (r: number, c: number) => table.rows[r].cells[c] };
}

describe("table ops", () => {
  it("builds a table with a header row", () => {
    const { table } = setup(3, 4, true);
    expect(table.rows.length).toBe(3);
    expect(table.rows[0].cells.length).toBe(4);
    expect(hasHeader(table)).toBe(true);
    expect(table.rows[1].cells[0].tagName).toBe("TD");
    expect(setup(2, 2, false).table.querySelector("th")).toBeNull();
  });
  it("adds rows and columns where asked, keeping header cells in the header row", () => {
    const { table, cell } = setup();
    addRow(cell(1, 1), "above");
    expect(table.rows.length).toBe(4);
    expect(table.rows[1].cells.length).toBe(3);
    addColumn(cell(1, 0), "right");
    expect(Array.from(table.rows).every((r) => r.cells.length === 4)).toBe(true);
    expect(table.rows[0].cells[1].tagName).toBe("TH");
    expect(table.rows[2].cells[1].tagName).toBe("TD");
    addColumn(table.rows[0].cells[0], "left");
    expect(table.rows[0].cells[0].tagName).toBe("TH");
  });
  it("never puts a body row above the header", () => {
    const { table, cell } = setup();
    addRow(cell(0, 0), "above");
    expect(hasHeader(table)).toBe(true);
  });
  it("deletes rows and columns, removing the table when nothing is left", () => {
    const { table, cell } = setup(2, 2, false);
    deleteRow(cell(0, 0));
    expect(table.rows.length).toBe(1);
    deleteColumn(cell(0, 0));
    expect(table.rows[0].cells.length).toBe(1);
    expect(deleteColumn(cell(0, 0))).toBe(false);
    expect(document.querySelector("table")).toBeNull();
  });
  it("switches the header row on and off", () => {
    const { table } = setup(3, 3, false);
    toggleHeader(table);
    expect(hasHeader(table)).toBe(true);
    toggleHeader(table);
    expect(hasHeader(table)).toBe(false);
  });
});

import { colourCells } from "@/lib/public/tableOps";
describe("cell colours", () => {
  it("colours a cell, row, column or the whole table, and clears again", () => {
    const { table, cell } = setup(3, 3, false);
    colourCells(cell(1, 1), "cell", { background: "#fee2e2" });
    expect(cell(1, 1).style.backgroundColor).not.toBe("");
    expect(cell(0, 0).style.backgroundColor).toBe("");
    colourCells(cell(1, 1), "row", { background: "#dbeafe", text: "#1e3a8a" });
    expect(Array.from(table.rows[1].cells).every((c) => c.style.backgroundColor !== "")).toBe(true);
    colourCells(cell(2, 2), "column", { background: "#dcfce7" });
    expect(Array.from(table.rows).every((r) => r.cells[2].style.backgroundColor !== "")).toBe(true);
    colourCells(cell(0, 0), "table", { background: null, text: null });
    expect(table.querySelector("[style]")).toBeNull();
  });
});

import { isMerged, mergeColumn, mergeDown, mergeRight, mergeRow, unmerge } from "@/lib/public/tableOps";
const widths = (table: HTMLTableElement) => Array.from(table.rows).map((r) => Array.from(r.cells).reduce((n, c) => n + c.colSpan, 0));

describe("merge and unmerge", () => {
  it("merges right and down, joining the text", () => {
    const { table, cell } = setup(3, 3, false);
    cell(0, 0).textContent = "A"; cell(0, 1).textContent = "B";
    expect(mergeRight(cell(0, 0))).toBe(true);
    expect(cell(0, 0).colSpan).toBe(2);
    expect(cell(0, 0).innerHTML).toBe("A<br>B");
    expect(table.rows[0].cells.length).toBe(2);
    expect(mergeDown(cell(1, 0))).toBe(true);
    expect(cell(1, 0).rowSpan).toBe(2);
    expect(table.rows[2].cells.length).toBe(2);
  });
  it("refuses a merge that would make an uneven table", () => {
    const { cell } = setup(3, 3, false);
    mergeRight(cell(0, 0));
    expect(mergeDown(cell(0, 0))).toBe(false); // the cell below is only one column wide
  });
  it("merges a whole row or column", () => {
    const { table, cell } = setup(3, 3, false);
    expect(mergeRow(cell(0, 0))).toBe(2);
    expect(table.rows[0].cells.length).toBe(1);
    expect(table.rows[0].cells[0].colSpan).toBe(3);
    const t2 = setup(3, 3, false);
    expect(mergeColumn(t2.cell(0, 1))).toBe(2);
    expect(t2.cell(0, 1).rowSpan).toBe(3);
    expect(widths(t2.table)).toEqual([3, 2, 2].map((n, i) => (i === 0 ? 3 : 2)));
  });
  it("unmerges back to single cells, in the right places", () => {
    const { table, cell } = setup(3, 3, false);
    mergeRight(cell(0, 0)); mergeDown(cell(1, 0)); // (1,0) now spans 2 rows
    expect(unmerge(cell(1, 0))).toBe(true);
    expect(isMerged(cell(1, 0))).toBe(false);
    expect(table.rows[2].cells.length).toBe(3);
    expect(unmerge(cell(0, 0))).toBe(true);
    expect(widths(table)).toEqual([3, 3, 3]);
    expect(unmerge(cell(0, 0))).toBe(false);
  });
});

describe("rows and columns around merged cells", () => {
  it("adding a column widens a cell that spans it, and adds cells elsewhere", () => {
    const { table, cell } = setup(3, 3, false);
    mergeRow(cell(0, 0));                // row 0 is one 3-wide cell
    addColumn(cell(1, 1), "right");      // new column after the middle one
    expect(table.rows[0].cells[0].colSpan).toBe(4);
    expect(widths(table)).toEqual([4, 4, 4]);
  });
  it("adding a row below a tall cell extends it", () => {
    const { table, cell } = setup(3, 2, false);
    mergeColumn(cell(0, 0));             // column 0 is one 3-tall cell
    addRow(cell(1, 0), "below");
    expect(table.rows.length).toBe(4);
    expect(table.rows[0].cells[0].rowSpan).toBe(4);
    expect(table.rows[2].cells.length).toBe(1);
  });
  it("deleting a column narrows a spanning cell; deleting a row shrinks or moves tall cells", () => {
    const { table, cell } = setup(3, 3, false);
    mergeRow(cell(0, 0));
    deleteColumn(cell(1, 2));
    expect(table.rows[0].cells[0].colSpan).toBe(2);
    expect(widths(table)).toEqual([2, 2, 2]);
    const t2 = setup(3, 3, false);
    mergeColumn(t2.cell(0, 0));
    deleteRow(t2.cell(0, 1));            // first row goes, the tall cell carries on in row 2
    expect(t2.table.rows.length).toBe(2);
    expect(t2.table.rows[0].cells[0].rowSpan).toBe(2);
    expect(t2.table.rows[0].cells.length).toBe(3);
  });
  it("switching the header row on keeps merged cells", () => {
    const { table, cell } = setup(2, 3, false);
    mergeRow(cell(0, 0));
    toggleHeader(table);
    expect(table.rows[0].cells[0].tagName).toBe("TH");
    expect(table.rows[0].cells[0].colSpan).toBe(3);
  });
});

import { cellsFor, cellsInRange, colourList } from "@/lib/public/tableOps";
describe("picking cells to colour", () => {
  it("colours exactly the picked row, the picked column, or the cells a drag touches", () => {
    const { table, cell } = setup(3, 3, false);
    colourList(cellsFor(cell(1, 1), "row"), { background: "#fee2e2" });
    expect(Array.from(table.rows[1].cells).every((c) => c.style.backgroundColor !== "")).toBe(true);
    expect(cell(0, 0).style.backgroundColor).toBe("");
    colourList(cellsFor(cell(0, 2), "column"), { background: "#dbeafe" });
    expect(table.rows[2].cells[2].style.backgroundColor).not.toBe("");
    const r = document.createRange();
    r.setStart(cell(0, 0), 0); r.setEnd(cell(0, 1), 1);
    expect(cellsInRange(r, table).length).toBe(2);
  });
});
