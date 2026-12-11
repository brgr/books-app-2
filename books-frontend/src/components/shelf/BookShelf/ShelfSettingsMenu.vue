<script setup lang="ts">
import { ref } from "vue";
import type { ViewMode } from "../../../composables/shelf/useShelfViewMode";
import PencilIcon from "../../icons/PencilIcon.vue";

defineProps<{
  /** Whether the menu offers to rename or delete the shelf. */
  canEdit?: boolean;
}>();

const emit = defineEmits<{ edit: [] }>();

const viewMode = defineModel<ViewMode>({ required: true });
const isOpen = ref(false);

function selectViewMode(mode: ViewMode) {
  viewMode.value = mode;
  isOpen.value = false;
}

function editShelf() {
  isOpen.value = false;
  emit("edit");
}
</script>

<template>
  <div class="shelf-settings" @keydown.escape="isOpen = false">
    <button
      type="button"
      class="shelf-settings-trigger"
      aria-label="Shelf settings"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      @click="isOpen = !isOpen"
    >
      <span class="shelf-settings-pill">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="5" cy="12" r="1.8" />
          <circle cx="12" cy="12" r="1.8" />
          <circle cx="19" cy="12" r="1.8" />
        </svg>
      </span>
    </button>

    <div v-if="isOpen" class="shelf-settings-backdrop" @click="isOpen = false"></div>
    <div v-if="isOpen" class="shelf-settings-panel" role="menu">
      <button
        type="button"
        class="shelf-settings-item"
        role="menuitemradio"
        :aria-checked="viewMode === 'list'"
        @click="selectViewMode('list')"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <line x1="8" y1="6" x2="21" y2="6"></line>
          <line x1="8" y1="12" x2="21" y2="12"></line>
          <line x1="8" y1="18" x2="21" y2="18"></line>
          <line x1="3" y1="6" x2="3.01" y2="6"></line>
          <line x1="3" y1="12" x2="3.01" y2="12"></line>
          <line x1="3" y1="18" x2="3.01" y2="18"></line>
        </svg>
        List view
      </button>
      <button
        type="button"
        class="shelf-settings-item"
        role="menuitemradio"
        :aria-checked="viewMode === 'grid'"
        @click="selectViewMode('grid')"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <rect x="3" y="3" width="7" height="7"></rect>
          <rect x="14" y="3" width="7" height="7"></rect>
          <rect x="14" y="14" width="7" height="7"></rect>
          <rect x="3" y="14" width="7" height="7"></rect>
        </svg>
        Grid view
      </button>
      <template v-if="canEdit">
        <hr class="shelf-settings-separator" />
        <button type="button" class="shelf-settings-item" role="menuitem" @click="editShelf">
          <PencilIcon width="18" height="18" aria-hidden="true" />
          Edit shelf
        </button>
      </template>
    </div>
  </div>
</template>

<style scoped>
.shelf-settings {
  position: relative;
  /* Takes back the button's padding left of the pill, which would otherwise widen the gap to the title */
  margin-left: -6px;
}

.shelf-settings-trigger {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 32px;
  padding: 0 6px;
  background: transparent;
  border: none;
  border-radius: var(--border-radius);
  color: var(--color-text-secondary);
  /* Quieter than the title until the button is hovered or its menu is open */
  opacity: 0.8;
  cursor: pointer;
  transition:
    color 0.15s ease,
    opacity 0.15s ease;
}

.shelf-settings-trigger:hover,
.shelf-settings-trigger[aria-expanded="true"] {
  color: var(--color-text);
  opacity: 1;
}

.shelf-settings-trigger:focus-visible {
  outline: 2px solid var(--color-primary);
  outline-offset: 2px;
}

.shelf-settings-pill {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 29px;
  height: 16px;
  border: 1.5px solid var(--color-border);
  border-radius: 999px;
  transition: background 0.15s ease;
}

.shelf-settings-trigger:hover .shelf-settings-pill,
.shelf-settings-trigger[aria-expanded="true"] .shelf-settings-pill {
  background: var(--color-bg-card);
}

.shelf-settings-pill svg {
  flex: none;
  fill: currentColor;
}

.shelf-settings-backdrop {
  position: fixed;
  inset: 0;
  z-index: 10;
}

.shelf-settings-panel {
  position: absolute;
  /* The button is taller than its pill: this puts the caret's tip just below it */
  top: 100%;
  left: 0;
  z-index: 11;
  min-width: 160px;
  padding: var(--spacing-xs);
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius);
  box-shadow: 0 12px 30px rgba(0, 0, 0, 0.2);
}

/* A caret on the panel's top edge, pointing up at the button */
.shelf-settings-panel::before {
  content: "";
  position: absolute;
  top: -7px;
  /* Centres the caret under the pill */
  left: 13.5px;
  width: 12px;
  height: 12px;
  background: var(--color-bg-card);
  border-top: 1px solid var(--color-border);
  border-left: 1px solid var(--color-border);
  /* Keeps only the half above the panel's top edge, plus 1px to cover that edge's border. The lower half would
     otherwise be drawn over the first item */
  clip-path: polygon(0 0, 100% 0, 100% 1.5px, 1.5px 100%, 0 100%);
  transform: rotate(45deg);
}

.shelf-settings-item {
  display: flex;
  align-items: center;
  gap: var(--spacing-sm);
  width: 100%;
  padding: var(--spacing-sm) var(--spacing-md);
  background: none;
  border: none;
  border-radius: var(--border-radius);
  color: var(--color-text);
  font-size: 14px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.15s ease;
}

.shelf-settings-item:hover,
.shelf-settings-item:focus-visible {
  background: var(--color-bg);
  outline: none;
}

.shelf-settings-item[aria-checked="true"] {
  color: var(--color-primary);
}

.shelf-settings-separator {
  margin: var(--spacing-xs) 0;
  border: 0;
  border-top: 1px solid var(--color-border);
}
</style>
