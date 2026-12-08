import { computed, type Ref, shallowRef, useTemplateRef } from "vue";
import type { Book } from "../../api/types";
import { cellTopLeft, indexAt, indexRange } from "./gridLayout";
import { useGridLayout } from "./useGridLayout";
import { useRowsNearScreen } from "./useRowsNearScreen";
import { useScrollWhileDragging } from "./useScrollWhileDragging";
import { type ShelfDragOptions, useShelfDrag } from "./useShelfDrag";

/** How long a book that's let go takes to glide from the finger or mouse into its cell. */
const settleMs = 230;

/**
 * Lays out the grid `gridEl` for `books`, finds the books to render: those in the rows near the screen, and lets a finger
 * drag them to other cells.
 */
export function useShelfGrid(
  gridEl: Ref<HTMLElement | null>,
  books: Ref<Book[]>,
  canDrag: Ref<boolean>,
  onBookLifted: ShelfDragOptions["onBookLifted"],
  onBookDragStart: ShelfDragOptions["onBookDragStart"],
  onBookDropped: (from: number, to: number) => void,
) {
  const { layout, style } = useGridLayout(
    gridEl,
    computed(() => books.value.length),
  );
  const rowsNearScreen = useRowsNearScreen(gridEl, layout);

  /**
   * While a book is dragged, the grid shows it in the cell under the finger, to see where it will go.
   * `originalBookIndex` is the book's index in `books`, `to` is the cell it's currently shown in.
   * If no book is dragged, `bookBeingDragged` is null.
   */
  const bookBeingDragged = shallowRef<{ originalBookIndex: number; to: number } | null>(null);

  /**
   * The books as the grid shows them.
   *
   * Normally, that's the same as `books`. It differs, however, when a book is being dragged, as then the
   * book being dragged is shown out-of-place from `books` _while_ being dragged.
   */
  const booksAsShown = computed(() => {
    const shown = books.value.map((book, index) => ({ book, index }));

    if (bookBeingDragged.value) {
      shown.splice(bookBeingDragged.value.to, 0, ...shown.splice(bookBeingDragged.value.originalBookIndex, 1));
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

  let currentDrag: { originalBookIndex: number; x: number; y: number } | null = null;

  const scrollWhileDragging = useScrollWhileDragging(() => {
    if (currentDrag) {
      showBookBeingDragged(currentDrag.originalBookIndex, currentDrag.x, currentDrag.y);
    }
  });

  /**
   * The copy of the book being dragged that follows the finger or mouse: which book, where its cell was on screen when
   * the drag started, and where the finger or mouse was then. Null while no book is dragged.
   */
  const copyOfBookTileBeingDragged = shallowRef<{ book: Book; rect: DOMRect; startX: number; startY: number } | null>(
    null,
  );

  /**
   * The copy's element, `ref="copyOfBookTileBeingDraggedEl"` in the template. Each move shifts it directly, without
   * redrawing the grid.
   */
  const copyOfBookTileBeingDraggedEl = useTemplateRef<HTMLElement>("copyOfBookTileBeingDraggedEl");

  /**
   * Shows a copy of the book at index `originalBookIndex` in `books` over its cell, to follow the finger or mouse from
   * `x`, `y`.
   */
  function showCopyOfBookTileBeingDragged(originalBookIndex: number, x: number, y: number) {
    const tile = gridEl.value?.querySelector<HTMLElement>(`[data-index="${originalBookIndex}"]`);
    const book = books.value[originalBookIndex];
    if (tile && book) {
      copyOfBookTileBeingDragged.value = { book, rect: tile.getBoundingClientRect(), startX: x, startY: y };
    }

    // The element is still there if the copy of the book dragged before is still gliding into its cell
    const el = copyOfBookTileBeingDraggedEl.value;
    if (el) {
      el.style.transition = "";
      el.style.transform = "";
    }
  }

  /** Moves the copy of the book being dragged by as much as the finger or mouse moved since the drag started. */
  function moveCopyOfBookTileBeingDragged(x: number, y: number) {
    const copy = copyOfBookTileBeingDragged.value;
    if (copy && copyOfBookTileBeingDraggedEl.value) {
      copyOfBookTileBeingDraggedEl.value.style.transform = `translate(${x - copy.startX}px, ${y - copy.startY}px)`;
    }
  }

  /**
   * Lets the copy of the book being dragged glide from the finger or mouse into the book's cell, then shows the book
   * there again.
   */
  function settleCopyOfBookTileBeingDragged() {
    const copy = copyOfBookTileBeingDragged.value;
    const el = copyOfBookTileBeingDraggedEl.value;
    const grid = gridEl.value?.getBoundingClientRect();
    // Where the book is now: in its new place once it's dropped, back in its old one if the drag ended otherwise
    const index = books.value.findIndex((book) => book.id === copy?.book.id);

    const hideCopy = () => {
      // Unless a new drag has shown a copy of its own meanwhile
      if (copyOfBookTileBeingDragged.value === copy) {
        copyOfBookTileBeingDragged.value = null;
      }
    };

    if (!copy || !el || !grid || index === -1 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      hideCopy();
      return;
    }

    const cell = cellTopLeft(layout.value, index);
    el.style.transition = `transform ${settleMs}ms ease-out`;
    el.style.transform = `translate(${grid.left + cell.x - copy.rect.left}px, ${grid.top + cell.y - copy.rect.top}px)`;
    setTimeout(hideCopy, settleMs);
  }

  /**
   * Shows the book at index `originalBookIndex` in `books` in the cell at `x`, `y` on screen, shifting the books in
   * between by one cell. Scrolls the page while `y` is near its top or bottom edge.
   */
  function showBookBeingDragged(originalBookIndex: number, x: number, y: number) {
    if (currentDrag) {
      moveCopyOfBookTileBeingDragged(x, y);
    } else {
      showCopyOfBookTileBeingDragged(originalBookIndex, x, y);
    }

    currentDrag = { originalBookIndex, x, y };
    const to = indexAtPoint(x, y);
    // Only when the book goes to another cell: each new value redraws the grid, and in Firefox and Safari, a redraw
    // puts books still sliding aside right at their end
    if (to !== null && to !== bookBeingDragged.value?.to) {
      bookBeingDragged.value = { originalBookIndex, to };
    }
    scrollWhileDragging.scrollFor(y);
  }

  /**
   * Reports that the dragged book was dropped: `originalBookIndex` is its index in `books`, `to` the cell it's now
   * dropped into.
   */
  function dropBookBeingDragged() {
    if (bookBeingDragged.value) {
      onBookDropped(bookBeingDragged.value.originalBookIndex, bookBeingDragged.value.to);
    }
  }

  /** Shows all books in their own cells again, and stops scrolling the page. */
  function clearBookBeingDragged() {
    bookBeingDragged.value = null;
    settleCopyOfBookTileBeingDragged();
    currentDrag = null;
    scrollWhileDragging.stop();
  }

  const { heldBook, onTouchStart, onPointerDown } = useShelfDrag({
    books,
    canDrag,
    onBookLifted,
    onBookDragStart,
    onBookDrag: showBookBeingDragged,
    onBookDropped: dropBookBeingDragged,
    onBookDragEnd: clearBookBeingDragged,
  });

  return { style, tiles, heldBook, copyOfBookTileBeingDragged, onTouchStart, onPointerDown };
}
