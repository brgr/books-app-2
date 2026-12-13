<script setup lang="ts">
import type { ShelfRef } from "../../api/types";
import BookShelf from "../../components/shelf/BookShelf/BookShelf.vue";
import ShelfSearch from "../../components/shelf/ShelfSearch.vue";
import GoToTopButton from "../../components/ui/GoToTopButton.vue";
import { useShelves } from "../../composables/useShelves";

const { data: shelves } = useShelves();
const shelfName = (shelf: ShelfRef) => shelves.value?.find((s) => s.ref === shelf)?.display_name ?? null;
</script>

<template>
  <div class="to-read-page">
    <div class="container">
      <ShelfSearch v-slot="{ searchQuery, allShelvesEmpty }">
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
      </ShelfSearch>
    </div>
    <GoToTopButton />
  </div>
</template>

<style scoped>
.to-read-page {
  padding-bottom: var(--spacing-xl);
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
</style>
