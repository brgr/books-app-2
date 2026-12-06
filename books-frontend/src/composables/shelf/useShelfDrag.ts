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
  state: "touched";
  book: Book;
  bookIndex: number;
  tile: HTMLElement;
  startX: number;
  startY: number;
  timer: ReturnType<typeof setTimeout>;
}

/** A long press, which means the book is held. */
interface LongPress {
  state: "held";
  book: Book;
  bookIndex: number;
  /** Where the book sat on screen when it was first held. */
  rect: DOMRect;
  startX: number;
  startY: number;
}

/** A held book that the finger moved away from where it was held. */
interface Drag {
  state: "dragging";
  book: Book;
  bookIndex: number;
}

/** A finger on a book, from the first contact until it lets go. */
type BookPress = OngoingPress | LongPress | Drag;

/** How far the finger has moved from where it first touched. */
function distanceMoved(press: OngoingPress | LongPress, x: number, y: number) {
  return Math.hypot(x - press.startX, y - press.startY);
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

  const bookPress = shallowRef<BookPress | null>(null);

  /** The book a finger holds, until it lets go. */
  const heldBook = computed(() => {
    const press = bookPress.value;
    return press && press.state !== "touched" ? press.book : null;
  });

  function onTouchStart(event: TouchEvent) {
    endPress();

    const touch = event.touches[0];
    const tile = (event.target as Element | null)?.closest<HTMLElement>("[data-index]");
    const bookIndex = Number(tile?.dataset.index);
    const book = books.value[bookIndex];

    if (event.touches.length !== 1 || !touch || !tile || !book) {
      return;
    }

    bookPress.value = {
      state: "touched",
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
    document.addEventListener("touchcancel", endPress);
  }

  function hold() {
    if (bookPress.value?.state !== "touched") {
      return;
    }

    const { book, bookIndex, tile, startX, startY } = bookPress.value;
    // The menu needs the tile's normal size, so measure it before the tile is drawn held, which makes it larger
    bookPress.value = {
      state: "held",
      book,
      bookIndex,
      rect: tile.getBoundingClientRect(),
      startX,
      startY,
    };
  }

  function onTouchMove(event: TouchEvent) {
    const touch = event.touches[0];
    const current = bookPress.value;
    if (!current || !touch) {
      return;
    }

    if (current.state !== "touched") {
      // While the book is held, the finger doesn't scroll the page
      preventDefault(event);
      dragTo(current, touch.clientX, touch.clientY);

      return;
    }

    // The finger moved on before the hold completed: a scroll, which the page goes ahead with
    if (distanceMoved(current, touch.clientX, touch.clientY) > longPressMoveThreshold) {
      endPress();
    }
  }

  function onTouchEnd(event: TouchEvent) {
    if (!bookPress.value || event.touches.length > 0) {
      return;
    }

    if (bookPress.value.state !== "touched") {
      // Letting go would otherwise click whatever is under the finger now: the menu's backdrop, or the book
      preventDefault(event);
      swallowNextClick();
      if (bookPress.value.state === "dragging") {
        onBookDropped();
      } else {
        onBookLifted(bookPress.value.book.id, bookPress.value.rect);
      }
    }
    endPress();
  }

  /** Drags the held book to `x`, `y` on screen, once it has moved far enough from where it was pressed. */
  function dragTo(press: LongPress | Drag, x: number, y: number) {
    if (press.state === "held") {
      if (!canDrag.value || distanceMoved(press, x, y) <= dragThreshold) {
        return;
      }
      bookPress.value = { state: "dragging", book: press.book, bookIndex: press.bookIndex };
    }

    onBookDrag(press.bookIndex, x, y);
  }

  /** Ends the press: stops the drag, if there is one, and stops listening to the finger. */
  function endPress() {
    if (bookPress.value?.state === "touched") {
      clearTimeout(bookPress.value.timer);
    }
    if (bookPress.value?.state === "dragging") {
      onBookDragEnd();
    }

    bookPress.value = null;

    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", endPress);
  }

  onBeforeUnmount(endPress);

  return { heldBook, onTouchStart };
}
