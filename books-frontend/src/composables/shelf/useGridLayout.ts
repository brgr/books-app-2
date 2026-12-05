import { computed, onBeforeUnmount, shallowRef, watch, type Ref } from "vue";
import { gridLayout, type GridLayout } from "./gridLayout";

/** Lays out the grid `gridEl` for its width and for `bookCount` books, again whenever either changes. */
export function useGridLayout(gridEl: Ref<HTMLElement | null>, bookCount: Ref<number>) {
  const layout = shallowRef<GridLayout>(gridLayout(0));
  let resizeObserver: ResizeObserver | null = null;

  /** Lays out the grid for its current width. */
  function updateLayout() {
    const el = gridEl.value;
    if (!el) {
      return;
    }

    const next = gridLayout(el.clientWidth);
    const current = layout.value;
    if (next.columns !== current.columns || next.columnWidth !== current.columnWidth || next.gap !== current.gap) {
      layout.value = next;
    }
  }

  // After rendering, so the grid is in the document and has its width
  watch(
    gridEl,
    (el) => {
      resizeObserver?.disconnect();
      resizeObserver = null;
      if (!el) {
        return;
      }

      if (typeof ResizeObserver !== "undefined") {
        // In the next frame: a new layout resizes the grid again, which the observer would otherwise report in this one
        resizeObserver = new ResizeObserver(() => requestAnimationFrame(updateLayout));
        resizeObserver.observe(el);
      }
      updateLayout();
    },
    { flush: "post", immediate: true },
  );

  onBeforeUnmount(() => resizeObserver?.disconnect());

  const style = computed(() => ({
    gridTemplateColumns: `repeat(${layout.value.columns}, ${layout.value.columnWidth}px)`,
    // Rows for every book, also for those that aren't rendered
    gridTemplateRows: `repeat(${Math.ceil(bookCount.value / layout.value.columns)}, ${layout.value.rowHeight}px)`,
    gap: `${layout.value.gap}px`,
  }));

  return { layout, style };
}
