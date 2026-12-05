/** How the shelf grid places its books: in columns of equal width, each book in a 2:3 cell. */
export interface GridLayout {
  columns: number;
  columnWidth: number;
  gap: number;
}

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
    return {
      columns: narrowColumns,
      columnWidth: Math.max(0, (width - narrowGap * (narrowColumns - 1)) / narrowColumns),
      gap: narrowGap,
    };
  }

  return { columns: Math.floor((width + gap) / (columnWidth + gap)), columnWidth, gap };
}

/**
 * Returns the index of the cell at `x`, `y`, relative to the grid's top left corner.
 *
 * If (x, y) points to a gap or outside the grid, then this returns the index of the nearest cell.
 * If its beyond the last book, then this returns the index of the last book.
 */
export function indexAt(layout: GridLayout, count: number, x: number, y: number): number {
  // 1.5 matches the cell's aspect ration of 2:3
  const rowHeight = layout.columnWidth * 1.5;
  const column = Math.floor((x + layout.gap / 2) / (layout.columnWidth + layout.gap));
  const row = Math.floor((y + layout.gap / 2) / (rowHeight + layout.gap));

  const clampedColumn = Math.min(layout.columns - 1, Math.max(0, column));
  return Math.min(count - 1, Math.max(0, row) * layout.columns + clampedColumn);
}
