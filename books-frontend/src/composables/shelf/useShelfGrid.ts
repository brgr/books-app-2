import { computed, shallowRef, type Ref } from "vue";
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

  /**
   * While a book is dragged, the grid shows it in the cell under the finger, to see where it will go.
   * `from` is the book's original index in `books`, `to` is the cell it's currently shown in.
   * If no book is dragged, `bookBeingDragged` is null.
   */
  const bookBeingDragged = shallowRef<{ from: number; to: number } | null>(null);

  /**
   * The books as the grid shows them.
   *
   * Normally, that's the same as `books`. It differs, however, when a book is being dragged, as then the
   * book being dragged is shown out-of-place from `books` _while_ being dragged.
   */
  const booksAsShown = computed(() => {
    const shown = books.value.map((book, index) => ({ book, index }));

    if (bookBeingDragged.value) {
      shown.splice(bookBeingDragged.value.to, 0, ...shown.splice(bookBeingDragged.value.from, 1));
    }

    return shown;
  });

  /** The books to render, each with its index in `books` and its row in the grid. */
  const tiles = computed(() => {
    const { start, end } = indexRange(
      layout.value,
      books.value.length,
      rowsNearScreen.value.startRow,
      rowsNearScreen.value.endRow,
    );

    return booksAsShown.value.slice(start, end).map(({ book, index }, i) => ({
      book,
      index,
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

  /**
   * Shows the book at index `from` in `books` in the cell at `x`, `y` on screen, shifting the books in between by one
   * cell.
   */
  function showBookBeingDragged(from: number, x: number, y: number) {
    const to = indexAtPoint(x, y);
    if (to !== null) {
      bookBeingDragged.value = { from, to };
    }
  }

  /** Shows all books in their own cells again. */
  function clearBookBeingDragged() {
    bookBeingDragged.value = null;
  }

  return { style, tiles, showBookBeingDragged, clearBookBeingDragged };
}
