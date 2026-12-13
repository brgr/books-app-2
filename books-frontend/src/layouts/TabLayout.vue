<script setup lang="ts">
import NavigationBar from "../components/navigation/NavigationBar.vue";
</script>

<template>
  <div class="tab-layout">
    <NavigationBar mobile-tab-bar />
    <RouterView />
  </div>
</template>

<style scoped>
/* Phones: room at the bottom for the tab bar that floats over the page */
@media (max-width: 768px) {
  .tab-layout {
    padding-bottom: 80px;
  }
}
</style>
