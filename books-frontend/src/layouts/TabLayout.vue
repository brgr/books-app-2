<template>
  <div class="tab-layout">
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
