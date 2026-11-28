import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { enableAutoUnmount, flushPromises, mount } from "@vue/test-utils";
import { VueQueryPlugin } from "@tanstack/vue-query";
import EventTimeline from "./EventTimeline.vue";
import { getBookEvents } from "../../api/books";
import { BookEventType, ReadingDatePrecision } from "../../api/types";
import { queryClient } from "../../query/client";

enableAutoUnmount(afterEach);

vi.mock("../../api/books", () => ({
  getBookEvents: vi.fn(),
}));

async function mountTimeline() {
  const wrapper = mount(EventTimeline, {
    props: { bookId: 1 },
    global: { plugins: [[VueQueryPlugin, { queryClient }]] },
  });
  await flushPromises();
  return wrapper;
}

describe("EventTimeline", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    queryClient.clear();
  });

  it("dates reading events with the stated date and other events with when they were recorded", async () => {
    vi.mocked(getBookEvents).mockResolvedValue([
      {
        id: "a",
        occurred_at: "2026-11-28T20:15:00Z",
        import_id: null,
        event_type: BookEventType.ABANDONED_READING,
        reading_date: { value: "2026-04-01T00:00:00", precision: ReadingDatePrecision.MONTH },
      },
      {
        id: "n",
        occurred_at: "2026-11-28T20:15:00Z",
        import_id: null,
        event_type: BookEventType.NOTE_SET,
        note: "Too slow",
      },
    ]);

    const dates = (await mountTimeline()).findAll(".event-date").map((date) => date.text());

    expect(dates[0]).toBe(
      new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short" }).format(new Date(2026, 3, 1)),
    );
    expect(dates[1]).toContain(" at ");
  });
});
