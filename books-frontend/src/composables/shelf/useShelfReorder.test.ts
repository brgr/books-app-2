import { describe, expect, it, vi } from "vitest";
import { nextTick, ref } from "vue";
import { reorderShelfItem } from "../../api/books";
import { makeBook } from "../../test/factories";
import { useShelfReorder } from "./useShelfReorder";

vi.mock("../../api/books", () => ({ reorderShelfItem: vi.fn() }));

describe("useShelfReorder", () => {
  it("keeps showing a moved book in its new place when more books load while the move is saved", async () => {
    const [a, b, c] = [makeBook({ id: 1 }), makeBook({ id: 2 }), makeBook({ id: 3 })];
    const loadedBooks = ref([a, b]);
    let finishSaving!: () => void;
    vi.mocked(reorderShelfItem).mockReturnValue(new Promise((resolve) => (finishSaving = () => resolve())));
    // The server's order once the move is saved
    const refresh = vi.fn(async () => {
      loadedBooks.value = [b, a, c];
    });
    const { books, moveBook } = useShelfReorder({
      loadedBooks,
      hasMore: ref(true),
      shelf: "reading:started",
      isReorderBlocked: ref(false),
      isFiltered: ref(false),
      refresh,
    });

    const moving = moveBook(0, 1);
    // The next page arrives, in the order from before the move
    loadedBooks.value = [a, b, c];
    await nextTick();

    expect(books.value.map((book) => book.id)).toEqual([2, 1]);

    finishSaving();
    await moving;

    expect(books.value.map((book) => book.id)).toEqual([2, 1, 3]);
  });
});
