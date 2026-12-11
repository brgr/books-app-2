<script setup lang="ts">
import ShelfCollapseToggle from "./ShelfCollapseToggle.vue";

defineProps<{
  title: string;
  /** "page" when the shelf is the page's main content, "section" when it is one of several shelves on a page. */
  headingType: "page" | "section";
  /** Whether the title folds the shelf. Only a section folds: a page's shelf is the whole page. */
  collapsible?: boolean;
  /** Id of the shelf's content, which the fold shows and hides. */
  controls: string;
}>();
const collapsed = defineModel<boolean>("collapsed", { required: true });
</script>

<template>
  <h1 v-if="headingType === 'page'" class="shelf-page-title">{{ title }}</h1>
  <h2 v-else class="shelf-section-title">
    <ShelfCollapseToggle v-if="collapsible" :collapsed :controls @toggle="collapsed = !collapsed">
      {{ title }}
    </ShelfCollapseToggle>
    <template v-else>{{ title }}</template>
  </h2>
</template>

<style scoped>
.shelf-page-title {
  margin: 0;
  font-size: 1.5rem;
}

.shelf-section-title {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--color-text);
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
</style>
