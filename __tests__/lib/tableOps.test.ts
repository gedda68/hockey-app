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
