import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { enableAutoUnmount, mount, type VueWrapper } from "@vue/test-utils";
import { QueryClient, VueQueryPlugin } from "@tanstack/vue-query";
import { defineComponent, h, nextTick, ref } from "vue";
import BookShelf from "./BookShelf.vue";
import BookCard from "../BookCard/BookCard.vue";
import BookCoverTile from "./BookCoverTile.vue";
import BookContextMenu from "./BookContextMenu.vue";
import { reorderShelfItem } from "../../../api/books";
import { type Book, type PaginatedBooks, type ShelfRef } from "../../../api/types";
import { provideShelfSearch } from "../../../composables/shelf/useShelfSearch";
import { queryKeys } from "../../../query/keys";
import { makeBook } from "../../../test/factories";

enableAutoUnmount(afterEach);

const push = vi.fn();
vi.mock("vue-router", () => ({
  useRoute: () => ({ fullPath: "/" }),
  useRouter: () => ({ push, resolve: ({ params }: { params: { id: number } }) => ({ href: `/books/${params.id}` }) }),
}));

const getShelfBooks = vi.fn();
vi.mock("../../../api/books", () => ({
  getShelfBooks: (...args: unknown[]) => getShelfBooks(...args),
  reorderShelfItem: vi.fn(async () => ({})),
}));

let queryClient: QueryClient;

const books = [makeBook(), makeBook({ id: 2, title: "Europe", author: "Tim Flannery" })];

function page(items: Book[]): PaginatedBooks {
  return { items, total: items.length, page: 1, page_size: 100, pages: 1 };
}

async function flush(times = 20) {
  for (let i = 0; i < times; i++) {
    await nextTick();
    await new Promise((r) => setTimeout(r, 5));
  }
}

/**
 * A shelf only works inside a shelf search: tests mount it under a host that provides one.
 */
function mountShelf(
  props: {
    shelf?: ShelfRef;
    title?: string | null;
    collapsible?: boolean;
    showProgress?: boolean;
    defaultViewMode?: "list" | "grid";
    canEdit?: boolean;
    onEdit?: () => void;
  } = {},
  searchQuery = ref(""),
) {
  const Host = defineComponent({
    setup() {
      provideShelfSearch({ searchQuery });
      return () => h(BookShelf, { shelf: "reading:started", ...props });
    },
  });

  // BookCard links to the detail route, which needs a router the shelf itself never touches
  return mount(Host, {
    attachTo: document.body,
    global: { stubs: { RouterLink: true }, plugins: [[VueQueryPlugin, { queryClient }]] },
  });
}

async function pickGridView(wrapper: VueWrapper) {
  await wrapper.get('button[aria-label="Shelf settings"]').trigger("click");
  const gridItem = wrapper.findAll('[role="menuitemradio"]').find((item) => item.text() === "Grid view");
  await gridItem!.trigger("click");
}

describe("BookShelf", () => {
  beforeEach(() => {
    queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    localStorage.clear();
    push.mockReset();
    push.mockResolvedValue(undefined);
    getShelfBooks.mockReset();
    getShelfBooks.mockResolvedValue(page(books));
    vi.mocked(reorderShelfItem).mockReset();
    vi.mocked(reorderShelfItem).mockResolvedValue();
  });

  it("renders a card per book in list view", async () => {
    const wrapper = mountShelf();
    await flush();

    expect(wrapper.findAllComponents(BookCard)).toHaveLength(2);
    expect(wrapper.find(".books-list").exists()).toBe(true);
    expect(wrapper.find(".books-grid").exists()).toBe(false);
  });

  it("renders a cover tile per book in grid view", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    expect(wrapper.findAllComponents(BookCoverTile)).toHaveLength(2);
    expect(wrapper.find(".books-grid").exists()).toBe(true);
    expect(wrapper.find(".books-list").exists()).toBe(false);
  });

  it("shows the heading only when a title is given", async () => {
    const titled = mountShelf({ title: "Reading now" });
    const untitled = mountShelf();
    await flush();

    expect(titled.find("h2").text()).toBe("Reading now");
    expect(untitled.find("h2").exists()).toBe(false);
  });

  it("switches layout when picked from the settings menu, and remembers the reader's choice", async () => {
    const wrapper = mountShelf();
    await flush();

    await pickGridView(wrapper);

    expect(wrapper.find(".books-grid").exists()).toBe(true);
    expect(localStorage.getItem("shelfViewMode:reading:started")).toBe("grid");
  });

  it("passes showProgress down to its tiles", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid", showProgress: true });
    await flush();

    expect(wrapper.findComponent(BookCoverTile).props("showProgress")).toBe(true);
  });

  it("starts the paused shelf collapsed and expands it from its heading", async () => {
    const wrapper = mountShelf({ shelf: "reading:paused", title: "Paused Books", collapsible: true });
    await flush();

    const toggle = wrapper.get("h2 button");
    const content = wrapper.get(`[id="${toggle.attributes("aria-controls")}"]`);
    expect(toggle.text()).toBe("Paused Books");
    expect(toggle.attributes("aria-expanded")).toBe("false");
    expect(content.isVisible()).toBe(false);
    expect(wrapper.find(".shelf-settings").exists()).toBe(false);

    await toggle.trigger("click");

    expect(toggle.attributes("aria-expanded")).toBe("true");
    expect(content.isVisible()).toBe(true);
    expect(wrapper.findAllComponents(BookCard)).toHaveLength(2);
    expect(wrapper.find(".shelf-settings").exists()).toBe(true);
    expect(localStorage.getItem("shelfCollapsed:reading:paused")).toBe("false");
    wrapper.unmount();
  });

  it.each([true, false])("remembers the paused shelf's collapsed state (%s) after remounting", async (collapsed) => {
    const props = { shelf: "reading:paused", title: "Paused Books", collapsible: true } as const;
    const wrapper = mountShelf(props);
    await flush();
    await wrapper.get("h2 button").trigger("click");
    if (collapsed) {
      await wrapper.get("h2 button").trigger("click");
    }
    wrapper.unmount();

    const restored = mountShelf(props);
    await flush();

    expect(restored.get("h2 button").attributes("aria-expanded")).toBe(String(!collapsed));
    expect(restored.get(".books-list").isVisible()).toBe(!collapsed);
    restored.unmount();
  });

  it("keeps ordinary shelves expanded regardless of a stored collapse preference", async () => {
    localStorage.setItem("shelfCollapsed:reading:started", "true");
    const wrapper = mountShelf({ title: "Reading now" });
    await flush();

    expect(wrapper.find("h2 button").exists()).toBe(false);
    expect(wrapper.get(".books-list").isVisible()).toBe(true);
    wrapper.unmount();
  });

  it("preserves the grid preference when collapsing and expanding", async () => {
    const wrapper = mountShelf({ shelf: "reading:paused", title: "Paused Books", collapsible: true });
    await flush();
    await wrapper.get("h2 button").trigger("click");
    await pickGridView(wrapper);
    await wrapper.get("h2 button").trigger("click");
    expect(wrapper.get(".books-grid").isVisible()).toBe(false);
    await wrapper.get("h2 button").trigger("click");

    expect(wrapper.get(".books-grid").isVisible()).toBe(true);
    expect(localStorage.getItem("shelfViewMode:reading:paused")).toBe("grid");
    wrapper.unmount();
  });

  it("hands off the selected book when its cover is tapped", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();
    expect(queryClient.getQueryData(queryKeys.book.detail(2))).toBeUndefined();

    wrapper.findComponent(BookCoverTile).vm.$emit("click", 2);

    expect(queryClient.getQueryData(queryKeys.book.detail(2))).toEqual(books[1]);

    expect(push).toHaveBeenCalledWith({ name: "book-detail", params: { id: 2 }, query: { from: "/" } });
  });

  it("hands off the selected book when opened from the context menu", async () => {
    const wrapper = mountShelf();
    await flush();
    wrapper.findComponent(BookCard).vm.$emit("menu", { bookId: 2, x: 10, y: 20 });
    await nextTick();
    wrapper.findComponent(BookContextMenu).vm.$emit("view");

    expect(queryClient.getQueryData(queryKeys.book.detail(2))).toEqual(books[1]);
    expect(push).toHaveBeenCalledWith({ name: "book-detail", params: { id: 2 }, query: { from: "/" } });
    await nextTick();
    expect(wrapper.findComponent(BookContextMenu).exists()).toBe(false);
  });

  it("renders nothing at all for an empty shelf, so the page keeps no space for it", async () => {
    getShelfBooks.mockResolvedValue(page([]));
    const wrapper = mountShelf({ title: "Reading now" });
    await flush();

    // BookCardShelf also carries a .book-shelf class, so this pins the shelf's own root element
    expect(wrapper.find("section.book-shelf").exists()).toBe(false);
  });

  it("keeps the menu of an editable shelf that is empty, and asks to edit the shelf from it", async () => {
    getShelfBooks.mockResolvedValue(page([]));
    const onEdit = vi.fn();
    const wrapper = mountShelf({ canEdit: true, onEdit });
    await flush();

    await wrapper.get('button[aria-label="Shelf settings"]').trigger("click");
    const editItem = wrapper.findAll('[role="menuitem"]').find((item) => item.text() === "Edit shelf");
    await editItem!.trigger("click");

    expect(onEdit).toHaveBeenCalledOnce();
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  });

  it("opens the context menu where a book reports a long press", async () => {
    const wrapper = mountShelf();
    await flush();

    wrapper.findComponent(BookCard).vm.$emit("menu", { bookId: 2, x: 10, y: 20 });
    await nextTick();

    expect(wrapper.findComponent({ name: "BookContextMenu" }).exists()).toBe(true);
  });

  /**
   * The ids of the books the grid shows, in order. A book being dragged also shows under the finger or mouse, outside
   * the grid: that one isn't counted.
   */
  function shownIds(wrapper: VueWrapper) {
    return wrapper
      .findAllComponents(BookCoverTile)
      .filter((tile) => tile.element.closest(".books-grid"))
      .map((tile) => tile.props().book.id);
  }

  /**
   * Sends a touch event from `target`, with `fingers` on the screen at `x`/`y`. One finger, unless `fingers` says
   * otherwise or the event lets go of it.
   */
  function touch(type: string, target: EventTarget, x = 0, y = 0, fingers = type === "touchend" ? 0 : 1) {
    const event = new Event(type, { bubbles: true, cancelable: true });
    Object.defineProperty(event, "touches", {
      value: Array.from({ length: fingers }, () => ({ clientX: x, clientY: y })),
    });
    target.dispatchEvent(event);
  }

  /**
   * Keeps the finger still until the book under it is held.
   *
   * Resting a finger on a book for a while without moving it is a long press. After a long press, the book is held:
   * moving the finger drags it.
   */
  async function waitUntilHeld() {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await nextTick();
  }

  /** Keeps the finger still until the book under it is lifted, with its menu open. */
  async function waitUntilLifted() {
    await new Promise((resolve) => setTimeout(resolve, 850));
    await nextTick();
  }

  it.each([
    { under: "the book", selector: ".grid-item:nth-child(2) a.grid-cover-link" },
    { under: "its lifted copy", selector: ".ctx-preview" },
  ])(
    "lifts a held book and opens its menu beside it, without opening the book on release over $under",
    async ({ selector }) => {
      const wrapper = mountShelf({ defaultViewMode: "grid" });
      await flush();

      const tile = wrapper.findAll(".grid-item")[1]!.element;
      touch("touchstart", tile.querySelector(".grid-cover-link")!);
      await waitUntilLifted();
      expect(wrapper.findComponent(BookContextMenu).props("anchor")).toEqual(tile.getBoundingClientRect());
      expect(document.querySelector(".ctx-preview")?.textContent).toContain("Europe");

      touch("touchend", tile);
      await nextTick();
      expect(wrapper.findComponent(BookContextMenu).exists()).toBe(true);
      (document.querySelector(selector) as HTMLElement).click();
      expect(push).not.toHaveBeenCalled();
    },
  );

  it("lifts a right-clicked book and opens its menu beside it", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const tile = wrapper.findAll(".grid-item")[1]!.element;
    tile.querySelector(".grid-cover-link")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true }));
    await nextTick();

    expect(wrapper.findComponent(BookContextMenu).props("anchor")).toEqual(tile.getBoundingClientRect());
    expect(document.querySelector(".ctx-preview")?.textContent).toContain("Europe");
  });

  it("views a lifted book when it is tapped", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover);
    await waitUntilLifted();
    touch("touchend", cover);
    await nextTick();

    // A new tap, after the one that let go
    const preview = document.querySelector(".ctx-preview") as HTMLElement;
    preview.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    preview.click();

    expect(push).toHaveBeenCalledWith({ name: "book-detail", params: { id: 2 }, query: { from: "/" } });
  });

  it("keeps the menu closed when the finger moves on before the hold completes", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover);
    touch("touchmove", cover, 0, 30);
    await waitUntilHeld();

    expect(wrapper.findComponent(BookContextMenu).exists()).toBe(false);
  });

  it("keeps the menu closed when the finger drags a held book away before it's lifted", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover);
    await waitUntilHeld();
    touch("touchmove", cover, 0, 30);
    await waitUntilLifted();

    expect(wrapper.findComponent(BookContextMenu).exists()).toBe(false);
  });

  it("closes a lifted book's menu when the finger drags the book away", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover);
    await waitUntilLifted();
    touch("touchmove", cover, 0, 30);
    await nextTick();

    expect(wrapper.findComponent(BookContextMenu).exists()).toBe(false);
  });

  it("shows a book as held until the finger lets go", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!;
    touch("touchstart", cover.element);
    await waitUntilHeld();
    expect(cover.classes()).toContain("grid-cover-held");

    touch("touchend", cover.element);
    await nextTick();
    expect(cover.classes()).not.toContain("grid-cover-held");
  });

  it("shows a dragged book in the cell under the finger, and back in its own once the browser takes the touch over", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    // The finger moves from x = 30 to x = 0: far enough to drag the book. jsdom gives the grid no width, so x = 0 is
    // in the first cell
    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover, 30, 0);
    await waitUntilHeld();
    touch("touchmove", cover, 0, 0);
    await nextTick();
    expect(shownIds(wrapper)).toEqual([2, 1]);

    touch("touchcancel", cover);
    await nextTick();
    expect(shownIds(wrapper)).toEqual([1, 2]);
    expect(reorderShelfItem).not.toHaveBeenCalled();
  });

  it("shows a book being dragged under the finger, and its cell empty until the book glides into it", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();
    const copyOfBookTileBeingDragged = () => document.querySelector<HTMLElement>(".copy-of-book-tile-being-dragged");

    // Drags the second book into the first cell, as in the test above, then on by 5 px to the right
    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover, 30, 0);
    await waitUntilHeld();
    touch("touchmove", cover, 0, 0);
    await nextTick();
    touch("touchmove", cover, 5, 0);
    await nextTick();

    expect(copyOfBookTileBeingDragged()?.textContent).toContain("Europe");
    expect(copyOfBookTileBeingDragged()?.style.transform).toBe("translate(5px, 0px)");
    expect(wrapper.find(".grid-tile-dragged").text()).toContain("Europe");

    // Letting go: the book glides from the finger into its cell, which stays empty until then. jsdom puts every cell at
    // 0, 0 on screen
    touch("touchend", cover);
    await nextTick();
    expect(copyOfBookTileBeingDragged()?.style.transition).toContain("transform");
    expect(copyOfBookTileBeingDragged()?.style.transform).toBe("translate(0px, 0px)");
    expect(wrapper.find(".grid-tile-dragged").exists()).toBe(true);

    await new Promise((resolve) => setTimeout(resolve, 300));
    await nextTick();
    expect(copyOfBookTileBeingDragged()).toBeNull();
    expect(wrapper.find(".grid-tile-dragged").exists()).toBe(false);
  });

  it("keeps a book where the finger drops it, and saves its new place", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();
    getShelfBooks.mockResolvedValue(page([books[1]!, books[0]!]));

    // Drags the second book into the first cell, as in the test above
    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover, 30, 0);
    await waitUntilHeld();
    touch("touchmove", cover, 0, 0);
    touch("touchend", cover);
    await flush();

    expect(shownIds(wrapper)).toEqual([2, 1]);
    expect(reorderShelfItem).toHaveBeenCalledWith("reading:started", {
      moved_book_id: 2,
      book_id_before: null,
      book_id_after: 1,
    });
  });

  it("keeps dragging a book when a second finger touches the grid", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();
    getShelfBooks.mockResolvedValue(page([books[1]!, books[0]!]));

    const [firstCover, secondCover] = wrapper.findAll(".grid-cover-link").map((link) => link.element);
    touch("touchstart", secondCover!, 30, 0);
    await waitUntilHeld();
    touch("touchmove", secondCover!, 0, 0);
    touch("touchstart", firstCover!, 0, 0, 2);
    touch("touchend", secondCover!);
    await flush();

    expect(shownIds(wrapper)).toEqual([2, 1]);
    expect(reorderShelfItem).toHaveBeenCalled();
  });

  /**
   * Sends a mouse event from `target`, with the left button and the mouse at `x`/`y`. The left button is down, unless
   * `buttonDown` says otherwise or the event lets it go.
   */
  function mouse(type: string, target: EventTarget, x = 0, y = 0, buttonDown = type !== "pointerup") {
    const event = new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      buttons: buttonDown ? 1 : 0,
      clientX: x,
      clientY: y,
    });
    Object.defineProperty(event, "pointerType", { value: "mouse" });
    target.dispatchEvent(event);
  }

  it("drags a book with the mouse, keeps it where it's let go, and saves its new place without opening it", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    // Drags the second book into the first cell, as with the finger above, but without holding it first
    const cover = wrapper.findAll(".grid-cover-link")[1]!.element as HTMLElement;
    mouse("pointerdown", cover, 30, 0);
    mouse("pointermove", cover, 0, 0);
    await nextTick();
    expect(shownIds(wrapper)).toEqual([2, 1]);

    mouse("pointerup", cover, 0, 0);
    cover.click();
    await nextTick();
    expect(shownIds(wrapper)).toEqual([2, 1]);
    expect(reorderShelfItem).toHaveBeenCalledWith("reading:started", {
      moved_book_id: 2,
      book_id_before: null,
      book_id_after: 1,
    });
    expect(push).not.toHaveBeenCalled();
  });

  it("puts a book dragged with the mouse back when the mouse moves on with the button already let go", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!.element as HTMLElement;
    mouse("pointerdown", cover, 30, 0);
    mouse("pointermove", cover, 0, 0);
    // The button was let go in another window, which the page didn't see
    mouse("pointermove", cover, 0, 0, false);
    await flush();

    expect(shownIds(wrapper)).toEqual([1, 2]);
    expect(reorderShelfItem).not.toHaveBeenCalled();
  });

  it("opens a book clicked with the mouse without moving it", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!.element as HTMLElement;
    mouse("pointerdown", cover, 30, 0);
    mouse("pointerup", cover, 30, 0);
    cover.click();

    expect(push).toHaveBeenCalledWith({ name: "book-detail", params: { id: 2 }, query: { from: "/" } });
  });

  it("scrolls the page while a book is dragged near the bottom edge, until the finger lets go", async () => {
    // The page scrolls in a scroller from y = 0 to y = 600 on screen
    const scroller = document.createElement("div");
    scroller.className = "page-scroller";
    scroller.getBoundingClientRect = () => ({ top: 0, bottom: 600, height: 600 }) as DOMRect;
    document.body.append(scroller);
    onTestFinished(() => scroller.remove());
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover, 30, 0);
    await waitUntilHeld();
    touch("touchmove", cover, 30, 600);
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(scroller.scrollTop).toBeGreaterThan(0);

    touch("touchend", cover);
    const scrolledTo = scroller.scrollTop;
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(scroller.scrollTop).toBe(scrolledTo);
  });

  it("keeps a held book in its cell while the shelf can't be reordered", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" });
    await flush();

    // The shelf can't be reordered while an earlier move is still being saved
    vi.mocked(reorderShelfItem).mockImplementationOnce(() => new Promise<void>(() => {}));
    wrapper.findComponent(BookCoverTile).vm.$emit("menu", { bookId: 2, x: 10, y: 20 });
    await nextTick();
    wrapper.findComponent(BookContextMenu).vm.$emit("move", "top");
    await nextTick();
    expect(shownIds(wrapper)).toEqual([2, 1]);

    // Tries to drag the second book into the first cell, as in the tests above
    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover, 30, 0);
    await waitUntilHeld();
    touch("touchmove", cover, 0, 0);
    await nextTick();

    expect(shownIds(wrapper)).toEqual([2, 1]);
  });

  it.each([
    { view: "list", edge: "top", bookId: 2, hasMore: false, expected: [2, 1] },
    { view: "grid", edge: "top", bookId: 2, hasMore: false, expected: [2, 1] },
    { view: "list", edge: "bottom", bookId: 1, hasMore: false, expected: [2, 1] },
    { view: "grid", edge: "bottom", bookId: 1, hasMore: false, expected: [2, 1] },
    { view: "list", edge: "bottom", bookId: 1, hasMore: true, expected: [2] },
  ] as const)(
    "moves to $edge immediately in $view view (more pages: $hasMore)",
    async ({ view, edge, bookId, hasMore, expected }) => {
      getShelfBooks.mockResolvedValue({ ...page(books), pages: hasMore ? 2 : 1 });
      const wrapper = mountShelf({ defaultViewMode: view });
      await flush();

      let finishSave!: () => void;
      vi.mocked(reorderShelfItem).mockImplementationOnce(() => new Promise<void>((resolve) => (finishSave = resolve)));
      let finishRefresh!: (result: PaginatedBooks) => void;
      getShelfBooks.mockImplementationOnce(() => new Promise<PaginatedBooks>((resolve) => (finishRefresh = resolve)));
      const renderedIds = () =>
        (view === "list" ? wrapper.findAllComponents(BookCard) : wrapper.findAllComponents(BookCoverTile)).map(
          (book) => book.props().book.id,
        );

      const book = view === "list" ? wrapper.findComponent(BookCard) : wrapper.findComponent(BookCoverTile);
      book.vm.$emit("menu", { bookId, x: 10, y: 20 });
      await nextTick();
      wrapper.findComponent(BookContextMenu).vm.$emit("move", edge);
      await nextTick();

      expect(renderedIds()).toEqual(expected);
      expect(reorderShelfItem).toHaveBeenCalledWith("reading:started", { moved_book_id: bookId, edge });
      expect(wrapper.findComponent(BookContextMenu).exists()).toBe(false);

      finishSave();
      await flush();
      expect(renderedIds()).toEqual(expected);

      const refreshedBooks = hasMore ? [books[1]!, makeBook({ id: 3 })] : [books[1]!, books[0]!];
      finishRefresh({ ...page(refreshedBooks), pages: hasMore ? 2 : 1 });
      await flush();

      expect(renderedIds()).toEqual(refreshedBooks.map((book) => book.id));

      wrapper.unmount();
    },
  );

  it("loads the books matching a search, and shows the earlier books until they arrive", async () => {
    const searchQuery = ref("");
    const wrapper = mountShelf({}, searchQuery);
    await flush();
    const shownCardIds = () => wrapper.findAllComponents(BookCard).map((book) => book.props("book").id);

    let finishSearch!: (result: PaginatedBooks) => void;
    getShelfBooks.mockImplementationOnce(() => new Promise<PaginatedBooks>((resolve) => (finishSearch = resolve)));
    searchQuery.value = " europe ";
    await flush();

    expect(getShelfBooks).toHaveBeenLastCalledWith("reading:started", 1, 100, "europe");
    expect(shownCardIds()).toEqual([1, 2]);

    finishSearch(page([books[1]!]));
    await flush();
    expect(shownCardIds()).toEqual([2]);
  });

  it("moves a book among search results to the bottom, and reloads the results", async () => {
    const searchQuery = ref("e");
    const wrapper = mountShelf({ defaultViewMode: "grid" }, searchQuery);
    await flush();

    getShelfBooks.mockResolvedValueOnce(page([books[1]!, books[0]!]));
    wrapper.findComponent(BookCoverTile).vm.$emit("menu", { bookId: 1, x: 10, y: 20 });
    await nextTick();
    wrapper.findComponent(BookContextMenu).vm.$emit("move", "bottom");
    await flush();

    expect(reorderShelfItem).toHaveBeenCalledWith("reading:started", { moved_book_id: 1, edge: "bottom" });
    expect(getShelfBooks).toHaveBeenLastCalledWith("reading:started", 1, 100, "e");
    expect(shownIds(wrapper)).toEqual([2, 1]);
  });

  it("keeps search results from being dragged", async () => {
    const wrapper = mountShelf({ defaultViewMode: "grid" }, ref("e"));
    await flush();

    // Tries to drag the second book into the first cell, as in the tests above
    const cover = wrapper.findAll(".grid-cover-link")[1]!.element;
    touch("touchstart", cover, 30, 0);
    await waitUntilHeld();
    touch("touchmove", cover, 0, 0);
    await nextTick();

    expect(shownIds(wrapper)).toEqual([1, 2]);
  });

  it("restores the original order when saving fails even if refreshing also fails", async () => {
    const wrapper = mountShelf();
    await flush();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    let failSave!: (error: Error) => void;
    vi.mocked(reorderShelfItem).mockImplementationOnce(() => new Promise<void>((_, reject) => (failSave = reject)));
    getShelfBooks.mockRejectedValueOnce(new Error("Offline"));

    wrapper.findComponent(BookCard).vm.$emit("menu", { bookId: 2, x: 10, y: 20 });
    await nextTick();
    wrapper.findComponent(BookContextMenu).vm.$emit("move", "top");
    await nextTick();
    expect(wrapper.findAllComponents(BookCard).map((book) => book.props("book").id)).toEqual([2, 1]);

    failSave(new Error("Offline"));
    await flush();
    expect(wrapper.findAllComponents(BookCard).map((book) => book.props("book").id)).toEqual([1, 2]);
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
    expect(log).toHaveBeenCalledWith("Failed to reorder books:", expect.any(Error));
    expect(log).toHaveBeenCalledWith("Failed to refresh shelf:", expect.any(Error));
    expect(wrapper.find('[role="status"]').exists()).toBe(false);
    log.mockRestore();
    wrapper.unmount();
  });
});
