import { type APIRequestContext, request } from "@playwright/test";
import { BACKEND_URL } from "./config";
import { login } from "./auth";

/** A reading shelf a library book can be moved to via the API. */
export type ReadingShelf =
  "want_to_read" | "started" | "finished" | "abandoned";

// The dev user's token is stable for the whole run, so get it once and
// share it across the seeding calls.
let tokenPromise: Promise<string> | undefined;

async function backendClient(): Promise<APIRequestContext> {
  const token = await (tokenPromise ??= login());
  return request.newContext({
    baseURL: BACKEND_URL,
    extraHTTPHeaders: { Authorization: `Bearer ${token}` },
  });
}

/**
 * Create a book and add it to the seeded user's library via the real API, returning its id.
 *
 * Mirrors the app's "add book": the new book is appended to the END of the "To Read" list.
 */
export async function createLibraryBook(
  title: string,
  author: string,
): Promise<number> {
  const api = await backendClient();

  try {
    const response = await api.post("/api/books", { data: { title, author } });

    if (!response.ok()) {
      throw new Error(
        `Create book failed: ${response.status()} ${await response.text()}`,
      );
    }

    return (await response.json()).id;
  } finally {
    await api.dispose();
  }
}

/**
 * Move a library book to another reading state today (`PUT /books/:id/reading-state`).
 */
export async function setReadingState(
  bookId: number,
  state: ReadingShelf,
): Promise<void> {
  const api = await backendClient();

  try {
    const response = await api.put(`/api/books/${bookId}/reading-state`, {
      data: {
        state,
        reading_date: { value: new Date().toISOString(), precision: "day" },
      },
    });

    if (!response.ok()) {
      throw new Error(
        `Set reading state failed: ${response.status()} ${await response.text()}`,
      );
    }
  } finally {
    await api.dispose();
  }
}
