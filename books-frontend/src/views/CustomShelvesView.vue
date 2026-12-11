<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";
import { computed, nextTick, ref } from "vue";
import { useRouter } from "vue-router";
import { createShelf } from "../api/books";
import type { Shelf } from "../api/types";
import PencilIcon from "../components/icons/PencilIcon.vue";
import NavigationBar from "../components/navigation/NavigationBar.vue";
import CustomShelfEditModal from "../components/shelf/CustomShelfEditModal.vue";
import { useShelves } from "../composables/useShelves";
import { queryKeys } from "../query/keys";

const router = useRouter();
const queryClient = useQueryClient();
const { data: shelves, error } = useShelves();
const customShelves = computed(() => (shelves.value ?? []).filter((shelf) => shelf.ref.startsWith("custom:")));
const abandonedShelf = computed(() => (shelves.value ?? []).find((shelf) => shelf.ref === "reading:abandoned"));
// The abandoned shelf is built in and can't be edited: it gets a box of its own above the reader's shelves
const shelfGroups = computed(() =>
  [
    abandonedShelf.value && abandonedShelf.value.book_count > 0 ? [abandonedShelf.value] : [],
    customShelves.value,
  ].filter((group) => group.length),
);
const showCreateShelf = ref(false);
const newShelfName = ref("");
const creating = ref(false);
const createError = ref("");
const newShelfNameInput = ref<HTMLInputElement | null>(null);

const editedShelf = ref<Shelf | null>(null);

function removeDeletedShelf() {
  const deleted = editedShelf.value?.ref;
  editedShelf.value = null;

  queryClient.setQueryData<Shelf[]>(queryKeys.shelves.list(), (list) => list?.filter((item) => item.ref !== deleted));
  void queryClient.invalidateQueries({ queryKey: queryKeys.shelves.list() });
}

async function openCreateShelf() {
  showCreateShelf.value = true;
  await nextTick();
  newShelfNameInput.value?.focus();
}

function closeCreateShelf() {
  if (creating.value) {
    return;
  }

  showCreateShelf.value = false;
  newShelfName.value = "";
  createError.value = "";
}

async function createNewShelf() {
  const name = newShelfName.value.trim();

  if (!name || creating.value) {
    return;
  }

  creating.value = true;
  createError.value = "";

  try {
    const shelf = await createShelf(name);
    newShelfName.value = "";
    showCreateShelf.value = false;

    await queryClient.invalidateQueries({ queryKey: queryKeys.shelves.list() });
    await router.push({ name: "custom-shelf", params: { id: shelf.ref.slice("custom:".length) } });
  } catch (error) {
    console.error("Failed to create shelf:", error);
    createError.value = error instanceof Error ? error.message : "Failed to create shelf.";
  } finally {
    creating.value = false;
  }
}
</script>

<template>
  <div class="shelves-page">
    <NavigationBar />

    <main class="container">
      <div v-if="error" class="error">Failed to load shelves. Please try again.</div>
      <div v-else-if="!shelves" class="loading">Loading shelves...</div>
      <template v-else>
        <header class="shelves-header">
          <h1>My shelves</h1>
          <button
            type="button"
            class="add-shelf-button"
            aria-label="Create a new shelf"
            title="Create a new shelf"
            @click="openCreateShelf"
          >
            <span aria-hidden="true">+</span>
            New shelf
          </button>
        </header>

        <div v-for="(group, index) in shelfGroups" :key="index" class="shelf-list">
          <div v-for="shelf in group" :key="shelf.ref" class="shelf-row">
            <RouterLink
              class="shelf-link"
              :to="
                shelf.ref === 'reading:abandoned'
                  ? { name: 'shelf', params: { shelf: 'abandoned' } }
                  : { name: 'custom-shelf', params: { id: shelf.ref.slice('custom:'.length) } }
              "
            >
              <span class="shelf-name">{{ shelf.display_name }}</span>
              <span class="shelf-count">{{ shelf.book_count }} {{ shelf.book_count === 1 ? "book" : "books" }}</span>
            </RouterLink>
            <button
              v-if="shelf.ref.startsWith('custom:')"
              type="button"
              class="shelf-edit"
              :aria-label="`Edit shelf ${shelf.display_name}`"
              title="Edit shelf"
              @click="editedShelf = shelf"
            >
              <PencilIcon width="16" height="16" aria-hidden="true" />
            </button>
            <span class="shelf-chevron" aria-hidden="true">›</span>
          </div>
        </div>
        <div v-if="!customShelves.length" class="empty-state">No custom shelves yet. Create one to get started.</div>
      </template>
    </main>

    <CustomShelfEditModal
      v-if="editedShelf"
      :shelf="editedShelf"
      @close="editedShelf = null"
      @deleted="removeDeletedShelf"
    />

    <Teleport to="body">
      <div v-if="showCreateShelf" class="modal-overlay" @click.self="closeCreateShelf">
        <div
          class="modal"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-shelf-title"
          @keydown.esc="closeCreateShelf"
        >
          <div class="modal-header">
            <h3 id="new-shelf-title">New shelf</h3>
            <button type="button" class="btn-small" :disabled="creating" @click="closeCreateShelf">Close</button>
          </div>
          <form class="create-shelf" @submit.prevent="createNewShelf">
            <div class="modal-body">
              <label for="new-shelf-name">Shelf name</label>
              <input
                id="new-shelf-name"
                ref="newShelfNameInput"
                v-model="newShelfName"
                maxlength="100"
                placeholder="e.g. Favourite sci-fi"
                :disabled="creating"
              />
              <p v-if="createError" class="create-error">{{ createError }}</p>
            </div>
            <div class="modal-footer">
              <button type="button" :disabled="creating" @click="closeCreateShelf">Cancel</button>
              <button type="submit" class="btn-primary" :disabled="!newShelfName.trim() || creating">
                {{ creating ? "Creating…" : "Create shelf" }}
              </button>
            </div>
          </form>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<style scoped>
.shelves-page {
  min-height: 100svh;
  padding-bottom: 112px;
  background: var(--color-bg);
}
.shelves-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--spacing-md);
  margin: var(--spacing-sm) 0 var(--spacing-lg);
}
.shelves-header h1 {
  margin: 0;
  font-size: 1.5rem;
}
.add-shelf-button {
  display: inline-flex;
  align-items: center;
  gap: var(--spacing-sm);
  white-space: nowrap;
}
.add-shelf-button span {
  font-size: 1.125rem;
  line-height: 1;
}
.add-shelf-button:focus-visible,
.shelf-link:focus-visible::after {
  outline: 2px solid var(--color-primary);
  outline-offset: 3px;
}
.create-shelf label {
  display: block;
  margin-bottom: var(--spacing-sm);
  font-weight: 600;
}
.create-shelf input {
  box-sizing: border-box;
  width: 100%;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius);
  background: var(--color-bg-card);
  color: var(--color-text);
}
.create-error {
  margin: var(--spacing-sm) 0 0;
  color: var(--color-danger, #c0392b);
}
.shelf-list {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: 6px;
}
.shelf-list + .shelf-list {
  margin-top: var(--spacing-md);
}
.shelf-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--spacing-md);
  min-width: 0;
  width: 100%;
  min-height: 56px;
  padding: var(--spacing-md);
  transition: background-color 0.15s ease;
}
.shelf-row:hover {
  background: color-mix(in srgb, var(--color-primary) 6%, var(--color-bg-card));
}
.shelf-link {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: var(--spacing-md);
  color: var(--color-text);
  text-decoration: none;
}
.shelf-link:focus-visible {
  outline: none;
}
/* Stretches the link over the whole row, so the row opens the shelf everywhere except on its edit button */
.shelf-link::after {
  content: "";
  position: absolute;
  inset: 0;
}
.shelf-edit {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: transparent;
  border: none;
  color: var(--color-text-secondary);
}
.shelf-edit:hover,
.shelf-edit:focus-visible {
  background: var(--color-bg);
  color: var(--color-text);
}
.shelf-name {
  flex: 1;
  min-width: 0;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.shelf-count {
  flex: none;
  font-size: 0.8125rem;
  white-space: nowrap;
}
.shelf-count,
.shelf-chevron,
.empty-state {
  color: var(--color-text-secondary);
}
.shelf-chevron {
  flex: none;
  font-size: 1.25rem;
  line-height: 1;
}
.shelf-row + .shelf-row {
  border-top: 1px solid var(--color-border);
}
.shelf-row:first-child {
  border-top-left-radius: 5px;
  border-top-right-radius: 5px;
}
.shelf-row:last-child {
  border-bottom-left-radius: 5px;
  border-bottom-right-radius: 5px;
}
.empty-state,
.loading,
.error {
  padding: var(--spacing-xl);
  text-align: center;
}
@media (min-width: 769px) {
  .shelves-page {
    padding-bottom: var(--spacing-xl);
  }
}
</style>
