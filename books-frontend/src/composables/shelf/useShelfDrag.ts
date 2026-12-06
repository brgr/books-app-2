import { computed, onBeforeUnmount, shallowRef, type Ref } from "vue";
import type { Book } from "../../api/types";
import { swallowNextClick } from "../../utils/click";

export interface ShelfDragOptions {
  /** The books in the grid, in the order shown. */
  books: Ref<Book[]>;
  /** Whether a held book may be dragged right now. */
  canDrag: Ref<boolean>;
  /** The finger let go of a held book without moving it: the book is lifted. `rect` is where the book sits on screen. */
  onBookLifted: (bookId: number, rect: DOMRect) => void;
  /** The finger dragged the book at `bookIndex` in `books` to `x`, `y` on screen. */
  onBookDrag: (bookIndex: number, x: number, y: number) => void;
  /** The finger let go of a dragged book: the book is dropped. */
  onBookDropped: () => void;
  /** The drag ended: the finger let go, or the browser took the touch over. */
  onBookDragEnd: () => void;
}

/**
 * How long a finger must rest on a book before the touch stops being a tap or a scroll. After this, the book is held.
 */
const longPressMs = 350;

/**
 * How far, in CSS pixels, a resting finger may wander during the hold and still count as a long press.
 */
const longPressMoveThreshold = 10;

/**
 * How far, in CSS pixels, the finger must move from where it first touched to start dragging a held book. More than
 * `longPressMoveThreshold`, which the finger may already have wandered during the hold.
 */
const dragThreshold = longPressMoveThreshold + 6;

/**
 * A touchscreen press that's ongoing and hasn't lasted long enough to be a LongPres (i.e. one that'd hold the
 * book).
 * Letting go at this point would result in a tap, moving the finger would result in a scroll, and keeping it
 * pressed would result in holding the book.
 */
interface OngoingPress {
  held: false;
  book: Book;
  bookIndex: number;
  tile: HTMLElement;
  startX: number;
  startY: number;
  timer: ReturnType<typeof setTimeout>;
}

/** A long press, which means the book is held. */
interface LongPress {
  held: true;
  dragging: false;
  book: Book;
  bookIndex: number;
  /** Where the book sat on screen when it was first held. */
  rect: DOMRect;
  startX: number;
  startY: number;
}

/** A held book that the finger moved away from where it was held. */
interface Drag {
  held: true;
  dragging: true;
  book: Book;
  bookIndex: number;
}

/** A finger on a book, from the first contact until it lets go. */
type BookTileTouch = OngoingPress | LongPress | Drag;

/** How far the finger has moved from where it first touched. */
function distanceMoved(press: OngoingPress | LongPress, touch: Touch) {
  return Math.hypot(touch.clientX - press.startX, touch.clientY - press.startY);
}

function preventDefault(event: Event) {
  if (event.cancelable) {
    event.preventDefault();
  }
}

/**
 * Shows a book in the grid as held while a finger holds it.
 * It also swallows the click that letting go of such a book sends. Such a click must not open the book.
 *
 * Each tile carries its index in `books` as `data-index`.
 */
export function useShelfDrag(options: ShelfDragOptions) {
  const { books, canDrag, onBookLifted, onBookDrag, onBookDropped, onBookDragEnd } = options;

  const bookTileTouch = shallowRef<BookTileTouch | null>(null);

  /** The book a finger holds, until it lets go. */
  const heldBook = computed(() => (bookTileTouch.value?.held ? bookTileTouch.value.book : null));

  function onTouchStart(event: TouchEvent) {
    endTouch();

    const touch = event.touches[0];
    const tile = (event.target as Element | null)?.closest<HTMLElement>("[data-index]");
    const bookIndex = Number(tile?.dataset.index);
    const book = books.value[bookIndex];

    if (event.touches.length !== 1 || !touch || !tile || !book) {
      return;
    }

    bookTileTouch.value = {
      held: false,
      book,
      bookIndex,
      tile,
      startX: touch.clientX,
      startY: touch.clientY,
      timer: setTimeout(hold, longPressMs),
    };
    // Not passive, so the page can be kept from scrolling once the book is held
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: false });
    document.addEventListener("touchcancel", endTouch);
  }

  function hold() {
    if (!bookTileTouch.value || bookTileTouch.value.held) {
      return;
    }

    const { book, bookIndex, tile, startX, startY } = bookTileTouch.value;
    // The menu needs the tile's normal size, so measure it before the tile is drawn held, which makes it larger
    bookTileTouch.value = {
      held: true,
      dragging: false,
      book,
      bookIndex,
      rect: tile.getBoundingClientRect(),
      startX,
      startY,
    };
  }

  function onTouchMove(event: TouchEvent) {
    const touch = event.touches[0];
    const current = bookTileTouch.value;
    if (!current || !touch) {
      return;
    }

    if (current.held) {
      // While the book is held, the finger doesn't scroll the page
      preventDefault(event);

      if (!current.dragging) {
        if (!canDrag.value || distanceMoved(current, touch) <= dragThreshold) {
          return;
        }
        bookTileTouch.value = { held: true, dragging: true, book: current.book, bookIndex: current.bookIndex };
      }

      onBookDrag(current.bookIndex, touch.clientX, touch.clientY);

      return;
    }

    // The finger moved on before the hold completed: a scroll, which the page goes ahead with
    if (distanceMoved(current, touch) > longPressMoveThreshold) {
      endTouch();
    }
  }

  function onTouchEnd(event: TouchEvent) {
    if (!bookTileTouch.value || event.touches.length > 0) {
      return;
    }

    if (bookTileTouch.value.held) {
      // Letting go would otherwise click whatever is under the finger now: the menu's backdrop, or the book
      preventDefault(event);
      swallowNextClick();
      if (bookTileTouch.value.dragging) {
        onBookDropped();
      } else {
        onBookLifted(bookTileTouch.value.book.id, bookTileTouch.value.rect);
      }
    }
    endTouch();
  }

  function endTouch() {
    if (bookTileTouch.value && !bookTileTouch.value.held) {
      clearTimeout(bookTileTouch.value.timer);
    }
    if (bookTileTouch.value?.held && bookTileTouch.value.dragging) {
      onBookDragEnd();
    }

    bookTileTouch.value = null;

    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", endTouch);
  }

  onBeforeUnmount(endTouch);

  return { heldBook, onTouchStart };
}
