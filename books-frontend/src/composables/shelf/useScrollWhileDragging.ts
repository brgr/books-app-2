import { onBeforeUnmount } from "vue";
import { pageScroller } from "../../utils/pageScroller";

/** How close, in CSS pixels, the finger must get to the page's top or bottom edge to scroll it. */
const edgeSize = 80;

/** How fast, in CSS pixels per second, the page scrolls at most, with the finger right at the edge. */
const maxSpeed = 600;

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
 * How fast, in CSS pixels per second, to scroll the page for a finger at `y` on screen: up (negative) near the top
 * edge, down near the bottom edge. Slowly just inside the edge, and faster the deeper in. Elsewhere, 0.
 */
function speedFor(scroller: HTMLElement, y: number) {
  const top = scroller.getBoundingClientRect().top;
  const bottom = usableViewBottom(scroller);

  // How deep into the edge the finger is: from 0 where the edge starts to 1 at the page's very edge
  const depthIntoTopEdge = Math.min(1, (top + edgeSize - y) / edgeSize);
  const depthIntoBottomEdge = Math.min(1, (y - (bottom - edgeSize)) / edgeSize);

  if (depthIntoTopEdge > 0) {
    return -maxSpeed * depthIntoTopEdge ** 2;
  }
  if (depthIntoBottomEdge > 0) {
    return maxSpeed * depthIntoBottomEdge ** 2;
  }

  return 0;
}

/**
 * Lets a finger that drags something scroll the page: while the finger is near the page's top or bottom edge, the
 * page scrolls, the faster the closer to the edge. After each step, calls `onScroll`, as the page moved under the
 * finger.
 */
export function useScrollWhileDragging(onScroll: () => void) {
  /** How fast the page scrolls, in CSS pixels per second. 0 while it doesn't scroll. */
  let speed = 0;
  let frame: number | null = null;
  /** When the frame before ran, to scroll by as much as the time since then asks for. */
  let lastFrameTime: number | null = null;
  /**
   * The part of a pixel the page still has to scroll. It scrolls by whole pixels only, and at a slow speed, a frame
   * asks for less than one.
   */
  let pendingPixels = 0;

  /** Scrolls the page if `y`, where the finger is on screen, is near its top or bottom edge, and stops if not. */
  function scrollFor(y: number) {
    const scroller = pageScroller();
    speed = scroller ? speedFor(scroller, y) : 0;

    if (speed !== 0 && frame === null) {
      frame = requestAnimationFrame(scrollOneStep);
    }
  }

  function scrollOneStep(time: number) {
    frame = null;
    const scroller = pageScroller();
    if (speed === 0 || !scroller) {
      lastFrameTime = null;
      return;
    }

    frame = requestAnimationFrame(scrollOneStep);

    // The first frame only notes the time. Capped, so a frame that comes late (on a busy page) doesn't jump far
    const seconds = lastFrameTime === null ? 0 : Math.min(time - lastFrameTime, 100) / 1000;
    lastFrameTime = time;

    pendingPixels += speed * seconds;
    const wholePixels = Math.trunc(pendingPixels);
    if (wholePixels !== 0) {
      scroller.scrollTop += wholePixels;
      pendingPixels -= wholePixels;
      onScroll();
    }
  }

  /** Stops scrolling the page. */
  function stop() {
    speed = 0;
    lastFrameTime = null;
    pendingPixels = 0;
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
  }

  onBeforeUnmount(stop);

  return { scrollFor, stop };
}
