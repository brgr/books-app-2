<script setup lang="ts">
import { ref } from "vue";
import type { ShelfRef } from "../api/types";
import BookShelf from "../components/shelf/BookShelf/BookShelf.vue";
import BooksSearchHeader from "../components/shelf/BooksSearchHeader.vue";
import NavigationBar from "../components/navigation/NavigationBar.vue";
import GoToTopButton from "../components/ui/GoToTopButton.vue";
import { provideLibraryPage } from "../composables/useLibraryPage";
import { useShelves } from "../composables/useShelves";

const searchQuery = ref("");

const { allShelvesEmpty } = provideLibraryPage({ searchQuery });

const { data: shelves } = useShelves();
const shelfName = (shelf: ShelfRef) => shelves.value?.find((s) => s.ref === shelf)?.display_name ?? null;
</script>

<template>
  <div class="to-read-page">
    <NavigationBar />

    <div class="container">
      <BooksSearchHeader v-model:search-query="searchQuery" />

      <div v-if="allShelvesEmpty" class="empty-state">
        <p v-if="searchQuery">No books match your search.</p>
        <p v-else>No books yet. Add your first book to get started!</p>
      </div>

      <div class="shelves">
        <!-- Books in progress load as a single page of up to 100: more than a user realistically
             reads at once. Worth revisiting if that ever stops holding. -->
        <BookShelf shelf="reading:started" :title="shelfName('reading:started')" show-progress />
        <BookShelf shelf="reading:paused" :title="shelfName('reading:paused')" collapsible />
        <BookShelf shelf="reading:want_to_read" :title="shelfName('reading:want_to_read')" paginated />
      </div>
    </div>
    <GoToTopButton />
  </div>
</template>

<style scoped>
.to-read-page {
  min-height: 100svh;
  padding-bottom: 112px;
  box-sizing: border-box;
  background-color: var(--color-bg);
}

.empty-state {
  text-align: center;
  padding: var(--spacing-xl);
  color: var(--color-text-secondary);
}

.shelves {
  margin-top: var(--spacing-lg);
}

.shelves > * + * {
  margin-top: var(--spacing-lg);
}

/* Desktop: library navigation uses inline tabs, not a fixed bar: drop the reserved space. */
@media (min-width: 769px) {
  .to-read-page {
    padding-bottom: var(--spacing-xl);
  }
}
</style>
