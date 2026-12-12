<script setup lang="ts">
import { computed, ref } from "vue";
import BookShelf from "../components/shelf/BookShelf/BookShelf.vue";
import BooksSearchHeader from "../components/shelf/BooksSearchHeader.vue";
import NavigationBar from "../components/navigation/NavigationBar.vue";
import GoToTopButton from "../components/ui/GoToTopButton.vue";
import { provideLibraryPage } from "../composables/useLibraryPage";
import { useShelves } from "../composables/useShelves";

const searchQuery = ref("");
const { allShelvesEmpty } = provideLibraryPage({ searchQuery });

const { data: shelves } = useShelves();
const title = computed(() => shelves.value?.find((s) => s.ref === "reading:finished")?.display_name ?? null);
</script>

<template>
  <div class="finished-page">
    <NavigationBar />

    <div class="container">
      <BooksSearchHeader v-model:search-query="searchQuery" />

      <div v-if="allShelvesEmpty" class="empty-state">
        <p v-if="searchQuery">No books match your search.</p>
        <p v-else>No finished books yet.</p>
      </div>

      <BookShelf class="finished-shelf" shelf="reading:finished" :title heading-type="page" paginated />
    </div>
    <GoToTopButton />
  </div>
</template>

<style scoped>
.finished-page {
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

.finished-shelf {
  margin-top: var(--spacing-lg);
}

/* Desktop: library navigation uses inline tabs, not a fixed bar: drop the reserved space. */
@media (min-width: 769px) {
  .finished-page {
    padding-bottom: var(--spacing-xl);
  }
}
</style>
