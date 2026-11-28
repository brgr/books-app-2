"""backfill reading dates for pause resume and abandon

Revision ID: 705e1f08f25b
Revises: 4722196e8bda
Create Date: 2026-11-28 22:56:05.029374

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "705e1f08f25b"
down_revision: str | None = "4722196e8bda"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Date existing pause, resume and abandon events with the day they happened."""
    op.execute(
        "INSERT INTO book_event_reading_dates (event_id, value, precision) "
        "SELECT be.id, be.occurred_at, 'DAY' "
        "FROM book_events be "
        "JOIN book_event_types bet ON bet.id = be.event_type_id "
        "LEFT JOIN book_event_reading_dates berd ON berd.event_id = be.id "
        "WHERE bet.code IN ('paused_reading', 'resumed_reading', 'abandoned_reading') "
        "AND berd.event_id IS NULL"
    )


def downgrade() -> None:
    """Remove the reading dates of pause, resume and abandon events."""
    op.execute(
        "DELETE FROM book_event_reading_dates WHERE event_id IN ("
        "SELECT be.id FROM book_events be "
        "JOIN book_event_types bet ON bet.id = be.event_type_id "
        "WHERE bet.code IN ('paused_reading', 'resumed_reading', 'abandoned_reading'))"
    )
