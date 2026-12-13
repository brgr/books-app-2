<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import SearchIcon from "../icons/SearchIcon.vue";
import { provideShelfSearch } from "../../composables/shelf/useShelfSearch";

defineSlots<{
  default(props: { searchQuery: string; allShelvesEmpty: boolean }): unknown;
}>();

/** What the search box holds right now. */
const typedText = ref("");
/** The text the shelves search for: `typedText` once typing pauses for 250 ms. Each change loads new results. */
const searchQuery = ref("");

let timer: ReturnType<typeof setTimeout> | undefined;
watch(typedText, (text) => {
  clearTimeout(timer);
  timer = setTimeout(() => (searchQuery.value = text), 250);
});
onBeforeUnmount(() => clearTimeout(timer));

const { allShelvesEmpty } = provideShelfSearch({ searchQuery });
</script>

<template>
  <div class="search-header">
    <div class="search-bar">
      <SearchIcon class="search-icon" width="18" height="18" />
      <input v-model="typedText" type="text" placeholder="Search by title or author" class="search-input" />
    </div>
  </div>
  <slot :search-query="searchQuery" :all-shelves-empty="allShelvesEmpty" />
</template>

<style scoped>
.search-header {
  display: flex;
  gap: var(--spacing-sm);
  margin-bottom: var(--spacing-lg);
  padding: var(--spacing-md);
  align-items: center;
  border-radius: var(--border-radius);
  max-width: 100%;
  overflow: visible;
}

.search-bar {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 500px;
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  padding: var(--spacing-sm) var(--spacing-lg);
  background-color: rgba(255, 255, 255, 0.04);
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius);
  transition:
    border-color 0.15s ease,
    box-shadow 0.15s ease;
}

.search-bar:hover {
  border-color: var(--color-text-secondary);
}

.search-bar:focus-within {
  border-color: var(--color-primary);
  box-shadow: 0 0 0 1px rgba(88, 86, 214, 0.35);
}

.search-icon {
  color: var(--color-text-secondary);
  flex-shrink: 0;
}

.search-input {
  flex: 1;
  border: none;
  background: transparent;
  padding: 0;
}

.search-input:focus {
  outline: none;
  border: none;
}

@media (max-width: 768px) {
  .search-bar {
    max-width: 100%;
  }
}
</style>
