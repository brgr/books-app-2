import { onBeforeUnmount, onMounted, shallowRef, watch, type Ref } from "vue";
import { pageScroller } from "../../utils/pageScroller";
import { rowsNear, type GridLayout } from "./gridLayout";

/** The page's visible part, as its top and height measured from the top edge of `grid`. */
function visiblePartOf(grid: HTMLElement) {
  // Without the page scroller, as in tests, the window scrolls
  const visible = pageScroller()?.getBoundingClientRect() ?? { top: 0, height: window.innerHeight };
  return { top: visible.top - grid.getBoundingClientRect().top, height: visible.height };
}

/**
 * Keeps the rows of the grid `gridEl` that are on the screen and within one screen above/below it.
 * Kept up to date when the user scrolls or resizes, and when the page's content changes height.
 */
export function useRowsNearScreen(gridEl: Ref<HTMLElement | null>, layout: Ref<GridLayout>) {
  const rows = shallowRef({ startRow: 0, endRow: 0 });

  function update() {
    const grid = gridEl.value;
    if (!grid) {
      return;
    }

    const { startRow, endRow } = rowsNear(layout.value, visiblePartOf(grid));

    // Only set `rows` when they change (setting them always renders all tiles again, which we don't want)
    if (startRow !== rows.value.startRow || endRow !== rows.value.endRow) {
      rows.value = { startRow, endRow };
    }
  }

  // Scroll events don't bubble, but the document sees them while capturing. The page scroller may not be in the
  // document yet when the shelf mounts
  onMounted(() => {
    document.addEventListener("scroll", update, { capture: true, passive: true });
    window.addEventListener("resize", update);
  });

  // Content above the grid that grows or shrinks moves the grid without a scroll, e.g. a shelf above that collapses
  const pageContentObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(update);
  watch(gridEl, (grid) => {
    pageContentObserver?.disconnect();
    const pageContent = grid?.closest(".page-scroller")?.firstElementChild;
    if (pageContent) {
      pageContentObserver?.observe(pageContent);
    }
  });

  onBeforeUnmount(() => {
    document.removeEventListener("scroll", update, { capture: true });
    window.removeEventListener("resize", update);
    pageContentObserver?.disconnect();
  });

  // After rendering, so the grid is in its place on the page
  watch([gridEl, layout], update, { flush: "post" });

  return rows;
}
