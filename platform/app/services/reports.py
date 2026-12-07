"""
Versioned, immutable case reports.

A report is a snapshot of a case at the moment a reviewer generates it: the
documents (by version and content hash), every finding with the rule and
template version that produced it, its current review status, and the full
decision history. Generating again writes version N+1 and never touches
version N, so what was handed to a customer can always be reproduced.

The content records *which* versions produced it rather than re-running
anything: a report is evidence of what was reviewed, not a new review.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import func, insert, select
from sqlalchemy.engine import Connection

from app.db import table
from app.services import audit

REPORT_SCHEMA_VERSION = 1


def _iso(value: Any) -> Any:
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def _snapshot(conn: Connection, *, organization_id: str, case_id: str) -> dict[str, Any]:
    cases = table("review_cases")
    templates = table("case_templates")
    docs = table("case_documents")
    versions = table("case_document_versions")
    findings = table("findings")
    decisions = table("reviewer_decisions")
    runs = table("processing_runs")

    case = conn.execute(
        select(
            cases,
            templates.c.template_key,
            templates.c.version.label("template_version"),
        )
        .select_from(cases.outerjoin(templates, cases.c.template_id == templates.c.id))
        .where(
            cases.c.id == case_id, cases.c.organization_id == organization_id
        )
    ).mappings().one()

    document_rows = conn.execute(
        select(
            docs.c.id,
            docs.c.document_type,
            docs.c.display_name,
            docs.c.current_version,
            versions.c.id.label("version_id"),
            versions.c.content_hash,
            versions.c.detected_mime,
            versions.c.file_size,
            versions.c.page_count,
            versions.c.created_at,
        )
        .select_from(
            docs.join(
                versions,
                (versions.c.document_id == docs.c.id)
                & (versions.c.version_number == docs.c.current_version),
            )
        )
        .where(docs.c.case_id == case_id, docs.c.organization_id == organization_id)
        .order_by(docs.c.created_at)
    ).mappings().all()

    finding_rows = conn.execute(
        select(findings)
        .where(findings.c.case_id == case_id, findings.c.organization_id == organization_id)
        .order_by(findings.c.created_at)
    ).mappings().all()

    finding_ids = [r["id"] for r in finding_rows]
    decision_rows = []
    if finding_ids:
        decision_rows = conn.execute(
            select(decisions)
            .where(decisions.c.finding_id.in_(finding_ids))
            .order_by(decisions.c.created_at)
        ).mappings().all()
    history: dict[str, list[dict[str, Any]]] = {}
    for d in decision_rows:
        history.setdefault(str(d["finding_id"]), []).append(
            {
                "action": d["action"],
                "reason": d["reason"],
                "previous_status": d["previous_status"],
                "reviewer_id": str(d["reviewer_id"]),
                "created_at": _iso(d["created_at"]),
            }
        )

    last_run = conn.execute(
        select(runs)
        .where(runs.c.case_id == case_id, runs.c.organization_id == organization_id)
        .order_by(runs.c.created_at.desc())
        .limit(1)
    ).mappings().first()

    severity_rank = {"high": 0, "medium": 1, "low": 2, "info": 3}
    ordered = sorted(finding_rows, key=lambda r: severity_rank.get(r["severity"], 9))

    status_counts: dict[str, int] = {}
    for r in finding_rows:
        status_counts[r["review_status"]] = status_counts.get(r["review_status"], 0) + 1

    return {
        "schema_version": REPORT_SCHEMA_VERSION,
        "case": {
            "id": str(case["id"]),
            "reference": case["reference"],
            "subject_name": case.get("subject_name"),
            "status": case["status"],
            "created_at": _iso(case["created_at"]),
            "template_id": str(case["template_id"]) if case.get("template_id") else None,
            "template_key": case.get("template_key"),
            "template_version": case.get("template_version"),
        },
        "engine": (
            {
                "run_id": str(last_run["id"]),
                "name": last_run["engine"],
                "version": last_run["engine_version"],
                "template_key": last_run["template_key"],
                "template_version": last_run["template_version"],
                "state": last_run["state"],
                "finished_at": _iso(last_run["finished_at"]),
            }
            if last_run
            else None
        ),
        "documents": [
            {
                "document_id": str(d["id"]),
                "document_type": d["document_type"],
                "display_name": d["display_name"],
                "version": d["current_version"],
                "version_id": str(d["version_id"]),
                "content_hash": d["content_hash"],
                "detected_mime": d["detected_mime"],
                "file_size": d["file_size"],
                "page_count": d["page_count"],
                "uploaded_at": _iso(d["created_at"]),
            }
            for d in document_rows
        ],
        "findings": [
            {
                "id": str(f["id"]),
                "rule": {"id": f["rule_id"], "version": f["rule_version"]},
                "template": {"key": f["template_key"], "version": f["template_version"]},
                "severity": f["severity"],
                "origin": f["origin"],
                "summary": f["summary"],
                "explanation": f["explanation"],
                "suggested_action": f["suggested_action"],
                "evidence": f["evidence"],
                "review_status": f["review_status"],
                "decisions": history.get(str(f["id"]), []),
            }
            for f in ordered
        ],
        "summary": {
            "documents": len(document_rows),
            "findings_total": len(finding_rows),
            "findings_by_status": status_counts,
            "open_high_severity": sum(
                1 for f in finding_rows
                if f["severity"] == "high" and f["review_status"] == "open"
            ),
        },
        # Findings are observations. The report says so in its own body so
        # the statement travels with the document, not just the UI.
        "notice": (
            "Findings are automated observations for a human reviewer and are "
            "not decisions, authentications, or legal advice. Review statuses "
            "record what a named reviewer decided."
        ),
    }


def generate(
    conn: Connection, *, organization_id: str, case_id: str, user_id: str
) -> dict[str, Any]:
    reports = table("reports")
    content = _snapshot(conn, organization_id=organization_id, case_id=case_id)

    current = conn.execute(
        select(func.max(reports.c.version)).where(reports.c.case_id == case_id)
    ).scalar()
    version = int(current or 0) + 1
    content["report"] = {
        "version": version,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "generated_by": user_id,
    }

    row = conn.execute(
        insert(reports)
        .values(
            organization_id=organization_id,
            case_id=case_id,
            version=version,
            generated_by=user_id,
            content=content,
        )
        .returning(reports.c.id, reports.c.version, reports.c.created_at)
    ).mappings().one()

    audit.record(
        conn,
        organization_id=organization_id,
        user_id=user_id,
        action="report.generated",
        entity_type="report",
        entity_id=str(row["id"]),
        after={
            "case_id": case_id,
            "version": version,
            "findings_total": content["summary"]["findings_total"],
        },
    )
    return {
        "id": str(row["id"]),
        "case_id": case_id,
        "version": row["version"],
        "created_at": row["created_at"],
        "content": content,
    }


def list_for_case(
    conn: Connection, *, organization_id: str, case_id: str
) -> list[dict[str, Any]]:
    reports = table("reports")
    rows = conn.execute(
        select(reports.c.id, reports.c.version, reports.c.generated_by, reports.c.created_at)
        .where(reports.c.case_id == case_id, reports.c.organization_id == organization_id)
        .order_by(reports.c.version.desc())
    ).mappings().all()
    return [dict(r) for r in rows]


def get(
    conn: Connection, *, organization_id: str, report_id: str
) -> Optional[dict[str, Any]]:
    reports = table("reports")
    row = conn.execute(
        select(reports).where(
            reports.c.id == report_id, reports.c.organization_id == organization_id
        )
    ).mappings().first()
    return dict(row) if row else None
