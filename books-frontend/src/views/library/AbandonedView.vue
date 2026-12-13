<script setup lang="ts">
import { computed } from "vue";
import BookShelf from "../../components/shelf/BookShelf/BookShelf.vue";
import ShelfSearch from "../../components/shelf/ShelfSearch.vue";
import GoToTopButton from "../../components/ui/GoToTopButton.vue";
import { useShelves } from "../../composables/useShelves";

const { data: shelves } = useShelves();
const title = computed(() => shelves.value?.find((s) => s.ref === "reading:abandoned")?.display_name ?? null);
</script>

<template>
  <div class="abandoned-page">
    <div class="container">
      <ShelfSearch v-slot="{ searchQuery, allShelvesEmpty }">
        <div v-if="allShelvesEmpty" class="empty-state">
          <p v-if="searchQuery">No books match your search.</p>
          <p v-else>No abandoned books yet.</p>
        </div>

        <BookShelf class="abandoned-shelf" shelf="reading:abandoned" :title heading-type="page" paginated />
      </ShelfSearch>
    </div>
    <GoToTopButton />
  </div>
</template>

<style scoped>
.abandoned-page {
  padding-bottom: var(--spacing-xl);
}

.empty-state {
  text-align: center;
  padding: var(--spacing-xl);
  color: var(--color-text-secondary);
}

.abandoned-shelf {
  margin-top: var(--spacing-lg);
}
</style>
