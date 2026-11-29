<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import draggable from "vuedraggable";
import BookCard from "../BookCard/BookCard.vue";
import BookContextMenu from "./BookContextMenu.vue";
import BookCoverTile from "./BookCoverTile.vue";
import ShelfViewModeToggle from "./ShelfViewModeToggle.vue";
import ShelfCollapseToggle from "./ShelfCollapseToggle.vue";
import type { ShelfRef } from "../../../api/types";
import { useContextMenu } from "../../../composables/useContextMenu";
import { useInfiniteScroll } from "../../../composables/useInfiniteScroll";
import { useShelfBooks } from "../../../composables/shelf/useShelfBooks";
import { useShelfDrag } from "../../../composables/shelf/useShelfDrag";
import { useGridLayout } from "../../../composables/shelf/useGridLayout";
import { useShelfViewMode, type ViewMode } from "../../../composables/shelf/useShelfViewMode";
import { removeBookFromShelf } from "../../../api/books";
import { invalidateAfter } from "../../../query/invalidate";
import { useSeedBook } from "../../../composables/useBook";

const props = withDefaults(
  defineProps<{
    shelf: ShelfRef;
    /** Heading above the shelf. Omitted when the page shows a single, self-evident shelf. */
    title?: string | null;
    /** Start folded until the reader expands the shelf; remember their choice on this device. */
    collapsible?: boolean;
    showProgress?: boolean;
    /** Whether to page in more books as the shelf's end scrolls into view. */
    paginated?: boolean;
    /** Layout this shelf starts in, until the reader picks one; theirs is then remembered. */
    defaultViewMode?: ViewMode;
    /** Whether this shelf supports removing a book without removing it from the library. */
    canRemoveFromShelf?: boolean;
  }>(),
  { title: null, showProgress: false, paginated: false, defaultViewMode: "list" },
);

const router = useRouter();
const seedBook = useSeedBook();
const route = useRoute();

function detailRoute(bookId: number) {
  return { name: "book-detail", params: { id: bookId }, query: { from: route.fullPath } };
}

// Deliberately this shelf's own, not the page's: shelves on one page can be laid out differently.
const viewMode = useShelfViewMode(props.shelf, props.defaultViewMode);

const contentId = useId();
const collapseStorageKey = `shelfCollapsed:${props.shelf}`;
const isCollapsed = ref(readCollapsed());

function readCollapsed(): boolean {
  if (!props.collapsible) {
    return false;
  }
  try {
    return localStorage.getItem(collapseStorageKey) !== "false";
  } catch {
    return true;
  }
}

function toggleCollapsed() {
  isCollapsed.value = !isCollapsed.value;
  closeContextMenu();
  try {
    localStorage.setItem(collapseStorageKey, String(isCollapsed.value));
  } catch {
    // The toggle still works when browser storage is unavailable.
  }
}

const { books, error, hasMore, isLoadingMore, loadMore, isSaving, canReorder, saveBookAt, moveBookToEdge } =
  useShelfBooks(props);

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu();

const contextMenuBook = computed(() => books.value.find((book) => book.id === contextMenu.value.bookId) ?? null);

const { isDragging, dragOptions, handleChoose, handleDragStart, handleDragEnd } = useShelfDrag({
  books,
  canDrag: canReorder,
  onPickUp: (bookId, rect) => openContextMenu({ bookId, x: rect.left, y: rect.bottom, anchor: rect }),
  onDragStart: closeContextMenu,
  onDrop: (index) => void saveBookAt(index),
});

// vuedraggable renders the grid's element
const gridComponent = ref<{ $el: HTMLElement } | null>(null);
const { style: gridStyle } = useGridLayout(computed(() => gridComponent.value?.$el ?? null));

const showSentinel = computed(() => props.paginated && (hasMore.value || isLoadingMore.value));

const sentinelEl = ref<HTMLElement | null>(null);
const { reobserve } = useInfiniteScroll(
  sentinelEl,
  () => {
    if (!isCollapsed.value && !isDragging.value && !isSaving.value && !error.value) {
      loadMore();
    }
  },
  // Starts loading the next page about three screens before the end of the loaded books
  "300% 0px",
);
watch([isDragging, isSaving, isCollapsed], () => void nextTick(reobserve));

// The observer only fires when the sentinel enters or leaves the view, so we re-observe to check a sentinel that stayed in view:
// - after a new page renders, since the sentinel may still be in view
// - after any fetch ends, since loadMore skips while one runs, and a background refetch that changes nothing renders nothing
watch([books, isLoadingMore], () => void nextTick(reobserve));

function openBook(bookId: number) {
  const book = books.value.find((book) => book.id === bookId);
  if (book) {
    seedBook(book);
    void router.push(detailRoute(bookId));
  }
}

function handleContextView() {
  const bookId = closeContextMenu();
  if (bookId !== null) {
    openBook(bookId);
  }
}

function handleContextMove(edge: "top" | "bottom") {
  const bookId = closeContextMenu();
  if (bookId !== null) {
    void moveBookToEdge(bookId, edge);
  }
}

async function handleContextRemove() {
  const bookId = closeContextMenu();
  if (bookId === null || !props.canRemoveFromShelf) {
    return;
  }

  try {
    await removeBookFromShelf(props.shelf, bookId);
    invalidateAfter.shelfChanged(bookId);
  } catch (error) {
    console.error("Failed to remove book from shelf:", error);
    alert("Failed to remove book from this shelf.");
  }
}
</script>

<template>
  <!-- Nothing to show at all (an empty shelf, still loading) leaves no box behind, so the page's
       spacing between shelves never has to account for invisible ones. -->
  <section v-if="books.length || error || showSentinel" class="book-shelf">
    <div v-if="error" class="error">
      {{ error }}
    </div>

    <!-- Titleless shelves still get the shelf header row, so their toggle stays where a titled shelf's would be. -->
    <header v-if="books.length" class="book-shelf-header">
      <h2 v-if="title" class="book-shelf-title">
        <ShelfCollapseToggle
          v-if="collapsible"
          :collapsed="isCollapsed"
          :controls="contentId"
          @toggle="toggleCollapsed"
        >
          {{ title }}
        </ShelfCollapseToggle>
        <template v-else>{{ title }}</template>
      </h2>
      <ShelfViewModeToggle v-if="!isCollapsed" v-model="viewMode" class="shelf-view-toggle" />
    </header>

    <div v-show="!isCollapsed" :id="contentId">
      <draggable
        v-if="books.length && viewMode === 'grid'"
        ref="gridComponent"
        class="books-container books-grid"
        :style="gridStyle"
        :list="books"
        item-key="id"
        v-bind="dragOptions"
        @choose="handleChoose"
        @start="handleDragStart"
        @end="handleDragEnd"
      >
        <template #item="{ element: book }">
          <BookCoverTile
            :book="book"
            :href="router.resolve(detailRoute(book.id)).href"
            :show-progress="showProgress"
            @click="openBook"
            @menu="openContextMenu"
          />
        </template>
      </draggable>

      <div v-else-if="books.length" class="books-container books-list">
        <div v-for="book in books" :key="book.id">
          <BookCard :book="book" @menu="openContextMenu" />
        </div>
      </div>

      <div v-if="showSentinel" ref="sentinelEl" class="infinite-sentinel">
        <span v-if="isLoadingMore" class="infinite-loading">Loading more…</span>
      </div>
    </div>

    <BookContextMenu
      v-if="contextMenu.bookId !== null"
      :x="contextMenu.x"
      :y="contextMenu.y"
      :anchor="contextMenu.anchor"
      :can-remove-from-shelf="canRemoveFromShelf"
      :can-reorder="canReorder"
      @view="handleContextView"
      @move="handleContextMove"
      @remove-from-shelf="handleContextRemove"
      @close="closeContextMenu"
    >
      <template v-if="contextMenuBook" #preview>
        <BookCoverTile
          :book="contextMenuBook"
          :href="router.resolve(detailRoute(contextMenuBook.id)).href"
          :show-progress="showProgress"
        />
      </template>
    </BookContextMenu>
  </section>
</template>

<style scoped>
.book-shelf-header {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  min-height: 30px;
  margin-bottom: var(--spacing-sm);
}

.shelf-view-toggle {
  margin-left: auto;
}

.book-shelf-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--color-text);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.books-container {
  overflow-x: clip;
  overflow-y: visible;
}

.books-list {
  display: flex;
  flex-direction: column;
}

/* Its columns and gaps come from the grid's layout */
.books-grid {
  display: grid;
  align-items: center;
  width: 100%;
  max-width: 100%;
  padding-top: 6px;
  padding-bottom: var(--spacing-sm);
  /* Make sure that covers on the left and right edge, when hovered, have their shadows visible */
  overflow: visible;
}

/* The book's place in the grid while it is dragged: where it will drop */
/* vuedraggable applies these classes at runtime to slot content during drag. */
/*noinspection CssUnusedSymbol*/
.grid-ghost {
  opacity: 0.2;
}

/* The copy following the finger or pointer (SortableJS makes it translucent inline) */
/*noinspection CssUnusedSymbol*/
.grid-drag {
  opacity: 1 !important;
}

/*noinspection CssUnusedSymbol*/
.books-grid :deep(.grid-drag .grid-cover-link) {
  transform: scale(1.06);
}

/*noinspection CssUnusedSymbol*/
.books-grid :deep(.grid-drag .grid-cover),
.books-grid :deep(.grid-drag .grid-cover-placeholder) {
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
}

.infinite-sentinel {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: var(--spacing-lg) 0;
  min-height: 48px;
}

.infinite-loading {
  color: var(--color-text-secondary);
  font-size: 14px;
}
</style>
