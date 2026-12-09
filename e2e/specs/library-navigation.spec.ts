import { expect, type Page, test } from "@playwright/test";
import { authenticate } from "../support/auth";

// The API always returns a book together with its reading state.
const readingState = {
  reading_state: "want_to_read",
  started_at: null,
  finished_at: null,
  notes: null,
  progress: null,
  rating: null,
};

// Pages scroll inside the page scroller rather than the window
function pageScrollTop(page: Page) {
  return page.evaluate(
    () => document.querySelector(".page-scroller")?.scrollTop ?? 0,
  );
}

function pageScrollHeight(page: Page) {
  return page.evaluate(
    () => document.querySelector(".page-scroller")?.scrollHeight ?? 0,
  );
}

// A deterministic, multi-page library exercises navigation without importing hundreds of books.
async function mockLibrary(page: Page, covers = false) {
  const books = Array.from({ length: 205 }, (_, index) => ({
    id: index + 1,
    title: `Navigation book ${String(index + 1).padStart(3, "0")}`,
    author: "Navigation author",
    description: null,
    cover_image_url: covers ? "/preview-cover.svg" : null,
    cover_thumbnail_url: covers ? "/preview-thumbnail.svg" : null,
    ...readingState,
  }));

  const shelves = [
    { ref: "custom:999", display_name: "Navigation shelf", book_count: 205 },
    { ref: "custom:998", display_name: "Other shelf", book_count: 205 },
  ];

  await page.route("**/api/shelves**", async (route) => {
    const url = new URL(route.request().url());

    if (url.pathname === "/api/shelves") {
      await route.fulfill({ json: shelves });
      return;
    }

    if (url.pathname.endsWith("/books")) {
      const number = Number(url.searchParams.get("page") ?? 1);
      const size = Number(url.searchParams.get("page_size") ?? 100);
      const items = /reading:(started|paused)/.test(url.pathname) ? [] : books;

      await route.fulfill({
        json: {
          items: items.slice((number - 1) * size, number * size),
          page: number,
          page_size: size,
          pages: Math.ceil(items.length / size),
          total: items.length,
        },
      });

      return;
    }

    await route.continue();
  });

  await page.route("**/api/books/*", async (route) => {
    const url = new URL(route.request().url());
    const id = Number(url.pathname.split("/").at(-1));
    const book = books.find((item) => item.id === id);

    if (!book) {
      await route.continue();
      return;
    }

    if (route.request().method() === "PUT") {
      Object.assign(book, route.request().postDataJSON());
    }

    await route.fulfill({ json: book });
  });

  await page.route("**/api/books/*/events", (route) =>
    route.fulfill({ json: [] }),
  );

  await page.route("**/api/books/*/custom-shelves", (route) =>
    route.fulfill({ json: [] }),
  );
}

for (const mode of ["list", "grid"] as const) {
  test(`${mode}: show shelf details and thumbnail while book, timeline and larger cover are pending`, async ({
    context,
    page,
  }) => {
    await authenticate(context);
    await mockLibrary(page, true);

    const image =
      '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="449"><rect width="300" height="449" fill="teal"/></svg>';
    // Real thumbnails have rounded dimensions; the full image's ratio can differ slightly.
    const fullImage =
      '<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1498"><rect width="1000" height="1498" fill="teal"/></svg>';
    await page.route("**/preview-thumbnail.svg", (route) =>
      route.fulfill({ contentType: "image/svg+xml", body: image }),
    );

    let finishBook!: () => void;
    let finishCover!: () => void;
    let finishEvents!: () => void;
    const bookReady = new Promise<void>((resolve) => (finishBook = resolve));
    const coverReady = new Promise<void>((resolve) => (finishCover = resolve));
    const eventsReady = new Promise<void>(
      (resolve) => (finishEvents = resolve),
    );

    await page.route("**/api/books/1", async (route) => {
      await bookReady;
      await route.fulfill({
        json: {
          id: 1,
          title: "Refreshed book",
          author: "Fresh author",
          cover_thumbnail_url: "/preview-thumbnail.svg",
          cover_image_url: "/preview-cover.svg",
          ...readingState,
        },
      });
    });
    await page.route("**/api/books/1/events", async (route) => {
      await eventsReady;
      await route.fulfill({ json: [] });
    });
    await page.route("**/preview-cover.svg", async (route) => {
      await coverReady;
      await route.fulfill({ contentType: "image/svg+xml", body: fullImage });
    });

    try {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(mode === "list" ? "/" : "/shelves/custom/999");

      if (mode === "grid") {
        await page.getByRole("button", { name: "Shelf settings" }).click();
        await page.getByRole("menuitemradio", { name: "Grid view" }).click();
      } else {
        // The retained To Read page was mounted at /, but its navigation link uses the alias.
        await expect(page.locator(".book-card")).toHaveCount(100);
        await page.getByRole("link", { name: "Finished", exact: true }).click();
        await page.getByRole("link", { name: "To Read", exact: true }).click();
        await expect(page).toHaveURL(/\/shelves\/to-read$/);
      }
      await page
        .locator(mode === "list" ? ".book-title-link" : ".grid-cover-link")
        .first()
        .click();

      await expect(
        page.getByRole("heading", { name: "Navigation book 001" }),
      ).toBeVisible();
      await expect(page.locator(".book-author")).toHaveText(
        "by Navigation author",
      );
      await expect(page.getByText("Loading book...")).toHaveCount(0);
      const thumbnail = page.locator(
        '.book-detail img[src$="/preview-thumbnail.svg"]',
      );
      const cover = page.locator('.book-detail img[src$="/preview-cover.svg"]');
      await expect(thumbnail).toBeVisible();
      await expect
        .poll(() =>
          thumbnail.evaluate(
            (element) => (element as HTMLImageElement).naturalWidth,
          ),
        )
        .toBe(300);
      await expect(cover).toBeHidden();

      // Exercise both request orderings: metadata before the cover, and the cover before metadata.
      if (mode === "list") {
        finishBook();
        await expect(
          page.getByRole("heading", { name: "Refreshed book" }),
        ).toBeVisible();
        await expect(thumbnail).toBeVisible();
      }
      const previewBounds = await page
        .locator(".book-cover-section")
        .boundingBox();
      finishCover();
      await expect(cover).toBeVisible();
      expect(await page.locator(".book-cover-section").boundingBox()).toEqual(
        previewBounds,
      );
      await expect(thumbnail).toBeHidden();
      finishBook();
      await expect(
        page.getByRole("heading", { name: "Refreshed book" }),
      ).toBeVisible();
      await expect(cover).toBeVisible();
      await expect(thumbnail).toBeHidden();
      expect(await page.locator(".book-cover-section").boundingBox()).toEqual(
        previewBounds,
      );
    } finally {
      finishBook();
      finishCover();
      finishEvents();
    }
  });
}

for (const mode of ["list", "grid"] as const) {
  test(`${mode}: return to the same pages and mobile scroll position`, async ({
    context,
    page,
  }) => {
    await authenticate(context);
    await mockLibrary(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    await expect(page.locator(".book-card")).toHaveCount(100);

    if (mode === "grid") {
      await page.getByRole("button", { name: "Shelf settings" }).click();
      await page.getByRole("menuitemradio", { name: "Grid view" }).click();
    }

    // The book at `index` in the shelf, found by its place: the grid doesn't render every book
    const bookAt = (index: number) =>
      mode === "grid"
        ? page.locator(`.grid-item[data-index="${index}"]`)
        : page.locator(".book-card").nth(index);
    await page.locator(".infinite-sentinel").scrollIntoViewIfNeeded();

    // Book 150 is on the second page. The grid renders only the books near the screen: scroll down from the top until
    // book 150 is among them
    if (mode === "grid") {
      await page.evaluate(() =>
        document.querySelector(".page-scroller")?.scrollTo(0, 0),
      );
      await expect(async () => {
        if ((await bookAt(149).count()) === 0) {
          await page.evaluate(() =>
            document.querySelector(".page-scroller")?.scrollBy(0, 1000),
          );
        }
        await expect(bookAt(149)).toBeAttached({ timeout: 200 });
      }).toPass();
    }

    const link = bookAt(149).locator(
      mode === "grid" ? ".grid-cover-link" : ".book-title-link",
    );
    await link.scrollIntoViewIfNeeded();
    // Getting close to the shelf's end can load another page
    await page.waitForLoadState("networkidle");
    // The page is as tall as the books loaded in it
    const heightBeforeLeaving = await pageScrollHeight(page);
    const scroll = await pageScrollTop(page);
    await link.click();

    await expect(
      page.getByRole("heading", { name: "Navigation book 150" }),
    ).toBeVisible();
    await expect.poll(() => pageScrollTop(page)).toBe(0);

    await page.getByRole("link", { name: "Back to shelf" }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect.poll(() => pageScrollHeight(page)).toBe(heightBeforeLeaving);
    await expect.poll(() => pageScrollTop(page)).toBe(scroll);

    // Browser Back/Forward restore the saved position
    await page.goForward();
    await expect(
      page.getByRole("heading", { name: "Navigation book 150" }),
    ).toBeVisible();
    await page.goBack();
    await expect.poll(() => pageScrollHeight(page)).toBe(heightBeforeLeaving);
    await expect.poll(() => pageScrollTop(page)).toBe(scroll);

    // Root and the To Read URL are aliases of the same tab, so they share its position
    await page.getByRole("link", { name: "Finished", exact: true }).click();
    await page.getByRole("link", { name: "To Read", exact: true }).click();
    await expect.poll(() => pageScrollHeight(page)).toBe(heightBeforeLeaving);
    await expect.poll(() => pageScrollTop(page)).toBe(scroll);
  });
}

test("custom shelves return after editing a book", async ({
  context,
  page,
}) => {
  await authenticate(context);
  await mockLibrary(page);
  await page.goto("/shelves/custom/999");
  await page
    .getByRole("link", { name: "Navigation book 005", exact: true })
    .click();
  await page.getByRole("button", { name: "Edit Book", exact: true }).click();
  await page.getByLabel("Title").fill("Navigation book 005 revised");
  await page.getByRole("button", { name: "Save Book", exact: true }).click();
  await page.getByRole("link", { name: "Back to shelf" }).click();
  await expect(page).toHaveURL(/\/shelves\/custom\/999$/);
  await expect(
    page.getByRole("link", {
      name: "Navigation book 005 revised",
      exact: true,
    }),
  ).toBeVisible();
});
