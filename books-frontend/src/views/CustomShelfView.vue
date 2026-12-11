<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import { deleteShelf, renameShelf } from "../api/books";
import { parseShelfRef, type Shelf, type ShelfRef } from "../api/types";
import BookShelf from "../components/shelf/BookShelf/BookShelf.vue";
import CustomShelfEditModal from "../components/shelf/CustomShelfEditModal.vue";
import BooksSearchHeader from "../components/shelf/BooksSearchHeader.vue";
import NavigationBar from "../components/navigation/NavigationBar.vue";
import GoToTopButton from "../components/ui/GoToTopButton.vue";
import { provideLibraryPage } from "../composables/useLibraryPage";
import { useShelves } from "../composables/useShelves";
import { queryKeys } from "../query/keys";

const props = defineProps<{ id: string }>();
const router = useRouter();
const searchQuery = ref("");
const shelfRef = computed<ShelfRef>(() => {
  const id = props.id;
  if (typeof id !== "string") {
    throw new Error("Invalid custom shelf route");
  }

  return parseShelfRef(`custom:${id}`);
});

const queryClient = useQueryClient();
const { data: shelves, error: shelvesError, refetch } = useShelves();
const shelf = computed(() => (shelves.value ?? []).find((item) => item.ref === shelfRef.value));
const { allShelvesEmpty } = provideLibraryPage({ searchQuery });
const showEditShelf = ref(false);
const saving = ref(false);
const actionError = ref("");

function openEditShelf() {
  actionError.value = "";
  showEditShelf.value = true;
}

function closeEditShelf() {
  showEditShelf.value = false;
  actionError.value = "";
}

function clearActionError() {
  actionError.value = "";
}

async function saveRename(name: string) {
  if (saving.value) {
    return;
  }

  saving.value = true;
  actionError.value = "";
  try {
    await renameShelf(shelfRef.value, name);
    await queryClient.invalidateQueries({ queryKey: queryKeys.shelves.list() });
    closeEditShelf();
  } catch (error) {
    console.error("Failed to rename shelf:", error);
    actionError.value = error instanceof Error ? error.message : "Failed to rename shelf.";
  } finally {
    saving.value = false;
  }
}

async function confirmDeleteShelf() {
  if (saving.value) {
    return;
  }

  saving.value = true;
  actionError.value = "";
  try {
    const deleted = shelfRef.value;
    await deleteShelf(deleted);

    // After deleting the shelf, remove that shelf from the navigation and go back to the custom shelves page instead
    await router.replace({ name: "custom-shelves" });

    queryClient.setQueryData<Shelf[]>(queryKeys.shelves.list(), (list) => list?.filter((item) => item.ref !== deleted));
    void queryClient.invalidateQueries({ queryKey: queryKeys.shelves.list() });
  } catch (error) {
    console.error("Failed to delete shelf:", error);
    actionError.value = error instanceof Error ? error.message : "Failed to delete shelf.";
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="custom-shelf-page">
    <NavigationBar />

    <div class="container">
      <BooksSearchHeader v-model:search-query="searchQuery" />

      <div v-if="shelvesError" class="error-state">
        Failed to load this shelf. Please try again.
        <button type="button" class="btn-small" @click="() => refetch()">Retry</button>
      </div>
      <div v-else-if="!shelves" class="loading">Loading shelf...</div>
      <div v-else-if="!shelf" class="empty-state">This shelf no longer exists.</div>
      <template v-else>
        <BookShelf
          class="custom-shelf"
          :shelf="shelfRef"
          :title="shelf.display_name"
          heading-type="page"
          paginated
          can-remove-from-shelf
          can-edit
          @edit="openEditShelf"
        />
        <p v-if="allShelvesEmpty" class="empty-state">No books on this shelf yet.</p>
      </template>
    </div>

    <GoToTopButton />

    <CustomShelfEditModal
      v-if="showEditShelf"
      :shelf-name="shelf?.display_name ?? ''"
      :saving="saving"
      :error="actionError"
      @close="closeEditShelf"
      @rename="saveRename"
      @request-delete="clearActionError"
      @delete="confirmDeleteShelf"
    />
  </div>
</template>

<style scoped>
.custom-shelf-page {
  min-height: 100svh;
  padding-bottom: 112px;
  background: var(--color-bg);
}
.custom-shelf {
  margin-top: var(--spacing-lg);
}
.empty-state {
  text-align: center;
  padding: var(--spacing-xl);
  color: var(--color-text-secondary);
}
.error-state {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: var(--spacing-md);
  padding: var(--spacing-xl);
  color: var(--color-danger);
}
@media (min-width: 769px) {
  .custom-shelf-page {
    padding-bottom: var(--spacing-xl);
  }
}
</style>
