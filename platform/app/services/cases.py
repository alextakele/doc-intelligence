"""Case service: create, read and list review cases within one tenant."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import func, insert, select, update
from sqlalchemy.engine import Connection

from app.db import table
from app.services import audit


def _reference(conn: Connection, organization_id: str) -> str:
    """Human-facing case reference, unique per organization."""
    cases = table("review_cases")
    year = datetime.now(timezone.utc).year
    n = conn.execute(
        select(func.count()).select_from(cases).where(
            cases.c.organization_id == organization_id
        )
    ).scalar_one()
    return f"CASE-{year}-{n + 1:04d}"


def create_case(
    conn: Connection,
    *,
    organization_id: str,
    user_id: str,
    subject_name: Optional[str],
    template_id: Optional[str] = None,
) -> dict[str, Any]:
    cases = table("review_cases")
    reference = _reference(conn, organization_id)
    row = conn.execute(
        insert(cases)
        .values(
            organization_id=organization_id,
            reference=reference,
            subject_name=subject_name,
            template_id=template_id,
            created_by=user_id,
            status="open",
        )
        .returning(*cases.c)
    ).mappings().one()

    audit.record(
        conn,
        organization_id=organization_id,
        user_id=user_id,
        action="case.created",
        entity_type="review_case",
        entity_id=str(row["id"]),
        after={"reference": reference, "status": "open"},
    )
    return dict(row)


def get_case(
    conn: Connection, *, organization_id: str, case_id: str
) -> Optional[dict[str, Any]]:
    """Scoped by tenant: another organization's case reads as absent."""
    cases = table("review_cases")
    row = conn.execute(
        select(cases).where(
            cases.c.id == case_id,
            cases.c.organization_id == organization_id,
        )
    ).mappings().first()
    return dict(row) if row else None


def list_cases(
    conn: Connection,
    *,
    organization_id: str,
    limit: int = 50,
    offset: int = 0,
) -> list[dict[str, Any]]:
    cases = table("review_cases")
    rows = conn.execute(
        select(cases)
        .where(cases.c.organization_id == organization_id)
        .order_by(cases.c.created_at.desc())
        .limit(min(limit, 200))
        .offset(offset)
    ).mappings().all()
    return [dict(r) for r in rows]


def set_status(
    conn: Connection,
    *,
    organization_id: str,
    case_id: str,
    status: str,
    user_id: str,
) -> None:
    cases = table("review_cases")
    before = conn.execute(
        select(cases.c.status).where(
            cases.c.id == case_id, cases.c.organization_id == organization_id
        )
    ).scalar_one_or_none()
    if before is None or before == status:
        return

    conn.execute(
        update(cases)
        .where(cases.c.id == case_id, cases.c.organization_id == organization_id)
        .values(status=status, updated_at=datetime.now(timezone.utc))
    )
    audit.record(
        conn,
        organization_id=organization_id,
        user_id=user_id,
        action="case.status_changed",
        entity_type="review_case",
        entity_id=case_id,
        before={"status": before},
        after={"status": status},
    )
