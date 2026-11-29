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
