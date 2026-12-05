import { onBeforeUnmount, type Ref } from "vue";
import type { Book } from "../../api/types";
import { swallowNextClick } from "../../utils/click";

export interface ShelfDragOptions {
  /** The books in the grid, in the order shown. */
  books: Ref<Book[]>;
  /** A finger rested on a book long enough to pick it up; `rect` is where the book sits on screen. */
  onPickUp: (bookId: number, rect: DOMRect) => void;
}

/**
 * How long a finger must rest on a book before the touch stops being a tap or a scroll. After this, the book is picked up
 * and its context menu opens.
 */
const longPressMs = 350;

/**
 * How far, in CSS pixels, a resting finger may wander during the hold and still count as a long press.
 */
const longPressMoveThreshold = 10;

/**
 * A touchscreen press that's ongoing and hasn't lasted long enough to be a LongPres (i.e. one that'd pick up the
 * book).
 * Lifting the finger at this point would result in a tap, moving it would result in a scroll, and keeping it
 * pressed would result in picking up the book.
 */
interface OngoingPress {
  pickedUp: false;
  book: Book;
  tile: HTMLElement;
  startX: number;
  startY: number;
  timer: ReturnType<typeof setTimeout>;
}

/** A long press, which means the book was picked up. */
interface LongPress {
  pickedUp: true;
  book: Book;
}

/** A press on a book, from the first contact until the finger lets go. */
type BookTilePress = OngoingPress | LongPress;

function preventDefault(event: Event) {
  if (event.cancelable) {
    event.preventDefault();
  }
}

/**
 * Picks up a book in the grid when a finger holds it.
 * It also swallows the click that letting go of such a book sends. Such a click must not open the book.
 *
 * Each tile carries its index in `books` as `data-index`.
 */
export function useShelfDrag(options: ShelfDragOptions) {
  const { books, onPickUp } = options;

  let bookTilePress: BookTilePress | null = null;

  function onTouchStart(event: TouchEvent) {
    endPress();
    const touch = event.touches[0];
    const tile = (event.target as Element | null)?.closest<HTMLElement>("[data-index]");
    const book = books.value[Number(tile?.dataset.index)];
    if (event.touches.length !== 1 || !touch || !tile || !book) {
      return;
    }

    bookTilePress = {
      pickedUp: false,
      book,
      tile,
      startX: touch.clientX,
      startY: touch.clientY,
      timer: setTimeout(pickUp, longPressMs),
    };
    // Not passive, so the page can be kept from scrolling once the book is picked up
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: false });
    document.addEventListener("touchcancel", endPress);
  }

  function pickUp() {
    if (!bookTilePress || bookTilePress.pickedUp) {
      return;
    }

    const { book, tile } = bookTilePress;
    bookTilePress = { pickedUp: true, book };
    onPickUp(book.id, tile.getBoundingClientRect());
  }

  function onTouchMove(event: TouchEvent) {
    const touch = event.touches[0];
    if (!bookTilePress || !touch) {
      return;
    }

    if (bookTilePress.pickedUp) {
      // While the book is picked up, the finger doesn't scroll the page
      preventDefault(event);
      return;
    }

    // The finger moved on before the hold completed: a scroll, which the page goes ahead with
    const distance = Math.hypot(touch.clientX - bookTilePress.startX, touch.clientY - bookTilePress.startY);
    if (distance > longPressMoveThreshold) {
      endPress();
    }
  }

  function onTouchEnd(event: TouchEvent) {
    if (!bookTilePress || event.touches.length > 0) {
      return;
    }

    if (bookTilePress.pickedUp) {
      // Lifting the finger would otherwise click whatever is under it now: the menu's backdrop, or the book
      preventDefault(event);
      swallowNextClick();
    }
    endPress();
  }

  function endPress() {
    if (bookTilePress && !bookTilePress.pickedUp) {
      clearTimeout(bookTilePress.timer);
    }
    bookTilePress = null;

    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", endPress);
  }

  onBeforeUnmount(endPress);

  return { onTouchStart };
}
