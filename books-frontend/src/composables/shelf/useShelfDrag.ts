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

/** A touch on a book, from the first touch until the finger lets go. */
interface Press {
  book: Book;
  tile: HTMLElement;
  startX: number;
  startY: number;
  /**
   * `pressing` until the hold completes: lifting the finger is still a tap, and moving it a scroll.
   * `pickedUp` once the book is picked up: the finger no longer scrolls the page, and lifting it doesn't click.
   */
  state: "pressing" | "pickedUp";
  timer: ReturnType<typeof setTimeout>;
}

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

  let press: Press | null = null;

  function onTouchStart(event: TouchEvent) {
    endPress();
    const touch = event.touches[0];
    const tile = (event.target as Element | null)?.closest<HTMLElement>("[data-index]");
    const book = books.value[Number(tile?.dataset.index)];
    if (event.touches.length !== 1 || !touch || !tile || !book) {
      return;
    }

    press = {
      book,
      tile,
      startX: touch.clientX,
      startY: touch.clientY,
      state: "pressing",
      timer: setTimeout(pickUp, longPressMs),
    };
    // Not passive, so the page can be kept from scrolling once the book is picked up
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: false });
    document.addEventListener("touchcancel", endPress);
  }

  function pickUp() {
    if (press?.state !== "pressing") {
      return;
    }

    press.state = "pickedUp";
    onPickUp(press.book.id, press.tile.getBoundingClientRect());
  }

  function onTouchMove(event: TouchEvent) {
    const touch = event.touches[0];
    if (!press || !touch) {
      return;
    }

    if (press.state === "pickedUp") {
      // While the book is picked up, the finger doesn't scroll the page
      preventDefault(event);
      return;
    }

    // The finger moved on before the hold completed: a scroll, which the page goes ahead with
    if (Math.hypot(touch.clientX - press.startX, touch.clientY - press.startY) > longPressMoveThreshold) {
      endPress();
    }
  }

  function onTouchEnd(event: TouchEvent) {
    if (!press || event.touches.length > 0) {
      return;
    }

    if (press.state === "pickedUp") {
      // Lifting the finger would otherwise click whatever is under it now: the menu's backdrop, or the book
      preventDefault(event);
      swallowNextClick();
    }
    endPress();
  }

  function endPress() {
    if (press) {
      clearTimeout(press.timer);
    }
    press = null;

    document.removeEventListener("touchmove", onTouchMove);
    document.removeEventListener("touchend", onTouchEnd);
    document.removeEventListener("touchcancel", endPress);
  }

  onBeforeUnmount(endPress);

  return { onTouchStart };
}
