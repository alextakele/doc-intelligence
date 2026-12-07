"""Case service: create, read and list review cases within one tenant."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import func, insert, select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.engine import Connection

from app.db import table
from app.services import audit
from app.templates.schema import CaseTemplate


def ensure_template(
    conn: Connection, *, organization_id: str, template: CaseTemplate
) -> str:
    """Register a shipped template for an organization and return its ID."""
    templates = table("case_templates")
    existing = conn.execute(
        select(templates.c.id).where(
            templates.c.organization_id == organization_id,
            templates.c.template_key == template.id,
            templates.c.version == template.version,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return str(existing)
    conn.execute(
        pg_insert(templates)
        .values(
            organization_id=organization_id,
            template_key=template.id,
            version=template.version,
            name=template.name,
            definition=template.model_dump(mode="json"),
            is_active=True,
        )
        .on_conflict_do_nothing(
            index_elements=[templates.c.organization_id, templates.c.template_key, templates.c.version]
        )
    )
    row = conn.execute(
        select(templates.c.id).where(
            templates.c.organization_id == organization_id,
            templates.c.template_key == template.id,
            templates.c.version == template.version,
            templates.c.is_active.is_(True),
        )
    ).scalar_one()
    return str(row)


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
        after={"reference": reference, "status": "open", "template_id": template_id},
    )
    return dict(row)


def get_case(
    conn: Connection, *, organization_id: str, case_id: str
) -> Optional[dict[str, Any]]:
    """Scoped by tenant: another organization's case reads as absent."""
    cases = table("review_cases")
    templates = table("case_templates")
    row = conn.execute(
        select(
            cases,
            templates.c.template_key,
            templates.c.version.label("template_version"),
            templates.c.definition.label("template_definition"),
        )
        .select_from(cases.outerjoin(templates, cases.c.template_id == templates.c.id))
        .where(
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
    """
    Cases newest first, each with the counts a queue needs: documents on
    file, findings still open, and open findings at high severity. Counted
    in SQL so a 200-case list is one query, not 400.
    """
    cases = table("review_cases")
    templates = table("case_templates")
    docs = table("case_documents")
    findings = table("findings")

    doc_count = (
        select(func.count())
        .select_from(docs)
        .where(docs.c.case_id == cases.c.id)
        .correlate(cases)
        .scalar_subquery()
    )
    open_count = (
        select(func.count())
        .select_from(findings)
        .where(findings.c.case_id == cases.c.id, findings.c.review_status == "open")
        .correlate(cases)
        .scalar_subquery()
    )
    high_open_count = (
        select(func.count())
        .select_from(findings)
        .where(
            findings.c.case_id == cases.c.id,
            findings.c.review_status == "open",
            findings.c.severity == "high",
        )
        .correlate(cases)
        .scalar_subquery()
    )

    rows = conn.execute(
        select(
            cases,
            templates.c.template_key,
            templates.c.version.label("template_version"),
            templates.c.definition.label("template_definition"),
            doc_count.label("document_count"),
            open_count.label("open_findings"),
            high_open_count.label("high_open_findings"),
        )
        .select_from(cases.outerjoin(templates, cases.c.template_id == templates.c.id))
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
