<script setup lang="ts">
import { useQueryClient } from "@tanstack/vue-query";
import { nextTick, onMounted, ref } from "vue";
import { deleteShelf, renameShelf } from "../../api/books";
import type { Shelf } from "../../api/types";
import { queryKeys } from "../../query/keys";

const props = defineProps<{
  shelf: Shelf;
}>();

const emit = defineEmits<{
  close: [];
  /** Sent after the shelf was deleted. Whoever opened the dialog handles what comes next, e.g. leaving the shelf's page. */
  deleted: [];
}>();

const queryClient = useQueryClient();
const mode = ref<"edit" | "delete">("edit");
const name = ref(props.shelf.display_name);
const nameInput = ref<HTMLInputElement | null>(null);
const saving = ref(false);
const error = ref("");

async function focusNameInput() {
  await nextTick();
  nameInput.value?.focus();
  nameInput.value?.select();
}

onMounted(focusNameInput);

function close() {
  if (!saving.value) {
    emit("close");
  }
}

async function submitRename() {
  const trimmedName = name.value.trim();
  if (!trimmedName || saving.value) {
    return;
  }

  saving.value = true;
  error.value = "";

  try {
    await renameShelf(props.shelf.ref, trimmedName);
    await queryClient.invalidateQueries({ queryKey: queryKeys.shelves.list() });
    emit("close");
  } catch (renameError) {
    console.error("Failed to rename shelf:", renameError);
    error.value = renameError instanceof Error ? renameError.message : "Failed to rename shelf.";
  } finally {
    saving.value = false;
  }
}

function showDeleteConfirmation() {
  mode.value = "delete";
  error.value = "";
}

async function confirmDelete() {
  if (saving.value) {
    return;
  }

  saving.value = true;
  error.value = "";

  try {
    await deleteShelf(props.shelf.ref);
    // Stays disabled while the page moves on from the deleted shelf
    emit("deleted");
  } catch (deleteError) {
    console.error("Failed to delete shelf:", deleteError);
    error.value = deleteError instanceof Error ? deleteError.message : "Failed to delete shelf.";
    saving.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <div class="modal-overlay" @click.self="close">
      <div
        v-if="mode === 'edit'"
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-shelf-title"
        @keydown.esc="close"
      >
        <div class="modal-header">
          <h3 id="edit-shelf-title">Edit shelf</h3>
          <button type="button" class="btn-small" :disabled="saving" @click="close">Close</button>
        </div>

        <form @submit.prevent="submitRename">
          <div class="modal-body">
            <label for="shelf-name">Shelf name</label>
            <input id="shelf-name" ref="nameInput" v-model="name" maxlength="100" :disabled="saving" />
            <p v-if="error" class="action-error">{{ error }}</p>
          </div>

          <div class="modal-footer">
            <button type="button" class="btn-danger delete-action" :disabled="saving" @click="showDeleteConfirmation">
              Delete shelf
            </button>
            <button type="button" :disabled="saving" @click="close">Cancel</button>
            <button type="submit" class="btn-primary" :disabled="!name.trim() || saving">
              {{ saving ? "Saving…" : "Save" }}
            </button>
          </div>
        </form>
      </div>

      <div
        v-else
        class="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-shelf-title"
        @keydown.esc="close"
      >
        <div class="modal-header"><h3 id="delete-shelf-title">Delete shelf?</h3></div>
        <div class="modal-body">
          <p>Delete “{{ shelf.display_name }}”? Its books will remain in your library.</p>
          <p v-if="error" class="action-error">{{ error }}</p>
        </div>
        <div class="modal-footer">
          <button type="button" :disabled="saving" @click="close">Cancel</button>
          <button type="button" class="btn-danger" :disabled="saving" @click="confirmDelete">
            {{ saving ? "Deleting…" : "Delete shelf" }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.modal-body label {
  display: block;
  margin-bottom: var(--spacing-sm);
  font-weight: 600;
}
.modal-body input {
  box-sizing: border-box;
  width: 100%;
  padding: 0.65rem 0.75rem;
  border: 1px solid var(--color-border);
  border-radius: var(--border-radius);
  background: var(--color-bg-card);
  color: var(--color-text);
}
.modal-footer .delete-action {
  margin-right: auto;
}
.action-error {
  margin: var(--spacing-sm) 0 0;
  color: var(--color-danger, #c0392b);
}
</style>
