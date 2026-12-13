<script setup lang="ts">
import { ref } from "vue";
import BooksSearchHeader from "./BooksSearchHeader.vue";
import { provideLibraryPage } from "../../composables/useLibraryPage";

defineSlots<{
  default(props: { searchQuery: string; allShelvesEmpty: boolean }): unknown;
}>();

const searchQuery = ref("");
const { allShelvesEmpty } = provideLibraryPage({ searchQuery });
</script>

<template>
  <BooksSearchHeader v-model:search-query="searchQuery" />
  <slot :search-query="searchQuery" :all-shelves-empty="allShelvesEmpty" />
</template>
