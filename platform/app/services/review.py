"""
Reviewer decisions and correction requests.

A finding is an observation; only a person resolves it. Every decision is
recorded with its actor, the previous status and a reason, and the history is
preserved -- a later decision adds a row rather than editing the last one.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Optional

from sqlalchemy import insert, select, update
from sqlalchemy.engine import Connection

from app.db import table
from app.services import audit

#: Decisions a reviewer may record, mapped to the finding status they set.
ACTIONS = {
    "confirm": "confirmed",
    "dismiss": "dismissed",
    "request_correction": "correction_requested",
    "resolve": "resolved",
}

#: Dismissing a finding suppresses a flagged discrepancy, so the reviewer
#: must say why. Confirming one does not need a justification.
REASON_REQUIRED = {"dismiss", "request_correction"}


class ReviewError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def decide(
    conn: Connection,
    *,
    organization_id: str,
    finding_id: str,
    reviewer_id: str,
    action: str,
    reason: Optional[str] = None,
) -> dict[str, Any]:
    if action not in ACTIONS:
        raise ReviewError(
            "invalid_action",
            f"Unknown action '{action}'. Expected one of: {', '.join(sorted(ACTIONS))}.",
        )
    if action in REASON_REQUIRED and not (reason or "").strip():
        raise ReviewError(
            "reason_required",
            f"A reason is required when the action is '{action}'.",
        )

    findings = table("findings")
    current = conn.execute(
        select(findings.c.id, findings.c.case_id, findings.c.review_status).where(
            findings.c.id == finding_id,
            findings.c.organization_id == organization_id,
        )
    ).mappings().first()
    if current is None:
        raise ReviewError("not_found", "Finding not found.")

    new_status = ACTIONS[action]
    previous_status = current["review_status"]

    conn.execute(
        insert(table("reviewer_decisions")).values(
            organization_id=organization_id,
            finding_id=finding_id,
            reviewer_id=reviewer_id,
            action=new_status,
            reason=reason,
            previous_status=previous_status,
        )
    )
    conn.execute(
        update(findings)
        .where(findings.c.id == finding_id)
        .values(review_status=new_status, updated_at=datetime.now(timezone.utc))
    )

    if action == "request_correction":
        conn.execute(
            insert(table("correction_requests")).values(
                organization_id=organization_id,
                case_id=current["case_id"],
                finding_id=finding_id,
                requested_by=reviewer_id,
                message=reason or "",
                status="open",
            )
        )

    audit.record(
        conn,
        organization_id=organization_id,
        user_id=reviewer_id,
        action="finding.decision",
        entity_type="finding",
        entity_id=finding_id,
        before={"review_status": previous_status},
        after={"review_status": new_status, "action": action},
    )

    return {
        "finding_id": finding_id,
        "review_status": new_status,
        "previous_status": previous_status,
    }


def decision_history(
    conn: Connection, *, organization_id: str, finding_id: str
) -> list[dict[str, Any]]:
    decisions = table("reviewer_decisions")
    rows = conn.execute(
        select(decisions)
        .where(
            decisions.c.finding_id == finding_id,
            decisions.c.organization_id == organization_id,
        )
        .order_by(decisions.c.created_at)
    ).mappings().all()
    return [dict(r) for r in rows]
