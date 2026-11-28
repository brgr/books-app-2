"""Reading dates to send with reading-state changes in tests."""

from datetime import UTC, datetime

TODAY = {"value": datetime.now(UTC).isoformat(), "precision": "day"}
