"""
Processing runs.

Loads a case's documents and extracted fields, hands them to the deterministic
rules engine, and persists the findings.

Two properties matter here:

* **Idempotent.** A run carries an idempotency key; repeating it returns the
  existing run instead of creating a second one.
* **Non-destructive re-processing.** Findings are matched on a stable dedupe
  key. Re-running updates an existing finding's text and keeps the reviewer's
  decision; it never resurrects a dismissed finding or duplicates it. Findings
  that no longer apply are marked resolved rather than deleted.
"""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import insert, select, update
from sqlalchemy.engine import Connection

from app.db import table
from app.pipeline.rules import CaseData, ExtractedField, RulesEngine
from app.services import audit
from app.templates.schema import CaseTemplate, load_all_templates

ENGINE_NAME = "deterministic-rules"
ENGINE_VERSION = "1"


def _dedupe_key(finding) -> str:
    """
    Stable identity for a finding across runs.

    Built from the rule and the evidence it cites, so the same problem on the
    same documents maps to the same row while a genuinely different
    discrepancy gets its own.
    """
    parts = [finding.rule_id, str(finding.rule_version)]
    for e in finding.evidence:
        parts.append(f"{e.document_id}:{e.field_id or ''}")
    raw = "|".join(parts)
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:40]


def load_case_template(template_key: str) -> CaseTemplate:
    """Load a known template without allowing arbitrary filesystem paths."""
    template = load_all_templates().get(template_key)
    if template is None:
        raise ValueError(f"Unknown case template: {template_key}")
    return template


def _build_case_data(
    conn: Connection, *, organization_id: str, case_id: str
) -> CaseData:
    docs = table("case_documents")
    fields = table("extracted_fields")

    present = {
        r.document_type
        for r in conn.execute(
            select(docs.c.document_type).where(
                docs.c.case_id == case_id,
                docs.c.organization_id == organization_id,
            )
        )
    }

    rows = conn.execute(
        select(
            docs.c.document_type,
            fields.c.field_key,
            fields.c.raw_value,
            fields.c.normalized_value,
            fields.c.confidence,
            fields.c.page,
        )
        .select_from(
            fields.join(
                table("case_document_versions"),
                fields.c.document_version_id == table("case_document_versions").c.id,
            ).join(
                docs,
                table("case_document_versions").c.document_id == docs.c.id,
            )
        )
        .where(
            fields.c.case_id == case_id,
            fields.c.organization_id == organization_id,
        )
    ).all()

    extracted = [
        ExtractedField(
            document_id=r.document_type,
            field_id=r.field_key,
            raw_value=r.raw_value or "",
            normalised_value=r.normalized_value,
            confidence=float(r.confidence) if r.confidence is not None else 1.0,
            page=r.page,
        )
        for r in rows
    ]
    return CaseData(case_id=case_id, present_documents=present, fields=extracted)


def start_run(
    conn: Connection,
    *,
    organization_id: str,
    case_id: str,
    user_id: str,
    idempotency_key: str,
    template_key: str,
    template_definition: dict[str, Any],
) -> dict[str, Any]:
    runs = table("processing_runs")

    existing = conn.execute(
        select(runs).where(
            runs.c.organization_id == organization_id,
            runs.c.idempotency_key == idempotency_key,
        )
    ).mappings().first()
    if existing:
        # Duplicate delivery: return the original run untouched.
        return {**dict(existing), "deduplicated": True}

    template = CaseTemplate.model_validate(template_definition)
    if template.id != template_key:
        raise ValueError("Case template key does not match its stored definition")

    run = conn.execute(
        insert(runs)
        .values(
            organization_id=organization_id,
            case_id=case_id,
            idempotency_key=idempotency_key,
            state="running",
            engine=ENGINE_NAME,
            engine_version=ENGINE_VERSION,
            template_key=template.id,
            template_version=template.version,
            started_at=datetime.now(timezone.utc),
        )
        .returning(*runs.c)
    ).mappings().one()
    run_id = str(run["id"])

    try:
        case_data = _build_case_data(
            conn, organization_id=organization_id, case_id=case_id
        )
        findings = RulesEngine(template).run(case_data)
        written = _persist_findings(
            conn,
            organization_id=organization_id,
            case_id=case_id,
            run_id=run_id,
            template=template,
            findings=findings,
        )
        conn.execute(
            update(runs)
            .where(runs.c.id == run_id)
            .values(state="succeeded", finished_at=datetime.now(timezone.utc))
        )
        state, counts = "succeeded", written
    except Exception as exc:  # noqa: BLE001 - recorded, not swallowed
        conn.execute(
            update(runs)
            .where(runs.c.id == run_id)
            .values(
                state="failed",
                failure_code="rules_engine_error",
                # Operator detail; the API returns a safe message instead.
                failure_detail=str(exc)[:1000],
                finished_at=datetime.now(timezone.utc),
            )
        )
        raise

    audit.record(
        conn,
        organization_id=organization_id,
        user_id=user_id,
        action="processing.run_completed",
        entity_type="processing_run",
        entity_id=run_id,
        after={"case_id": case_id, "state": state, **counts},
    )

    return {
        "id": run_id,
        "case_id": case_id,
        "state": state,
        "engine": ENGINE_NAME,
        "engine_version": ENGINE_VERSION,
        "template_key": template.id,
        "template_version": template.version,
        "deduplicated": False,
        **counts,
    }


def _persist_findings(
    conn: Connection,
    *,
    organization_id: str,
    case_id: str,
    run_id: str,
    template: CaseTemplate,
    findings: list,
) -> dict[str, int]:
    findings_t = table("findings")

    existing = {
        r.dedupe_key: r
        for r in conn.execute(
            select(
                findings_t.c.id,
                findings_t.c.dedupe_key,
                findings_t.c.review_status,
            ).where(findings_t.c.case_id == case_id)
        )
    }

    created = updated = 0
    seen: set[str] = set()

    for f in findings:
        key = _dedupe_key(f)
        seen.add(key)
        evidence = [
            {
                "document_id": e.document_id,
                "field_id": e.field_id,
                "raw_value": e.raw_value,
                "normalised_value": e.normalised_value,
                "page": e.page,
            }
            for e in f.evidence
        ]
        values = dict(
            organization_id=organization_id,
            case_id=case_id,
            run_id=run_id,
            rule_id=f.rule_id,
            rule_version=f.rule_version,
            template_key=template.id,
            template_version=template.version,
            severity=f.severity.value,
            summary=f.summary,
            explanation=f.explanation,
            suggested_action=f.suggested_action,
            confidence=f.confidence,
            origin="deterministic",
            evidence=evidence,
            dedupe_key=key,
        )

        prior = existing.get(key)
        if prior is None:
            conn.execute(insert(findings_t).values(**values))
            created += 1
        else:
            # Refresh the wording and evidence, but never overwrite a
            # decision a human has already made.
            conn.execute(
                update(findings_t)
                .where(findings_t.c.id == prior.id)
                .values(
                    run_id=run_id,
                    summary=f.summary,
                    explanation=f.explanation,
                    suggested_action=f.suggested_action,
                    confidence=f.confidence,
                    evidence=evidence,
                    updated_at=datetime.now(timezone.utc),
                )
            )
            updated += 1

    # Anything previously open that the rules no longer produce has been
    # fixed; close it rather than leaving a stale flag in the queue.
    stale = [
        r.id
        for key, r in existing.items()
        if key not in seen and r.review_status == "open"
    ]
    for finding_id in stale:
        conn.execute(
            update(findings_t)
            .where(findings_t.c.id == finding_id)
            .values(review_status="resolved", updated_at=datetime.now(timezone.utc))
        )

    return {
        "findings_created": created,
        "findings_updated": updated,
        "findings_auto_resolved": len(stale),
    }


def list_findings(
    conn: Connection,
    *,
    organization_id: str,
    case_id: str,
    status: Optional[str] = None,
) -> list[dict[str, Any]]:
    findings_t = table("findings")
    stmt = select(findings_t).where(
        findings_t.c.case_id == case_id,
        findings_t.c.organization_id == organization_id,
    )
    if status:
        stmt = stmt.where(findings_t.c.review_status == status)

    severity_rank = {"high": 0, "medium": 1, "low": 2, "info": 3}
    rows = [dict(r) for r in conn.execute(stmt).mappings().all()]
    rows.sort(key=lambda r: severity_rank.get(r["severity"], 9))
    return rows


def list_runs(
    conn: Connection, *, organization_id: str, case_id: str
) -> list[dict[str, Any]]:
    """Run history, newest first. Operator failure detail is not included."""
    runs = table("processing_runs")
    rows = conn.execute(
        select(
            runs.c.id,
            runs.c.state,
            runs.c.engine,
            runs.c.engine_version,
            runs.c.template_key,
            runs.c.template_version,
            runs.c.failure_code,
            runs.c.started_at,
            runs.c.finished_at,
            runs.c.created_at,
        )
        .where(runs.c.case_id == case_id, runs.c.organization_id == organization_id)
        .order_by(runs.c.created_at.desc())
    ).mappings().all()
    return [dict(r) for r in rows]
