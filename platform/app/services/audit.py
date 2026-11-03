"""
Audit trail.

Every mutation records who did what, to which object, in which tenant, and
what changed. Writes go to the existing `audit_logs` table, which already had
the right shape and no writer.

Never record document contents, extracted text, tokens or file bytes -- only
identifiers and status transitions.
"""

from __future__ import annotations

import json
from typing import Any, Mapping, Optional

from sqlalchemy import insert
from sqlalchemy.engine import Connection

from app.db import table


def record(
    conn: Connection,
    *,
    organization_id: str,
    user_id: Optional[str],
    action: str,
    entity_type: str,
    entity_id: Optional[str],
    before: Optional[Mapping[str, Any]] = None,
    after: Optional[Mapping[str, Any]] = None,
    request_id: Optional[str] = None,
) -> None:
    """
    Append one audit event.

    Takes the caller's connection so the event commits in the same transaction
    as the change it describes: a mutation can never succeed with its audit
    row missing, and a rolled-back attempt leaves no misleading entry.
    """
    audit = table("audit_logs")
    conn.execute(
        insert(audit).values(
            organization_id=organization_id,
            user_id=user_id,
            action_type=action,
            entity_type=entity_type,
            entity_id=entity_id,
            old_values=json.dumps(dict(before)) if before is not None else None,
            new_values=json.dumps(dict(after)) if after is not None else None,
            request_id=request_id,
        )
    )
