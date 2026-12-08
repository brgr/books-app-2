import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { defineComponent, h } from "vue";
import { mount } from "@vue/test-utils";
import { useScrollWhileDragging } from "./useScrollWhileDragging";

/** How far the page scrolls in `ms`, in CSS pixels: positive when down. */
function scrolledDuring(scroller: HTMLElement, ms: number) {
  const before = scroller.scrollTop;
  vi.advanceTimersByTime(ms);
  return scroller.scrollTop - before;
}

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

    expect(scrolledDuring(scroller, 1000)).toBe(0);
    expect(onScroll).not.toHaveBeenCalled();
  });

  it("scrolls down at most about 600 px a second, with the finger right at the bottom edge", () => {
    const { scrollFor, onScroll } = mountHost();

    scrollFor(600);

    // A little less than 600: the first frame only notes the time
    expect(scrolledDuring(scroller, 1000)).toBeGreaterThan(570);
    expect(scroller.scrollTop).toBeLessThanOrEqual(1600);
    expect(onScroll).toHaveBeenCalled();
  });

  it("scrolls slowly just inside the bottom edge, and faster deeper in", () => {
    const { scrollFor } = mountHost();

    // 10 px into the 80 px edge: an eighth of the way in, a 64th of the speed, under 10 px a second
    scrollFor(530);
    const justInside = scrolledDuring(scroller, 1000);
    expect(justInside).toBeGreaterThan(0);
    expect(justInside).toBeLessThan(10);

    // Halfway in: a quarter of the speed, about 150 px a second
    scrollFor(560);
    const halfwayIn = scrolledDuring(scroller, 1000);
    expect(halfwayIn).toBeGreaterThan(140);
    expect(halfwayIn).toBeLessThan(155);
  });

  it("runs a single loop of scroll steps while onScroll calls scrollFor", () => {
    const host = mountHost();
    // Like the shelf grid: after each scroll step, it calls scrollFor again with the finger's position
    host.onScroll.mockImplementation(() => host.scrollFor(600));

    // The finger rests at the bottom edge for a second
    host.scrollFor(600);
    vi.advanceTimersByTime(1000);

    // Only the next step is waiting: each extra loop would add a step of its own
    expect(vi.getTimerCount()).toBe(1);
  });

  it("stops scrolling once the finger leaves the edge", () => {
    const { scrollFor, onScroll } = mountHost();

    scrollFor(600);
    vi.advanceTimersByTime(200);
    scrollFor(300);
    onScroll.mockClear();

    expect(scrolledDuring(scroller, 1000)).toBe(0);
    expect(onScroll).not.toHaveBeenCalled();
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

    // 60 px into the edge above the navigation: three quarters of the way in, 9/16 of the speed, about 340 px a second
    scrollFor(500);

    const scrolled = scrolledDuring(scroller, 1000);
    expect(scrolled).toBeGreaterThan(320);
    expect(scrolled).toBeLessThanOrEqual(338);
  });

  it("scrolls up near the top edge", () => {
    const { scrollFor } = mountHost();

    scrollFor(0);

    expect(scrolledDuring(scroller, 1000)).toBeLessThan(-570);
  });

  it.each([
    { when: "it's stopped", end: (host: ReturnType<typeof mountHost>) => host.stop() },
    { when: "the component unmounts", end: (host: ReturnType<typeof mountHost>) => host.wrapper.unmount() },
  ])("stops scrolling when $when", ({ end }) => {
    const host = mountHost();

    host.scrollFor(600);
    vi.advanceTimersByTime(200);
    end(host);

    expect(scrolledDuring(scroller, 1000)).toBe(0);
  });
});
