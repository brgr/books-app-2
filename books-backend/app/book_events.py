"""Event helper functions for book event sourcing (initial three-event slice)."""

from datetime import UTC, datetime

from sqlalchemy.orm import Session, joinedload

from app.models import (
    Book,
    BookEvent,
    BookEventCode,
    BookEventCover,
    BookEventImportSource,
    BookEventNote,
    BookEventProgress,
    BookEventRating,
    BookEventReadingDate,
    BookEventType,
    ReadingDate,
    ReadingShelf,
    Shelf,
    ShelfKind,
    ShelfPlacement,
)
from app.schemas import BookResponse
from app.shelves.shelves import place_on_shelf


def _get_event_type(session: Session, code: BookEventCode) -> BookEventType:
    # noinspection PyTypeChecker
    event_type: BookEventType | None = (
        session.query(BookEventType).filter(BookEventType.code == code.value).first()
    )
    if event_type is not None:
        return event_type
    raise ValueError(f"Event type '{code.value}' not seeded")


def _latest_event(
    session: Session, book_id: int, code: BookEventCode
) -> BookEvent | None:
    # noinspection PyTypeChecker
    return (
        session.query(BookEvent)
        .join(BookEventType, BookEvent.event_type_id == BookEventType.id)
        .filter(BookEvent.book_id == book_id, BookEventType.code == code.value)
        .order_by(BookEvent.occurred_at.desc(), BookEvent.id.desc())
        .first()
    )


def _latest_events(
    session: Session, book_ids: list[int], code: BookEventCode
) -> dict[int, BookEvent]:
    """Return each book's latest event of ``code``, by book ID, with its reading date loaded."""
    # noinspection PyTypeChecker
    events = (
        session.query(BookEvent)
        .join(BookEventType, BookEvent.event_type_id == BookEventType.id)
        .filter(BookEvent.book_id.in_(book_ids), BookEventType.code == code.value)
        .options(joinedload(BookEvent.reading_date_entry))
        .order_by(BookEvent.occurred_at.desc(), BookEvent.id.desc())
        .all()
    )

    latest: dict[int, BookEvent] = {}
    for event in events:
        latest.setdefault(event.book_id, event)

    return latest


def _is_after(candidate: BookEvent, other: BookEvent | None) -> bool:
    if other is None:
        return True
    if candidate.occurred_at > other.occurred_at:
        return True
    if candidate.occurred_at < other.occurred_at:
        return False
    return str(candidate.id) > str(other.id)


def record_added_to_library(
    session: Session,
    book_id: int,
    occurred_at: datetime | None = None,
    import_id: int | None = None,
) -> BookEvent:
    """Append the first add event and put the book on the want-to-read shelf.

    Raises ValueError if an add event already exists for this book.
    """
    existing_add = _latest_event(session, book_id, BookEventCode.ADDED_TO_LIBRARY)
    if existing_add:
        raise ValueError("Book already added to library")

    _ensure_reading_placement(session, book_id)

    event_type = _get_event_type(session, BookEventCode.ADDED_TO_LIBRARY)
    event = BookEvent(
        book_id=book_id,
        event_type_id=event_type.id,
        occurred_at=occurred_at or datetime.now(UTC),
    )
    session.add(event)
    session.flush()

    if import_id is not None:
        session.add(BookEventImportSource(event_id=event.id, import_id=import_id))
        session.flush()

    return event


def _ensure_reading_placement(session: Session, book_id: int) -> None:
    """Put the book on the want-to-read shelf unless it is on a reading shelf."""
    has_reading_placement = (
        session.query(ShelfPlacement)
        .join(Shelf)
        .filter(ShelfPlacement.book_id == book_id, Shelf.kind == ShelfKind.READING)
        .first()
    )
    if has_reading_placement is not None:
        return

    book = session.get_one(Book, book_id)
    wanted = (
        session.query(Shelf)
        .filter_by(
            user_id=book.user_id,
            kind=ShelfKind.READING,
            name=ReadingShelf.WANT_TO_READ.value,
        )
        .one()
    )
    place_on_shelf(session, wanted, book, at_top=True)


def ensure_added_event(
    session: Session,
    book_id: int,
    import_id: int | None = None,
) -> None:
    """Guarantee the book's add event and reading placement exist."""
    if _latest_event(session, book_id, BookEventCode.ADDED_TO_LIBRARY):
        _ensure_reading_placement(session, book_id)
    else:
        record_added_to_library(session, book_id, import_id=import_id)


def record_started_reading(
    session: Session,
    book_id: int,
    reading_date: ReadingDate,
) -> BookEvent:
    """Add a start event with the user's stated reading date.

    The event timestamp records when this state change is made; ``reading_date``
    records when the user says reading began. Requires that the book was added
    and is not already in an open reading cycle.
    """
    add_event = _latest_event(session, book_id, BookEventCode.ADDED_TO_LIBRARY)
    if not add_event:
        raise ValueError("Cannot start reading before adding to library")

    latest_start = _latest_event(session, book_id, BookEventCode.STARTED_READING)
    latest_finish = _latest_event(session, book_id, BookEventCode.FINISHED_READING)
    latest_abandoned = _latest_event(session, book_id, BookEventCode.ABANDONED_READING)
    latest_terminal = latest_finish
    if latest_abandoned and (
        latest_terminal is None or _is_after(latest_abandoned, latest_terminal)
    ):
        latest_terminal = latest_abandoned

    # Validate against the event stream rather than the reading placement: an
    # import constructs its historical events before projecting that placement.
    if latest_start and not (
        latest_terminal and _is_after(latest_terminal, latest_start)
    ):
        raise ValueError(
            "Cannot start reading while a reading cycle is already in progress"
        )

    event_type = _get_event_type(session, BookEventCode.STARTED_READING)
    event = BookEvent(
        book_id=book_id,
        event_type_id=event_type.id,
        occurred_at=datetime.now(UTC),
    )
    session.add(event)
    session.flush()

    book_event_reading_date = BookEventReadingDate(
        event_id=event.id, value=reading_date.value, precision=reading_date.precision
    )
    session.add(book_event_reading_date)
    session.flush()

    return event


def record_finished_reading(
    session: Session,
    book_id: int,
    reading_date: ReadingDate,
) -> BookEvent:
    """Add a finish event with the user's stated reading date."""
    add_event = _latest_event(session, book_id, BookEventCode.ADDED_TO_LIBRARY)
    if not add_event:
        raise ValueError("Cannot finish reading before adding to library")

    latest_start = _latest_event(session, book_id, BookEventCode.STARTED_READING)
    latest_finish = _latest_event(session, book_id, BookEventCode.FINISHED_READING)

    # Validate against the event stream rather than the reading placement: an
    # import constructs its historical events before projecting that placement.
    if not latest_start:
        raise ValueError("Cannot finish reading before starting")
    if latest_finish and _is_after(latest_finish, latest_start):
        raise ValueError("Cannot finish reading twice without a new start")

    event_type = _get_event_type(session, BookEventCode.FINISHED_READING)
    event = BookEvent(
        book_id=book_id,
        event_type_id=event_type.id,
        occurred_at=datetime.now(UTC),
    )
    session.add(event)
    session.flush()
    session.add(
        BookEventReadingDate(
            event_id=event.id,
            value=reading_date.value,
            precision=reading_date.precision,
        )
    )
    session.flush()

    return event


def record_reading_event(
    session: Session,
    book_id: int,
    code: BookEventCode,
    reading_date: ReadingDate,
) -> BookEvent:
    """Append a pause, resume or abandon event with the user's stated reading date."""
    if code not in {
        BookEventCode.PAUSED_READING,
        BookEventCode.RESUMED_READING,
        BookEventCode.ABANDONED_READING,
    }:
        raise ValueError("Not a reading-state event")

    if not _latest_event(session, book_id, BookEventCode.ADDED_TO_LIBRARY):
        raise ValueError("Cannot change reading state before adding to library")

    event = BookEvent(
        book_id=book_id,
        event_type_id=_get_event_type(session, code).id,
        occurred_at=datetime.now(UTC),
    )
    session.add(event)
    session.flush()
    session.add(
        BookEventReadingDate(
            event_id=event.id,
            value=reading_date.value,
            precision=reading_date.precision,
        )
    )
    session.flush()

    return event


def record_note_event(
    session: Session,
    book_id: int,
    code: BookEventCode,
    note: str | None,
    occurred_at: datetime | None = None,
) -> BookEvent:
    """Append a note event for the book."""
    event_type = _get_event_type(session, code)
    event = BookEvent(
        book_id=book_id,
        event_type_id=event_type.id,
        occurred_at=occurred_at or datetime.now(UTC),
    )
    session.add(event)
    session.flush()
    session.add(BookEventNote(event_id=event.id, note=note))
    session.flush()
    return event


def record_rating_event(
    session: Session,
    book_id: int,
    rating: float | None,
    occurred_at: datetime | None = None,
    import_id: int | None = None,
) -> BookEvent:
    """Add a rating event; a null rating represents an explicit removal of the rating."""
    event = BookEvent(
        book_id=book_id,
        event_type_id=_get_event_type(session, BookEventCode.RATING_SET).id,
        occurred_at=occurred_at or datetime.now(UTC),
    )

    session.add(event)
    session.flush()
    session.add(BookEventRating(event_id=event.id, rating=rating))

    if import_id is not None:
        session.add(BookEventImportSource(event_id=event.id, import_id=import_id))

    session.flush()

    return event


def record_progress_event(
    session: Session,
    book_id: int,
    page: int | None = None,
    percent: float | None = None,
    occurred_at: datetime | None = None,
) -> BookEvent:
    """Append a progress event for the book.

    Progress must be expressed as exactly one of page or percent.
    """
    if (page is None) == (percent is None):
        raise ValueError("Progress event requires exactly one of page or percent")

    event_type = _get_event_type(session, BookEventCode.PROGRESS_SET)
    event = BookEvent(
        book_id=book_id,
        event_type_id=event_type.id,
        occurred_at=occurred_at or datetime.now(UTC),
    )
    session.add(event)
    session.flush()
    session.add(BookEventProgress(event_id=event.id, page=page, percent=percent))
    session.flush()
    return event


def apply_progress_event(
    session: Session,
    book: Book,
    page: int | None = None,
    percent: float | None = None,
    max_page: int | None = None,
) -> Book:
    """Record a progress event and update the book's current position.

    ``page`` is clamped to ``max_page`` (the book's length) when provided.
    Commits and returns the refreshed book.
    """
    if page is not None and max_page is not None and page > max_page:
        page = max_page

    record_progress_event(session, book_id=book.id, page=page, percent=percent)
    book.current_page = page
    book.current_percent = percent

    session.commit()
    session.refresh(book)

    return book


def record_cover_changed(
    session: Session,
    book_id: int,
    old_cover_image_url: str | None,
    new_cover_image_url: str | None,
    old_cover_thumbnail_url: str | None,
    new_cover_thumbnail_url: str | None,
    occurred_at: datetime | None = None,
) -> BookEvent:
    """Append a cover-changed event to the user's reading timeline.

    Caller must check the cover URL actually changed before calling.
    """
    event_type = _get_event_type(session, BookEventCode.COVER_CHANGED)
    event = BookEvent(
        book_id=book_id,
        event_type_id=event_type.id,
        occurred_at=occurred_at or datetime.now(UTC),
    )
    session.add(event)
    session.flush()
    session.add(
        BookEventCover(
            event_id=event.id,
            old_cover_image_url=old_cover_image_url,
            new_cover_image_url=new_cover_image_url,
            old_cover_thumbnail_url=old_cover_thumbnail_url,
            new_cover_thumbnail_url=new_cover_thumbnail_url,
        )
    )
    session.flush()
    return event


def derive_reading_date_values(
    session: Session, book_id: int
) -> tuple[ReadingDate | None, ReadingDate | None]:
    """Derive precise or partial reading dates."""
    return derive_reading_date_values_for_books(session, [book_id])[book_id]


def derive_reading_date_values_for_books(
    session: Session, book_ids: list[int]
) -> dict[int, tuple[ReadingDate | None, ReadingDate | None]]:
    """Derive the reading dates of several books, by book ID."""
    latest_starts = _latest_events(session, book_ids, BookEventCode.STARTED_READING)
    latest_finishes = _latest_events(session, book_ids, BookEventCode.FINISHED_READING)

    dates = {}
    for book_id in book_ids:
        latest_start = latest_starts.get(book_id)
        latest_finish = latest_finishes.get(book_id)

        started_at = _reading_date_for_event(latest_start)
        finished_at = (
            _reading_date_for_event(latest_finish)
            if latest_finish and _is_after(latest_finish, latest_start)
            else None
        )
        dates[book_id] = (started_at, finished_at)

    return dates


def _reading_date_for_event(event: BookEvent | None) -> ReadingDate | None:
    """Return a reading event's required date payload."""
    if event is None:
        return None

    reading_date_entry = event.reading_date_entry

    if reading_date_entry is None:
        raise RuntimeError(f"Reading event '{event.id}' has no reading-date payload")

    return ReadingDate(reading_date_entry.value, reading_date_entry.precision)


def current_reading_shelf(session: Session, book_id: int) -> ReadingShelf:
    """Read the current state from the book's sole reading-shelf placement."""
    placement = (
        session.query(ShelfPlacement)
        .join(Shelf)
        .filter(
            ShelfPlacement.book_id == book_id,
            Shelf.kind == ShelfKind.READING,
        )
        .one()
    )

    return ReadingShelf(placement.shelf.name)


def current_reading_shelves(
    session: Session, book_ids: list[int]
) -> dict[int, ReadingShelf]:
    """Read the current state of several books from their reading-shelf placements, by book ID."""
    rows = (
        session.query(ShelfPlacement.book_id, Shelf.name)
        .join(Shelf)
        .filter(
            ShelfPlacement.book_id.in_(book_ids),
            Shelf.kind == ShelfKind.READING,
        )
        .all()
    )

    return {book_id: ReadingShelf(name) for book_id, name in rows}


def move_reading_shelf_placement(
    session: Session, book: Book, state: ReadingShelf
) -> None:
    """Move a book's sole reading placement to ``state`` without touching custom ones."""
    current = (
        session.query(ShelfPlacement)
        .join(Shelf)
        .filter(
            ShelfPlacement.book_id == book.id,
            Shelf.kind == ShelfKind.READING,
        )
        .one_or_none()
    )
    if current is not None and current.shelf.name == state.value:
        return

    if current is not None:
        session.delete(current)
        session.flush()

    shelf = (
        session.query(Shelf)
        .filter_by(user_id=book.user_id, kind=ShelfKind.READING, name=state.value)
        .one()
    )

    place_on_shelf(session, shelf, book)


def project_reading_progress(session: Session, book: Book) -> Book:
    """Project the current reading state from the event stream onto the book's progress columns.

    Reading dates are not stored. This only sets the persisted progress columns
    (current page/percent).
    """
    latest_start = _latest_event(session, book.id, BookEventCode.STARTED_READING)
    latest_progress = _latest_event(session, book.id, BookEventCode.PROGRESS_SET)

    if latest_progress and (
        latest_start is None or _is_after(latest_progress, latest_start)
    ):
        progress_entry = (
            session.query(BookEventProgress)
            .filter(BookEventProgress.event_id == latest_progress.id)
            .first()
        )
        book.current_page = progress_entry.page if progress_entry else None
        book.current_percent = progress_entry.percent if progress_entry else None
    elif latest_start:
        # A new reading cycle begins at zero until progress is recorded.
        page_count_known = book.page_count is not None
        book.current_page = 0 if page_count_known else None
        book.current_percent = None if page_count_known else 0
    else:
        book.current_page = None
        book.current_percent = None

    return book


def build_book_response(session: Session, book: Book) -> BookResponse:
    """Assemble the response DTO for a book (see ``build_book_responses``)."""
    return build_book_responses(session, [book])[0]


def build_book_responses(session: Session, books: list[Book]) -> list[BookResponse]:
    """Assemble the response DTOs for several books, in the same order.

    Combines the persisted snapshot columns with the event-derived reading
    dates. This is the single seam that produces the read model; the ORM
    ``Book`` itself carries no date attributes.
    """
    book_ids = [book.id for book in books]
    reading_dates = derive_reading_date_values_for_books(session, book_ids)
    reading_shelves = current_reading_shelves(session, book_ids)

    responses = []
    for book in books:
        started_at, finished_at = reading_dates[book.id]
        shelf = reading_shelves[book.id]
        if (
            shelf == ReadingShelf.STARTED
            and book.current_page is None
            and book.current_percent is None
        ):
            # Previously, progress could be None to mean no progress yet.
            # That now means page 0 or 0%.
            # For older books that still have None, we just project the reading progress here from the book events.
            project_reading_progress(session, book)

        responses.append(BookResponse.from_book(book, shelf, started_at, finished_at))

    return responses
