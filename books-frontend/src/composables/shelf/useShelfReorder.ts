import { computed, ref, type Ref, watch } from "vue";
import { reorderShelfItem } from "../../api/books";
import type { Book, ShelfRef, ShelfReorderRequest } from "../../api/types";

export interface ShelfReorderOptions {
  /** The books to show, in the order the server returned them. */
  loadedBooks: Ref<Book[]>;
  /** Whether there are more books that are not yet loaded. */
  hasMore: Ref<boolean>;
  /** Positions are persisted against this shelf. */
  shelf: ShelfRef;
  /** Whether the shelf's state rules out moving books right now. */
  isReorderBlocked: Ref<boolean>;
  /**
   * Whether the shown books leave out some of the shelf's books, as search results do. Two books shown side by side
   * may then have others between them on the shelf, so a book can only be moved to the top or bottom.
   */
  isFiltered: Ref<boolean>;
  /** Reconcile loaded pages with the server's order. */
  refresh: () => Promise<void>;
}

/**
 * Moves books on a shelf and saves each move, then reloads the shelf to match the server.
 */
export function useShelfReorder(options: ShelfReorderOptions) {
  const { loadedBooks, hasMore, shelf, isReorderBlocked, isFiltered, refresh } = options;

  /**
   * The shelf's books as shown: a copy of `loadedBooks` that a move changes right away, before it is saved. Dropping a
   * dragged book reorders this very array.
   */
  const books = ref<Book[]>([]) as Ref<Book[]>;

  const isSaving = ref(false);

  watch(
    loadedBooks,
    (next) => {
      // While a move is being saved, it's already shown in `books`.
      // `persist` then takes the loaded books once the shelf is actually reloaded.
      if (!isSaving.value) {
        books.value = [...next];
      }
    },
    { immediate: true },
  );

  /**
   * Whether a book may be moved to the top or bottom right now: not while reordering is blocked or an earlier move is
   * still being saved.
   */
  const canMoveToEdge = computed(() => !isReorderBlocked.value && !isSaving.value);

  /** Whether a book may be moved between two others right now: as `canMoveToEdge`, and not while the books are filtered. */
  const canReorder = computed(() => canMoveToEdge.value && !isFiltered.value);

  /**
   * Saves a move to the server, then reloads the shelf in the server's order.
   * If saving fails, `books` goes back to `booksToRestoreOnFailure` before the reload.
   */
  async function persist(payload: ShelfReorderRequest, booksToRestoreOnFailure?: Book[]) {
    isSaving.value = true;

    try {
      await reorderShelfItem(shelf, payload);
    } catch (err) {
      if (booksToRestoreOnFailure) {
        books.value = booksToRestoreOnFailure;
      }

      console.error("Failed to reorder books:", err);
    }

    try {
      await refresh();
      // The watcher on `loadedBooks` doesn't run when the refetch changed nothing, e.g. when the server rejected a move
      books.value = [...loadedBooks.value];
    } catch (err) {
      console.error("Failed to refresh shelf:", err);
    } finally {
      isSaving.value = false;
    }
  }

  /** Moves the book at index `from` in `books` to index `to`, and saves its new place between its neighbors. */
  async function moveBook(from: number, to: number) {
    if (from === to || !canReorder.value) {
      return;
    }

    const previousBooks = [...books.value];
    const updatedBooks = [...previousBooks];
    const [movedBook] = updatedBooks.splice(from, 1);

    if (!movedBook) {
      return;
    }

    updatedBooks.splice(to, 0, movedBook);
    books.value = updatedBooks;

    await persist(
      {
        moved_book_id: movedBook.id,
        book_id_before: updatedBooks[to - 1]?.id ?? null,
        book_id_after: updatedBooks[to + 1]?.id ?? null,
      },
      previousBooks,
    );
  }

  /** Moves a book to the top or bottom of the shelf. */
  async function moveBookToEdge(bookId: number, edge: "top" | "bottom") {
    if (!canMoveToEdge.value) {
      return;
    }

    const previousBooks = [...books.value];
    const bookToMove = previousBooks.find((book) => book.id === bookId);

    if (!bookToMove) {
      return;
    }

    const updatedBooks = previousBooks.filter((book) => book.id !== bookId);

    // Moving a book to the bottom while more books are still to load only takes it out of the list: the shelf's last
    // books aren't loaded yet
    if (edge === "top") {
      updatedBooks.unshift(bookToMove);
    } else if (!hasMore.value) {
      updatedBooks.push(bookToMove);
    }
    books.value = updatedBooks;

    await persist({ moved_book_id: bookId, edge }, previousBooks);
  }

  return { books, isSaving, canReorder, canMoveToEdge, moveBook, moveBookToEdge };
}
