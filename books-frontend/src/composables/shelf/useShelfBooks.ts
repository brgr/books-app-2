import { keepPreviousData, useInfiniteQuery } from "@tanstack/vue-query";
import { computed } from "vue";
import { getShelfBooks } from "../../api/books";
import type { Book, ShelfRef } from "../../api/types";
import { queryKeys } from "../../query/keys";
import { useShelfSearch } from "./useShelfSearch";
import { useShelfReorder } from "./useShelfReorder";

const PAGE_SIZE = 100;

export interface ShelfBooksOptions {
  shelf: ShelfRef;
}

export function useShelfBooks(options: ShelfBooksOptions) {
  const { searchQuery, registerShelf } = useShelfSearch();

  const search = computed(() => searchQuery.value.trim());

  const {
    data,
    error: loadError,
    hasNextPage: hasMore,
    isFetching,
    isPending,
    isPlaceholderData,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: computed(() => queryKeys.shelves.books(options.shelf, search.value)),
    queryFn: ({ pageParam }) => getShelfBooks(options.shelf, pageParam, PAGE_SIZE, search.value),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
    // While a search loads, the shelf keeps showing the previous results instead of going empty
    placeholderData: keepPreviousData,
  });

  /** True once the first page has resolved at least once. */
  const loaded = computed(() => data.value !== undefined);

  /** True while a further page loads or the loaded pages refresh, but not during the very first load. */
  const isLoadingMore = computed(() => isFetching.value && !isPending.value);

  const items = computed(() => {
    // A book that moved between two pages while they were fetched shows once
    const unique = new Map<number, Book>();
    for (const page of data.value?.pages ?? []) {
      for (const book of page.items) {
        if (!unique.has(book.id)) {
          unique.set(book.id, book);
        }
      }
    }

    return [...unique.values()];
  });

  function loadMore() {
    if (!isFetching.value && hasMore.value) {
      void fetchNextPage();
    }
  }

  /** Refetches every loaded page, keeping the books visible meanwhile. Rejects when that fails. */
  async function refresh() {
    await refetch({ throwOnError: true });
  }

  const error = computed(() => {
    const e = loadError.value;

    if (!e) {
      return "";
    }

    if (e instanceof Error) {
      return e.message;
    }

    return "Failed to load books. Please try again.";
  });

  /**
   * Whether moving books is blocked right now, while:
   * - the shelf still shows an earlier search's results while the current one loads, or
   * - the shelf shows an error.
   */
  const isReorderBlocked = computed(() => isPlaceholderData.value || loadError.value !== null);

  const { books, isSaving, canReorder, canMoveToEdge, moveBook, moveBookToEdge } = useShelfReorder({
    loadedBooks: items,
    hasMore,
    shelf: options.shelf,
    isReorderBlocked,
    isFiltered: computed(() => search.value !== ""),
    refresh,
  });

  registerShelf(computed(() => ({ loaded: loaded.value, count: items.value.length })));

  return {
    books,
    error,
    hasMore,
    isLoadingMore,
    loadMore,
    isSaving,
    canReorder,
    canMoveToEdge,
    moveBook,
    moveBookToEdge,
  };
}
