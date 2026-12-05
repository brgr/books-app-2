import { computed, onBeforeUnmount, shallowRef, type Ref } from "vue";
import type { Book } from "../../api/types";
import { swallowNextClick } from "../../utils/click";

export interface ShelfDragOptions {
  /** The books in the grid, in the order shown. */
  books: Ref<Book[]>;
  /** The finger let go of a lifted book; `rect` is where the book sits on screen. */
  onBookRelease: (bookId: number, rect: DOMRect) => void;
}

/**
 * How long a finger must rest on a book before the touch stops being a tap or a scroll. After this, the book is lifted.
 */
const longPressMs = 350;

/**
 * How far, in CSS pixels, a resting finger may wander during the hold and still count as a long press.
 */
const longPressMoveThreshold = 10;

/**
 * How far, in CSS pixels, the finger must move from where it first touched to start dragging a lifted book. More than
 * `longPressMoveThreshold`, which the finger may already have wandered during the hold.
 */
const dragThreshold = longPressMoveThreshold + 6;

/**
 * A touchscreen press that's ongoing and hasn't lasted long enough to be a LongPres (i.e. one that'd lift the
 * book).
 * Letting go at this point would result in a tap, moving the finger would result in a scroll, and keeping it
 * pressed would result in lifting the book.
 */
interface OngoingPress {
  lifted: false;
  book: Book;
  tile: HTMLElement;
  startX: number;
  startY: number;
  timer: ReturnType<typeof setTimeout>;
}

/** A long press, which means the book was lifted. */
interface LongPress {
  lifted: true;
  dragging: false;
  book: Book;
  /** Where the book sat on screen when it was lifted. */
  rect: DOMRect;
  startX: number;
  startY: number;
}

/** A lifted book that the finger moved away from where it was lifted. */
interface Drag {
  lifted: true;
  dragging: true;
  book: Book;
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
 * Lifts a book in the grid when a finger holds it.
 * It also swallows the click that letting go of such a book sends. Such a click must not open the book.
 *
 * Each tile carries its index in `books` as `data-index`.
 */
export function useShelfDrag(options: ShelfDragOptions) {
  const { books, onBookRelease } = options;

  const bookTileTouch = shallowRef<BookTileTouch | null>(null);

  /** The book a finger holds lifted, until it lets go. */
  const liftedBook = computed(() => (bookTileTouch.value?.lifted ? bookTileTouch.value.book : null));

  function onTouchStart(event: TouchEvent) {
    endTouch();
    const touch = event.touches[0];
    const tile = (event.target as Element | null)?.closest<HTMLElement>("[data-index]");
    const book = books.value[Number(tile?.dataset.index)];
    if (event.touches.length !== 1 || !touch || !tile || !book) {
      return;
    }

    bookTileTouch.value = {
      lifted: false,
      book,
      tile,
      startX: touch.clientX,
      startY: touch.clientY,
      timer: setTimeout(lift, longPressMs),
    };
    // Not passive, so the page can be kept from scrolling once the book is lifted
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: false });
    document.addEventListener("touchcancel", endTouch);
  }

  function lift() {
    if (!bookTileTouch.value || bookTileTouch.value.lifted) {
      return;
    }

    const { book, tile, startX, startY } = bookTileTouch.value;
    // The menu needs the tile's normal size, so measure it before the tile is drawn lifted, which makes it larger
    bookTileTouch.value = { lifted: true, dragging: false, book, rect: tile.getBoundingClientRect(), startX, startY };
  }

  function onTouchMove(event: TouchEvent) {
    const touch = event.touches[0];
    const current = bookTileTouch.value;
    if (!current || !touch) {
      return;
    }

    if (current.lifted) {
      // While the book is lifted, the finger doesn't scroll the page
      preventDefault(event);
      if (!current.dragging && distanceMoved(current, touch) > dragThreshold) {
        bookTileTouch.value = { lifted: true, dragging: true, book: current.book };
      }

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

    if (bookTileTouch.value.lifted) {
      // Letting go would otherwise click whatever is under the finger now: the menu's backdrop, or the book
      preventDefault(event);
      swallowNextClick();
      if (!bookTileTouch.value.dragging) {
        onBookRelease(bookTileTouch.value.book.id, bookTileTouch.value.rect);
      }
    }
    endTouch();
  }

  function endTouch() {
    if (bookTileTouch.value && !bookTileTouch.value.lifted) {
      clearTimeout(bookTileTouch.value.timer);
    }
    bookTileTouch.value = null;

    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", endTouch);
  }

  onBeforeUnmount(endTouch);

  return { liftedBook, onTouchStart };
}
