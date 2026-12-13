import { useLocalStorage } from "@vueuse/core";
import type { Ref } from "vue";
import type { ShelfRef } from "../../api/types";

// TODO: At one point, we should move this in the backend, so that it persists across devices.

export type ViewMode = "list" | "grid";

/**
 * One shelf's list/grid mode, remembered across reloads. Each shelf keeps its own, so a page can
 * show "Reading now" as a list next to "Want to read" as a grid.
 */
export function useShelfViewMode(shelf: ShelfRef, fallback: ViewMode = "list"): Ref<ViewMode> {
  return useLocalStorage<ViewMode>(`shelfViewMode:${shelf}`, fallback, {
    serializer: {
      read: (stored) => (stored === "list" || stored === "grid" ? stored : fallback),
      write: (mode) => mode,
    },
    // Stores nothing until the user picks a mode, so a shelf without one follows `fallback` when it changes
    writeDefaults: false,
  });
}
