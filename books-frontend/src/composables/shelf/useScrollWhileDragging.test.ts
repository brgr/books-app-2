import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import { useScrollWhileDragging } from "./useScrollWhileDragging";

/** One frame at 60 frames per second. */
const frameMs = 16;

describe("useScrollWhileDragging", () => {
  let scroller: HTMLElement;

  beforeEach(() => {
    vi.useFakeTimers();

    // The page scrolls in a scroller from y = 0 to y = 600 on screen
    scroller = document.createElement("div");
    scroller.className = "page-scroller";
    scroller.getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600 }) as DOMRect;
    scroller.scrollTop = 1000;
    document.body.append(scroller);
  });

  afterEach(() => {
    scroller.remove();
    vi.useRealTimers();
  });

  function mountHost() {
    const onScroll = vi.fn();
    let api!: ReturnType<typeof useScrollWhileDragging>;
    const wrapper = mount(
      defineComponent({
        setup() {
          api = useScrollWhileDragging(onScroll);
          return () => h("div");
        },
      }),
    );

    return { wrapper, onScroll, ...api };
  }

  it("doesn't scroll while the finger is away from the edges", () => {
    const { scrollFor, onScroll } = mountHost();

    scrollFor(300);
    vi.advanceTimersByTime(frameMs * 3);

    expect(scroller.scrollTop).toBe(1000);
    expect(onScroll).not.toHaveBeenCalled();
  });

  it("scrolls down near the bottom edge, the faster the closer to it, until the finger leaves it", () => {
    const { scrollFor, onScroll } = mountHost();

    // Halfway into the bottom edge: half the most it scrolls per frame
    scrollFor(560);
    vi.advanceTimersByTime(frameMs);
    expect(scroller.scrollTop).toBe(1008);
    expect(onScroll).toHaveBeenCalledTimes(1);

    // Right at the bottom edge: the most it scrolls per frame
    scrollFor(600);
    vi.advanceTimersByTime(frameMs);
    expect(scroller.scrollTop).toBe(1024);

    scrollFor(300);
    vi.advanceTimersByTime(frameMs * 3);
    expect(scroller.scrollTop).toBe(1024);
    expect(onScroll).toHaveBeenCalledTimes(2);
  });

  it("scrolls down near the navigation that floats over the bottom of the page", () => {
    // The navigation floats over the page from y = 520 down
    const nav = document.createElement("nav");
    nav.className = "library-nav";
    nav.style.position = "fixed";
    nav.getBoundingClientRect = () => ({ top: 520, bottom: 580, height: 60 }) as DOMRect;
    document.body.append(nav);
    onTestFinished(() => nav.remove());
    const { scrollFor } = mountHost();

    // 60 px into the edge above the navigation: three quarters of the most it scrolls per frame
    scrollFor(500);
    vi.advanceTimersByTime(frameMs);

    expect(scroller.scrollTop).toBe(1012);
  });

  it("scrolls up near the top edge", () => {
    const { scrollFor } = mountHost();

    scrollFor(0);
    vi.advanceTimersByTime(frameMs);

    expect(scroller.scrollTop).toBe(984);
  });

  it.each([
    { when: "it's stopped", end: (host: ReturnType<typeof mountHost>) => host.stop() },
    { when: "the component unmounts", end: (host: ReturnType<typeof mountHost>) => host.wrapper.unmount() },
  ])("stops scrolling when $when", ({ end }) => {
    const host = mountHost();

    host.scrollFor(600);
    vi.advanceTimersByTime(frameMs);
    end(host);
    vi.advanceTimersByTime(frameMs * 3);

    expect(scroller.scrollTop).toBe(1016);
  });
});
