import { apiClient } from "./client";
import type {
  Book,
  BookCreate,
  BookEvent,
  BookProgressUpdate,
  BookUpdate,
  GoogleBookResult,
  ImportRecord,
  ImportResult,
  PaginatedBooks,
  ReadingStateUpdate,
  Shelf,
  ShelfRef,
  ShelfReorderRequest,
} from "./types";
import { parseShelfRef } from "./types";

/** Loads one page of a shelf's books in shelf order. A `search` keeps only books whose title or author contains the search text. */
export async function getShelfBooks(shelf: ShelfRef, page = 1, pageSize = 20, search = ""): Promise<PaginatedBooks> {
  const response = await apiClient.get<PaginatedBooks>(`/shelves/${shelf}/books`, {
    // Axios leaves out undefined params: without a search, the URL has no q
    params: { page, page_size: pageSize, q: search || undefined },
  });
  return response.data;
}

export async function reorderShelfItem(shelf: ShelfRef, payload: ShelfReorderRequest): Promise<void> {
  await apiClient.post(`/shelves/${shelf}/items/reorder`, payload);
}

export async function getShelves(): Promise<Shelf[]> {
  const response = await apiClient.get<Shelf[]>("/shelves");
  return response.data.map((shelf) => ({ ...shelf, ref: parseShelfRef(shelf.ref) }));
}

export async function createShelf(name: string): Promise<Shelf> {
  const response = await apiClient.post<Shelf>("/shelves", { name });
  return response.data;
}

export async function renameShelf(shelf: ShelfRef, name: string): Promise<Shelf> {
  const response = await apiClient.patch<Shelf>(`/shelves/${parseShelfRef(shelf)}`, { name });
  return response.data;
}

export async function deleteShelf(shelf: ShelfRef): Promise<void> {
  await apiClient.delete(`/shelves/${parseShelfRef(shelf)}`);
}

export async function getBookShelves(bookId: number): Promise<Shelf[]> {
  const response = await apiClient.get<Shelf[]>(`/books/${bookId}/custom-shelves`);
  return response.data.map((shelf) => ({ ...shelf, ref: parseShelfRef(shelf.ref) }));
}

export async function addBookToShelf(shelf: ShelfRef, bookId: number): Promise<void> {
  await apiClient.post(`/shelves/${parseShelfRef(shelf)}/books`, { book_id: bookId });
}

export async function removeBookFromShelf(shelf: ShelfRef, bookId: number): Promise<void> {
  await apiClient.delete(`/shelves/${parseShelfRef(shelf)}/books/${bookId}`);
}

export async function getBook(id: number): Promise<Book> {
  const response = await apiClient.get<Book>(`/books/${id}`);
  return response.data;
}

export async function createBook(book: BookCreate): Promise<Book> {
  const response = await apiClient.post<Book>("/books", book);
  return response.data;
}

export async function updateBook(id: number, book: BookUpdate): Promise<Book> {
  const response = await apiClient.put<Book>(`/books/${id}`, book);
  return response.data;
}

export async function deleteBook(id: number): Promise<void> {
  await apiClient.delete(`/books/${id}`);
}

export async function deleteAllBooks(): Promise<void> {
  await apiClient.delete("/books");
}

export async function setReadingState(bookId: number, data: ReadingStateUpdate): Promise<Book> {
  const response = await apiClient.put<Book>(`/books/${bookId}/reading-state`, data);
  return response.data;
}

export async function setNotes(bookId: number, notes: string): Promise<Book> {
  const response = await apiClient.put<Book>(`/books/${bookId}/notes`, { notes });
  return response.data;
}

export async function setRating(bookId: number, rating: number): Promise<Book> {
  const response = await apiClient.put<Book>(`/books/${bookId}/rating`, { rating });
  return response.data;
}

export async function clearRating(bookId: number): Promise<void> {
  await apiClient.delete(`/books/${bookId}/rating`);
}

export async function searchGoogleBooks(query: string): Promise<GoogleBookResult[]> {
  const response = await apiClient.get<GoogleBookResult[]>("/books/search", {
    params: { q: query },
  });
  return response.data;
}

export async function getBookEvents(bookId: number): Promise<BookEvent[]> {
  const response = await apiClient.get<BookEvent[]>(`/books/${bookId}/events`);
  return response.data;
}

export async function addBookProgress(bookId: number, data: BookProgressUpdate): Promise<Book> {
  const response = await apiClient.post<Book>(`/books/${bookId}/progress`, data);
  return response.data;
}

export async function importReadingList(file: File): Promise<ImportResult> {
  const formData = new FormData();
  formData.append("file", file);
  const response = await apiClient.post<ImportResult>("/import/reading-list", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return response.data;
}

export async function getImports(): Promise<ImportRecord[]> {
  const response = await apiClient.get<ImportRecord[]>("/imports");
  return response.data;
}
