import os
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

# Database URL from environment or default
SQLALCHEMY_DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./books.db")

# Create engine
engine = create_engine(
    SQLALCHEMY_DATABASE_URL,
    connect_args={"check_same_thread": False},  # Needed for SQLite
)


def _casefold(value: str | None) -> str | None:
    """Python's ``str.casefold`` as an SQL function, for comparing text regardless of case.

    Casefolding is a stronger form of lowercasing meant for such comparisons: it also
    turns "ß" into "ss", and "Straße" and "STRASSE" both become "strasse". SQLite's own
    ``lower()`` only lowercases A to Z and leaves "Über" unchanged.
    """
    # SQL NULL, such as a missing author, arrives as None
    return value.casefold() if value is not None else None


def configure_sqlite_connection(dbapi_connection) -> None:
    """Set up a new SQLite connection: foreign key enforcement and a casefold function."""
    cursor = dbapi_connection.cursor()
    # SQLite ignores foreign keys, and with them ondelete="CASCADE", unless this is on
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()
    dbapi_connection.create_function("casefold", 1, _casefold, deterministic=True)


if SQLALCHEMY_DATABASE_URL.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _configure_sqlite_connection(dbapi_connection, _connection_record):
        configure_sqlite_connection(dbapi_connection)


# Create SessionLocal class
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


# Dependency to get database session
def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
