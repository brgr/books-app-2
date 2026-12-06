import { onBeforeUnmount } from "vue";
import { pageScroller } from "../../utils/pageScroller";

/** How close, in CSS pixels, the finger must get to the page's top or bottom edge to scroll it. */
const edgeSize = 80;

/** How far, in CSS pixels, the page scrolls per frame at most, with the finger right at the edge. */
const maxStep = 16;

function usableViewBottom(scroller: HTMLElement): number {
  const scrollerBottom = scroller.getBoundingClientRect().bottom;

  // On phones, the library navigation floats over the bottom of the page (see NavigationBar.vue)
  const nav = document.querySelector<HTMLElement>(".library-nav");
  if (!nav || getComputedStyle(nav).position !== "fixed") {
    return scrollerBottom;
  }

  // Hidden on pages that aren't part of the library
  const { top, height } = nav.getBoundingClientRect();
  return height > 0 ? Math.min(scrollerBottom, top) : scrollerBottom;
}

/**
 * How far to scroll the page per frame for a finger at `y` on screen: up (negative) near the top edge, down near the
 * bottom edge, the faster the closer to the edge. Elsewhere, 0.
 */
function stepFor(scroller: HTMLElement, y: number) {
  const top = scroller.getBoundingClientRect().top;
  const bottom = usableViewBottom(scroller);

  if (y < top + edgeSize) {
    return -maxStep * Math.min(1, (top + edgeSize - y) / edgeSize);
  }
  if (y > bottom - edgeSize) {
    return maxStep * Math.min(1, (y - (bottom - edgeSize)) / edgeSize);
  }

  return 0;
}

/**
 * Lets a finger that drags something scroll the page: while the finger is near the page's top or bottom edge, the
 * page scrolls, the faster the closer to the edge. After each step, calls `onScroll`, as the page moved under the
 * finger.
 */
export function useScrollWhileDragging(onScroll: () => void) {
  /** How far the page scrolls per frame. 0 while it doesn't scroll. */
  let step = 0;
  let frame: number | null = null;

  /** Scrolls the page if `y`, where the finger is on screen, is near its top or bottom edge, and stops if not. */
  function scrollFor(y: number) {
    const scroller = pageScroller();
    step = scroller ? stepFor(scroller, y) : 0;

    if (step !== 0 && frame === null) {
      frame = requestAnimationFrame(scrollOneStep);
    }
  }

  function scrollOneStep() {
    frame = null;
    const scroller = pageScroller();
    if (step === 0 || !scroller) {
      return;
    }

    scroller.scrollTop += step;
    onScroll();
    frame = requestAnimationFrame(scrollOneStep);
  }

  /** Stops scrolling the page. */
  function stop() {
    step = 0;
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  }

  onBeforeUnmount(stop);

  return { scrollFor, stop };
}
