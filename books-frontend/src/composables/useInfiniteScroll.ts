import { useIntersectionObserver } from "@vueuse/core";
import type { Ref } from "vue";
import { pageScroller } from "../utils/pageScroller";

/**
 * Wires an IntersectionObserver to `sentinelEl` so `onIntersect` fires as that
 * element scrolls into view. Bind the same ref to the sentinel's `ref` in the
 * template; the observer is (re)attached whenever the element changes and torn
 * down on unmount. Call `reobserve()` after new content renders to keep the
 * sentinel observed (e.g. once a fresh page has been appended).
 */
export function useInfiniteScroll(
  sentinelEl: Ref<HTMLElement | null>,
  onIntersect: () => void,
  rootMargin = "400px 0px",
) {
  const { pause, resume } = useIntersectionObserver(
    sentinelEl,
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          onIntersect();
        }
      }
    },
    // The page scroller as root, so `rootMargin` reaches past the part of the page on screen
    { root: pageScroller, rootMargin },
  );

  // A new observer reports whether the sentinel is in view right now
  function reobserve() {
    pause();
    resume();
  }

  return { reobserve };
}
