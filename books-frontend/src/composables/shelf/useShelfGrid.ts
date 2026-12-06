import { computed, type Ref } from "vue";
import type { Book } from "../../api/types";
import { indexAt, indexRange } from "./gridLayout";
import { useGridLayout } from "./useGridLayout";
import { useRowsNearScreen } from "./useRowsNearScreen";

/** Lays out the grid `gridEl` for `books`, and finds the books to render: those in the rows near the screen. */
export function useShelfGrid(gridEl: Ref<HTMLElement | null>, books: Ref<Book[]>) {
  const { layout, style } = useGridLayout(
    gridEl,
    computed(() => books.value.length),
  );
  const rowsNearScreen = useRowsNearScreen(gridEl, layout);

  /** The books to render, each with its index in `books` and its row in the grid. */
  const tiles = computed(() => {
    const { start, end } = indexRange(
      layout.value,
      books.value.length,
      rowsNearScreen.value.startRow,
      rowsNearScreen.value.endRow,
    );

    return books.value.slice(start, end).map((book, i) => ({
      book,
      index: start + i,
      row: Math.floor((start + i) / layout.value.columns) + 1,
    }));
  });

  /**
   * Returns the index of the book in `books` that x/y points to, or is closest to.
   *
   * If the grid isn't on the page at all, this returns null.
   */
  function indexAtPoint(x: number, y: number): number | null {
    const grid = gridEl.value?.getBoundingClientRect();
    if (!grid) {
      return null;
    }

    return indexAt(layout.value, books.value.length, x - grid.left, y - grid.top);
  }

  return { style, tiles, indexAtPoint };
}
