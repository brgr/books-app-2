/** How the shelf grid places its books: in columns of equal width, each book in a 2:3 cell. */
export interface GridLayout {
  columns: number;
  columnWidth: number;
  rowHeight: number;
  gap: number;
}

// 1.5 matches the cell's aspect ratio of 2:3
const cellHeightPerWidth = 1.5;

/** Up to this width, the grid shows a fixed number of columns that share it */
const narrowMaxWidth = 448;
const narrowColumns = 4;
const narrowGap = 12;

/** A wider grid fits as many columns of this width as there is room for */
const columnWidth = 120;
const gap = 20;

/** Lays out a grid that is `width` wide. */
export function gridLayout(width: number): GridLayout {
  if (width <= narrowMaxWidth) {
    const narrowColumnWidth = Math.max(0, (width - narrowGap * (narrowColumns - 1)) / narrowColumns);

    return {
      columns: narrowColumns,
      columnWidth: narrowColumnWidth,
      rowHeight: narrowColumnWidth * cellHeightPerWidth,
      gap: narrowGap,
    };
  }

  return {
    columns: Math.floor((width + gap) / (columnWidth + gap)),
    columnWidth,
    rowHeight: columnWidth * cellHeightPerWidth,
    gap,
  };
}

/**
 * Returns the index of the cell at `x`, `y`, relative to the grid's top left corner.
 *
 * If (x, y) points to a gap or outside the grid, then this returns the index of the nearest cell.
 * If it's beyond the last book, then this returns the index of the last book.
 */
export function indexAt(layout: GridLayout, count: number, x: number, y: number): number {
  const column = Math.floor((x + layout.gap / 2) / (layout.columnWidth + layout.gap));
  const row = Math.floor((y + layout.gap / 2) / (layout.rowHeight + layout.gap));

  const clampedColumn = Math.min(layout.columns - 1, Math.max(0, column));
  return Math.min(count - 1, Math.max(0, row) * layout.columns + clampedColumn);
}

/** Returns the top left corner of the cell at `index`, relative to the grid's top left corner. */
export function cellTopLeft(layout: GridLayout, index: number) {
  const column = index % layout.columns;
  const row = Math.floor(index / layout.columns);

  return { x: column * (layout.columnWidth + layout.gap), y: row * (layout.rowHeight + layout.gap) };
}

/** Returns the row at height `y`, measured from the grid's top edge. A point in a gap belongs to the row above it. */
export function rowAt(layout: GridLayout, y: number): number {
  return Math.max(0, Math.floor(y / (layout.rowHeight + layout.gap)));
}

/** Returns the rows of the visible part of the grid, plus one screen above and one below. `endRow` is the first row after them. */
export function rowsNear(layout: GridLayout, visible: { top: number; height: number }) {
  const visibleBottom = visible.top + visible.height;

  return {
    startRow: rowAt(layout, visible.top - visible.height),
    endRow: rowAt(layout, visibleBottom + visible.height) + 1,
  };
}

/** Returns the books in the rows from `startRow` up to but not including `endRow`, as indexes for `slice`. */
export function indexRange(layout: GridLayout, count: number, startRow: number, endRow: number) {
  return {
    start: Math.min(count, startRow * layout.columns),
    end: Math.min(count, endRow * layout.columns),
  };
}
