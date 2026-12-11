<script setup lang="ts">
import { computed, nextTick, ref, useId, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import BookCard from "../BookCard/BookCard.vue";
import BookContextMenu from "./BookContextMenu.vue";
import BookCoverTile from "./BookCoverTile.vue";
import ShelfSettingsMenu from "./ShelfSettingsMenu.vue";
import ShelfCollapseToggle from "./ShelfCollapseToggle.vue";
import type { ShelfRef } from "../../../api/types";
import { useContextMenu } from "../../../composables/useContextMenu";
import { useInfiniteScroll } from "../../../composables/useInfiniteScroll";
import { useShelfBooks } from "../../../composables/shelf/useShelfBooks";
import { useShelfGrid } from "../../../composables/shelf/useShelfGrid";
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
    /** Whether the shelf's menu offers to rename or delete the shelf. The menu then stays even when the shelf is empty. */
    canEdit?: boolean;
  }>(),
  { title: null, showProgress: false, paginated: false, defaultViewMode: "list" },
);

const emit = defineEmits<{ edit: [] }>();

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

const { books, error, hasMore, isLoadingMore, loadMore, isSaving, canReorder, moveBook, moveBookToEdge } =
  useShelfBooks(props);

const { contextMenu, openContextMenu, closeContextMenu } = useContextMenu();

const contextMenuBook = computed(() => books.value.find((book) => book.id === contextMenu.value.bookId) ?? null);

const gridEl = ref<HTMLElement | null>(null);
const {
  style: gridStyle,
  tiles,
  heldBook,
  copyOfBookTileBeingDragged,
  onTouchStart,
  onPointerDown,
} = useShelfGrid(
  gridEl,
  books,
  canReorder,
  (bookId, rect) => openContextMenu({ bookId, x: rect.left, y: rect.bottom, anchor: rect }),
  closeContextMenu,
  moveBook,
);

const showSentinel = computed(() => props.paginated && (hasMore.value || isLoadingMore.value));

const sentinelEl = ref<HTMLElement | null>(null);
const { reobserve } = useInfiniteScroll(
  sentinelEl,
  () => {
    if (!isCollapsed.value && !isSaving.value && !error.value) {
      loadMore();
    }
  },
  // Starts loading the next page about three screens before the end of the loaded books
  "300% 0px",
);
watch([isSaving, isCollapsed], () => void nextTick(reobserve));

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
  <!-- If a shelf has no books, this v-if leaves the shelf out of the page. The library page always puts
       a gap above each shelf. If an empty shelf was kept, we would have two gaps. Therefore it's
       important to not display it at all. -->
  <section v-if="books.length || error || showSentinel || canEdit" class="book-shelf">
    <div v-if="error" class="error">
      {{ error }}
    </div>

    <!-- Titleless shelves still get the shelf header row, so their menu stays where a titled shelf's would be. -->
    <header v-if="books.length || canEdit" class="book-shelf-header">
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
      <ShelfSettingsMenu v-if="!isCollapsed" v-model="viewMode" :can-edit="canEdit" @edit="emit('edit')" />
    </header>

    <div v-show="!isCollapsed" :id="contentId">
      <div
        v-if="books.length && viewMode === 'grid'"
        ref="gridEl"
        class="books-container books-grid"
        :style="gridStyle"
        @touchstart.passive="onTouchStart"
        @pointerdown="onPointerDown"
      >
        <!-- While a book is dragged, the books it passes slide aside instead of jumping -->
        <TransitionGroup name="grid-tile">
          <BookCoverTile
            v-for="{ book, index, row } in tiles"
            :key="book.id"
            :data-index="index"
            :style="{ gridRowStart: row }"
            :book="book"
            :href="router.resolve(detailRoute(book.id)).href"
            :show-progress="showProgress"
            :class="{ 'grid-tile-dragged': book.id === copyOfBookTileBeingDragged?.book.id }"
            :held="book.id === heldBook?.id && book.id !== copyOfBookTileBeingDragged?.book.id"
            @click="openBook"
            @menu="openContextMenu"
          />
        </TransitionGroup>
      </div>

      <div v-else-if="books.length" class="books-container books-list">
        <div v-for="book in books" :key="book.id">
          <BookCard :book="book" @menu="openContextMenu" />
        </div>
      </div>

      <div v-if="showSentinel" ref="sentinelEl" class="infinite-sentinel">
        <span v-if="isLoadingMore" class="infinite-loading">Loading more…</span>
      </div>
    </div>

    <Teleport to="body">
      <Transition name="ctx">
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
      </Transition>
    </Teleport>

    <!-- The book being dragged, shown under the finger or mouse while its cell in the grid stays empty -->
    <Teleport to="body">
      <div
        v-if="copyOfBookTileBeingDragged"
        ref="copyOfBookTileBeingDraggedEl"
        class="copy-of-book-tile-being-dragged"
        :style="{
          left: `${copyOfBookTileBeingDragged.rect.left}px`,
          top: `${copyOfBookTileBeingDragged.rect.top}px`,
          width: `${copyOfBookTileBeingDragged.rect.width}px`,
          height: `${copyOfBookTileBeingDragged.rect.height}px`,
        }"
      >
        <BookCoverTile
          :book="copyOfBookTileBeingDragged.book"
          :href="router.resolve(detailRoute(copyOfBookTileBeingDragged.book.id)).href"
          :show-progress="showProgress"
          held
        />
      </div>
    </Teleport>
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
  /* rowAt and indexAt (gridLayout.ts) work out where each row is by counting from the grid's top edge, so the first
     row has to start right there. That's why the space above and below the grid is margin: padding would push the
     rows down */
  margin-top: 6px;
  margin-bottom: var(--spacing-sm);
  /* Make sure that covers on the left and right edge, when hovered, have their shadows visible */
  overflow: visible;
}

.grid-tile-move {
  transition: transform 230ms ease-out;
}

/* The cell of the book being dragged, where it will drop, stays empty: the book is shown under the finger or mouse */
.grid-tile-dragged {
  visibility: hidden;
}

.copy-of-book-tile-being-dragged {
  position: fixed;
  z-index: 1000;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .grid-tile-move {
    transition: none;
  }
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
