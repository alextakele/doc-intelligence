"""
Document service.

An upload creates (or extends) a logical document and always writes a new
immutable version row. Nothing overwrites a previous version, so the bytes a
finding was computed from can always be retrieved.
"""

from __future__ import annotations

from typing import Any, Optional

from sqlalchemy import func, insert, select, update
from sqlalchemy.engine import Connection

from app.db import table
from app.services import audit
from app.storage import StoredObject, storage


def _next_version(conn: Connection, document_id: str) -> int:
    versions = table("case_document_versions")
    current = conn.execute(
        select(func.max(versions.c.version_number)).where(
            versions.c.document_id == document_id
        )
    ).scalar()
    return int(current or 0) + 1


def add_document_version(
    conn: Connection,
    *,
    organization_id: str,
    case_id: str,
    document_type: str,
    data: bytes,
    original_name: Optional[str],
    declared_mime: Optional[str],
    user_id: str,
) -> dict[str, Any]:
    """
    Store bytes and record a version.

    Re-uploading the same document type extends that document with a new
    version rather than creating a second document, which is what makes
    "replace this blurry passport scan" behave sensibly for a reviewer.
    """
    stored: StoredObject = storage.put(data, declared_mime)

    docs = table("case_documents")
    existing = conn.execute(
        select(docs.c.id).where(
            docs.c.case_id == case_id,
            docs.c.organization_id == organization_id,
            docs.c.document_type == document_type,
        )
    ).scalar_one_or_none()

    if existing is None:
        document_id = conn.execute(
            insert(docs)
            .values(
                organization_id=organization_id,
                case_id=case_id,
                document_type=document_type,
                display_name=original_name,
                current_version=1,
            )
            .returning(docs.c.id)
        ).scalar_one()
        version_number = 1
    else:
        document_id = existing
        version_number = _next_version(conn, str(document_id))
        conn.execute(
            update(docs)
            .where(docs.c.id == document_id)
            .values(current_version=version_number)
        )

    versions = table("case_document_versions")
    version_row = conn.execute(
        insert(versions)
        .values(
            document_id=document_id,
            version_number=version_number,
            storage_key=stored.storage_key,
            content_hash=stored.content_hash,
            file_size=stored.size,
            detected_mime=stored.detected_mime,
            declared_mime=declared_mime,
            original_name=original_name,
            page_count=stored.page_count,
            uploaded_by=user_id,
        )
        .returning(*versions.c)
    ).mappings().one()

    audit.record(
        conn,
        organization_id=organization_id,
        user_id=user_id,
        action="document.uploaded",
        entity_type="case_document_version",
        entity_id=str(version_row["id"]),
        after={
            "case_id": case_id,
            "document_type": document_type,
            "version": version_number,
            "content_hash": stored.content_hash,
            "detected_mime": stored.detected_mime,
            "size": stored.size,
        },
    )

    return {
        "document_id": str(document_id),
        "document_type": document_type,
        "version": version_number,
        "version_id": str(version_row["id"]),
        "content_hash": stored.content_hash,
        "detected_mime": stored.detected_mime,
        "declared_mime": declared_mime,
        "size": stored.size,
        "page_count": stored.page_count,
        "original_name": original_name,
    }


def list_documents(
    conn: Connection, *, organization_id: str, case_id: str
) -> list[dict[str, Any]]:
    docs = table("case_documents")
    versions = table("case_document_versions")
    rows = conn.execute(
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
        .where(
            docs.c.case_id == case_id,
            docs.c.organization_id == organization_id,
        )
        .order_by(docs.c.created_at)
    ).mappings().all()
    return [dict(r) for r in rows]


def get_version_for_download(
    conn: Connection, *, organization_id: str, version_id: str
) -> Optional[dict[str, Any]]:
    """
    Resolve a version id to a storage key, proving tenant ownership through
    the document and case. Storage keys are never accepted from a client.
    """
    docs = table("case_documents")
    versions = table("case_document_versions")
    row = conn.execute(
        select(
            versions.c.storage_key,
            versions.c.detected_mime,
            versions.c.original_name,
            versions.c.file_size,
        )
        .select_from(versions.join(docs, versions.c.document_id == docs.c.id))
        .where(
            versions.c.id == version_id,
            docs.c.organization_id == organization_id,
        )
    ).mappings().first()
    return dict(row) if row else None
