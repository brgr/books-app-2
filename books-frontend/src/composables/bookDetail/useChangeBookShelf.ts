import { useMutation } from "@tanstack/vue-query";
import { setReadingState } from "../../api/books";
import { ReadingDatePrecision, type ReadingDateValue, type ReadingShelf } from "../../api/types";
import { invalidateAfter } from "../../query/invalidate";
import { localDayValue } from "../../utils/date";
import { useSetBook } from "../useBook";

type ShelfChange = { bookId: number; shelf: ReadingShelf; readingDate?: ReadingDateValue };

export function useChangeBookShelf() {
  const setBook = useSetBook();

  return useMutation({
    mutationFn: ({ bookId, shelf, readingDate }: ShelfChange) =>
      setReadingState(bookId, {
        state: shelf,
        // Pause, resume, abandon and one-click changes are dated today, always as an exact day.
        // In the future, we can allow the user to specify a date for these changes, but for now, we default to today.
        reading_date: readingDate ?? { value: localDayValue(new Date()), precision: ReadingDatePrecision.DAY },
      }),
    onSuccess: async (book, { bookId }) => {
      await setBook(bookId, book);
      await invalidateAfter.shelfChanged(bookId);
    },
    onError: (err) => {
      console.error("Failed to update shelf:", err);
      alert("Failed to update shelf");
    },
  });
}
