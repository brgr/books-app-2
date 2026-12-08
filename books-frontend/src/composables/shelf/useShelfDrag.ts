import { computed, onBeforeUnmount, shallowRef, type Ref } from "vue";
import type { Book } from "../../api/types";
import { swallowNextClick } from "../../utils/click";

export interface ShelfDragOptions {
  /** The books in the grid, in the order shown. */
  books: Ref<Book[]>;
  /** Whether a held book may be dragged right now. */
  canDrag: Ref<boolean>;
  /** A finger held a book for `liftMs` without dragging it: the book is lifted. `rect` is where it sits on screen. */
  onBookLifted: (bookId: number, rect: DOMRect) => void;
  /** The finger or mouse moved a pressed book far enough to drag it. */
  onBookDragStart: () => void;
  /** The finger or mouse dragged the book at `bookIndex` in `books` to `x`, `y` on screen. */
  onBookDrag: (bookIndex: number, x: number, y: number) => void;
  /** The finger or mouse button let go of a dragged book: the book is dropped. */
  onBookDropped: () => void;
  /** The drag ended: the finger or mouse button let go, or the browser took the press over. */
  onBookDragEnd: () => void;
}

/**
 * How long a finger must rest on a book before the touch stops being a tap or a scroll. After this, the book is held.
 */
const longPressMs = 350;

/**
 * How long a finger must rest on a book before the book is lifted and its menu opens. Before that, a held book can be
 * dragged without the menu opening first.
 */
const liftMs = 800;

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
 * A touchscreen press that's ongoing and hasn't lasted long enough to be a LongPress (i.e. one that'd hold the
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
  startX: number;
  startY: number;
}

/** The left mouse button pressed on a book. Letting go clicks the book, moving the mouse far enough drags it. */
interface MousePress {
  state: "left-mouse-pressed";
  book: Book;
  bookIndex: number;
  startX: number;
  startY: number;
}

/** A book that the finger or mouse moved away from where it was pressed. */
interface Drag {
  state: "dragging";
  book: Book;
  bookIndex: number;
}

/** A finger or mouse button on a book, from the first contact until it lets go. */
type BookPress = OngoingPress | LongPress | MousePress | Drag;

/** How far the finger or mouse has moved from where it first pressed. */
function distanceMoved(press: OngoingPress | LongPress | MousePress, x: number, y: number) {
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
  const { books, canDrag, onBookLifted, onBookDragStart, onBookDrag, onBookDropped, onBookDragEnd } = options;

  const bookPress = shallowRef<BookPress | null>(null);

  /** The book a finger holds or the mouse drags, until it lets go. */
  const heldBook = computed(() => {
    const press = bookPress.value;
    return press?.state === "held" || press?.state === "dragging" ? press.book : null;
  });

  /** The book tile that `target` is in, with its book and that book's index in `books`. Null outside a tile. */
  function bookTileOf(target: EventTarget | null) {
    const tile = (target as Element | null)?.closest<HTMLElement>("[data-index]");
    const bookIndex = Number(tile?.dataset.index);
    const book = books.value[bookIndex];

    return tile && book ? { tile, book, bookIndex } : null;
  }

  // Touch

  function onTouchStart(event: TouchEvent) {
    // Keeps a held or dragged book with its finger when another finger touches the grid
    if (bookPress.value?.state === "held" || bookPress.value?.state === "dragging") {
      return;
    }
    endPress();

    const touch = event.touches[0];
    const pressed = bookTileOf(event.target);
    if (event.touches.length !== 1 || !touch || !pressed) {
      return;
    }
    const { tile, book, bookIndex } = pressed;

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
    const rect = tile.getBoundingClientRect();
    const press: LongPress = { state: "held", book, bookIndex, startX, startY };
    bookPress.value = press;

    setTimeout(() => {
      // Unless the finger let go or dragged the book meanwhile
      if (bookPress.value === press) {
        onBookLifted(book.id, rect);
      }
    }, liftMs - longPressMs);
  }

  function onTouchMove(event: TouchEvent) {
    const touch = event.touches[0];
    const current = bookPress.value;
    if (!current || !touch) {
      return;
    }

    if (current.state === "held" || current.state === "dragging") {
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

    if (bookPress.value.state === "held" || bookPress.value.state === "dragging") {
      // Letting go would otherwise click whatever is under the finger now: the menu's backdrop, or the book
      preventDefault(event);
      swallowNextClick();
      if (bookPress.value.state === "dragging") {
        onBookDropped();
      }
    }
    endPress();
  }

  // Mouse

  function onPointerDown(event: PointerEvent) {
    // Touches arrive as touch events too, and are handled there
    if (event.pointerType !== "mouse" || event.button !== 0) {
      return;
    }

    endPress();

    const pressed = bookTileOf(event.target);
    if (!pressed) {
      return;
    }

    bookPress.value = {
      state: "left-mouse-pressed",
      book: pressed.book,
      bookIndex: pressed.bookIndex,
      startX: event.clientX,
      startY: event.clientY,
    };
    document.addEventListener("pointermove", onPointerMove);
    document.addEventListener("pointerup", onPointerUp);
    document.addEventListener("pointercancel", endPress);
  }

  function onPointerMove(event: PointerEvent) {
    // Ends the press when the left button is up without a pointerup, e.g. when it was let go in another window
    if ((event.buttons & 1) === 0) {
      endPress();
      return;
    }

    const current = bookPress.value;
    if (current?.state === "left-mouse-pressed" || current?.state === "dragging") {
      dragTo(current, event.clientX, event.clientY);
    }
  }

  function onPointerUp() {
    if (bookPress.value?.state === "dragging") {
      // Letting go would otherwise click the book and open it
      swallowNextClick();
      onBookDropped();
    }
    endPress();
  }

  // Both

  /** Drags the pressed book to `x`, `y` on screen, once it has moved far enough from where it was pressed. */
  function dragTo(press: LongPress | MousePress | Drag, x: number, y: number) {
    if (press.state !== "dragging") {
      if (!canDrag.value || distanceMoved(press, x, y) <= dragThreshold) {
        return;
      }
      bookPress.value = { state: "dragging", book: press.book, bookIndex: press.bookIndex };
      onBookDragStart();
    }

    onBookDrag(press.bookIndex, x, y);
  }

  /** Ends the press: stops the drag, if there is one, and stops listening to the finger and mouse. */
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
    document.removeEventListener("pointermove", onPointerMove);
    document.removeEventListener("pointerup", onPointerUp);
    document.removeEventListener("pointercancel", endPress);
  }

  onBeforeUnmount(endPress);

  return { heldBook, onTouchStart, onPointerDown };
}
