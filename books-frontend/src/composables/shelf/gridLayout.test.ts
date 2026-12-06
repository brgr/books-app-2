import { describe, expect, it } from "vitest";
import { cellTopLeft, gridLayout, indexAt, indexRange, rowAt, rowsNear } from "./gridLayout";

describe("gridLayout", () => {
  it("shares a narrow grid's width between four columns", () => {
    expect(gridLayout(356)).toEqual({ columns: 4, columnWidth: 80, rowHeight: 120, gap: 12 });
    expect(gridLayout(448).columns).toBe(4);
  });

  it("fits as many 120px columns as there is room for in a wider grid", () => {
    expect(gridLayout(449)).toEqual({ columns: 3, columnWidth: 120, rowHeight: 180, gap: 20 });
    expect(gridLayout(700)).toEqual({ columns: 5, columnWidth: 120, rowHeight: 180, gap: 20 });
  });
});

describe("indexAt", () => {
  // 356px wide: four columns of 80×120px cells, 12px gaps
  const layout = gridLayout(356);

  it("finds the cell at a point, and the nearer cell for a point in a gap", () => {
    expect(indexAt(layout, 40, 10, 10)).toBe(0);
    expect(indexAt(layout, 40, 85, 10)).toBe(0);
    expect(indexAt(layout, 40, 87, 10)).toBe(1);
    expect(indexAt(layout, 40, 10, 260)).toBe(8);
  });

  it("finds the nearest cell for a point outside the grid or past the last book", () => {
    expect(indexAt(layout, 40, -50, -50)).toBe(0);
    expect(indexAt(layout, 40, 1000, 10)).toBe(3);
    expect(indexAt(layout, 10, 10, 5000)).toBe(9);
  });

  it("splits the gap between two rows at its middle", () => {
    // Row 0 ends at y = 120, row 1 starts at y = 132
    expect(indexAt(layout, 40, 10, 125)).toBe(0);
    expect(indexAt(layout, 40, 10, 127)).toBe(4);
  });

  it("keeps the row for a point beside the grid", () => {
    expect(indexAt(layout, 40, -50, 270)).toBe(8);
    expect(indexAt(layout, 40, 1000, 270)).toBe(11);
  });

  it("finds the last book for a point after it in the last row", () => {
    // 10 books: the last row holds books 8 and 9
    expect(indexAt(layout, 10, 300, 270)).toBe(9);
  });

  it("works with the wide layout's cells and gaps", () => {
    // 700px wide: five columns of 120×180px cells, 20px gaps
    const wide = gridLayout(700);
    expect(indexAt(wide, 40, 129, 10)).toBe(0);
    expect(indexAt(wide, 40, 131, 10)).toBe(1);
    expect(indexAt(wide, 40, 10, 210)).toBe(5);
  });
});

describe("cellTopLeft", () => {
  // 356px wide: four columns of 80×120px cells, 12px gaps
  const layout = gridLayout(356);

  it("finds the top left corner of a cell, counting the cells and gaps before it", () => {
    expect(cellTopLeft(layout, 0)).toEqual({ x: 0, y: 0 });
    expect(cellTopLeft(layout, 1)).toEqual({ x: 92, y: 0 });
    expect(cellTopLeft(layout, 9)).toEqual({ x: 92, y: 264 });
  });
});

describe("rowAt", () => {
  // 356px wide: rows of 120px with 12px gaps. Row 1 starts at y = 132, row 2 at y = 264
  const layout = gridLayout(356);

  it("finds the row at a height, and the row above for a height in a gap", () => {
    expect(rowAt(layout, 10)).toBe(0);
    expect(rowAt(layout, 125)).toBe(0);
    expect(rowAt(layout, 132)).toBe(1);
    expect(rowAt(layout, 270)).toBe(2);
  });

  it("finds the first row for a height above the grid", () => {
    expect(rowAt(layout, -500)).toBe(0);
  });
});

describe("indexRange", () => {
  // Four columns
  const layout = gridLayout(356);

  it("finds the books in a range of rows", () => {
    expect(indexRange(layout, 40, 0, 1)).toEqual({ start: 0, end: 4 });
    expect(indexRange(layout, 40, 1, 3)).toEqual({ start: 4, end: 12 });
  });

  it("stays within the books", () => {
    expect(indexRange(layout, 10, 0, 10)).toEqual({ start: 0, end: 10 });
    expect(indexRange(layout, 10, 5, 6)).toEqual({ start: 10, end: 10 });
  });
});

describe("rowsNear", () => {
  // 356px wide: a row every 132px
  const layout = gridLayout(356);

  it("finds the visible rows, plus one screen above and one below", () => {
    // Rows 10 to 14 are visible, rows 5 to 20 near it
    expect(rowsNear(layout, { top: 1320, height: 660 })).toEqual({ startRow: 5, endRow: 21 });
  });

  it("starts at the first row near the grid's top", () => {
    expect(rowsNear(layout, { top: -100, height: 600 })).toEqual({ startRow: 0, endRow: 9 });
  });
});
