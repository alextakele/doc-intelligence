"""Database access.

Thin SQLAlchemy Core layer over the existing PostgreSQL schema. The tables
were created by `database/migrations/001_review_platform.sql`; this module
reflects them rather than redefining them, so the SQL file stays the single
source of truth for the schema and the two cannot drift.
"""

from __future__ import annotations

from contextlib import contextmanager
from typing import Iterator

from sqlalchemy import MetaData, Table, create_engine
from sqlalchemy.engine import Connection, Engine

from app.config import settings

_engine: Engine | None = None
_metadata: MetaData | None = None

#: Tables this service touches. Reflected on first use.
TABLES = (
    "organizations",
    "organization_members",
    "case_templates",
    "review_cases",
    "case_documents",
    "case_document_versions",
    "processing_runs",
    "extracted_fields",
    "findings",
    "reviewer_decisions",
    "correction_requests",
    "reports",
    "audit_logs",
    "users",
)


def get_engine() -> Engine:
    global _engine
    if _engine is None:
        _engine = create_engine(
            settings.SQLALCHEMY_URL,
            pool_pre_ping=True,
            future=True,
        )
    return _engine


def get_metadata() -> MetaData:
    global _metadata
    if _metadata is None:
        md = MetaData()
        md.reflect(bind=get_engine(), only=list(TABLES))
        _metadata = md
    return _metadata


def table(name: str) -> Table:
    return get_metadata().tables[name]


@contextmanager
def transaction() -> Iterator[Connection]:
    """A unit of work. Commits on success, rolls back on any exception."""
    with get_engine().begin() as conn:
        yield conn


@contextmanager
def read_connection() -> Iterator[Connection]:
    with get_engine().connect() as conn:
        yield conn
