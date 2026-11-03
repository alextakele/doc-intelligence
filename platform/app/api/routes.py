"""
HTTP API for the review platform.

Every route resolves the caller's tenant server-side and scopes its queries to
it. A record belonging to another organization returns 404, never 403, so an
id cannot be probed for existence.

Error responses use a stable `{code, message}` envelope. Internal detail,
stack traces and storage keys are never returned.
"""

from __future__ import annotations

import uuid
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.db import read_connection, transaction
from app.security import Principal, current_principal, not_found, require_reviewer
from app.services import cases as case_service
from app.services import documents as document_service
from app.services import extraction as extraction_service
from app.services import processing as processing_service
from app.services import review as review_service
from app.storage import UnsupportedFile, storage

router = APIRouter()


# --------------------------------------------------------------------------
# Schemas
# --------------------------------------------------------------------------

class CreateCaseRequest(BaseModel):
    subject_name: Optional[str] = Field(default=None, max_length=255)


class ExtractedFieldInput(BaseModel):
    document_type: str = Field(max_length=100)
    field_key: str = Field(max_length=100)
    raw_value: str = Field(max_length=2000)
    page: Optional[int] = Field(default=None, ge=1)


class DecisionRequest(BaseModel):
    action: str
    reason: Optional[str] = Field(default=None, max_length=2000)


def _case_or_404(conn, principal: Principal, case_id: str) -> dict[str, Any]:
    case = case_service.get_case(
        conn, organization_id=principal.organization_id, case_id=case_id
    )
    if case is None:
        raise not_found("Case")
    return case


def _public_case(case: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(case["id"]),
        "reference": case["reference"],
        "subject_name": case.get("subject_name"),
        "status": case["status"],
        "created_at": case["created_at"],
        "updated_at": case.get("updated_at"),
    }


# --------------------------------------------------------------------------
# Cases
# --------------------------------------------------------------------------

@router.post("/cases", status_code=status.HTTP_201_CREATED)
def create_case(body: CreateCaseRequest, principal: Principal = Depends(current_principal)):
    with transaction() as conn:
        case = case_service.create_case(
            conn,
            organization_id=principal.organization_id,
            user_id=principal.user_id,
            subject_name=body.subject_name,
        )
    return _public_case(case)


@router.get("/cases")
def list_cases(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    principal: Principal = Depends(current_principal),
):
    with read_connection() as conn:
        rows = case_service.list_cases(
            conn,
            organization_id=principal.organization_id,
            limit=limit,
            offset=offset,
        )
    return {"items": [_public_case(r) for r in rows], "limit": limit, "offset": offset}


@router.get("/cases/{case_id}")
def get_case(case_id: str, principal: Principal = Depends(current_principal)):
    with read_connection() as conn:
        case = _case_or_404(conn, principal, case_id)
        documents = document_service.list_documents(
            conn, organization_id=principal.organization_id, case_id=case_id
        )
        findings = processing_service.list_findings(
            conn, organization_id=principal.organization_id, case_id=case_id
        )
    return {
        **_public_case(case),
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
            }
            for d in documents
        ],
        "findings": [_public_finding(f) for f in findings],
    }


# --------------------------------------------------------------------------
# Documents
# --------------------------------------------------------------------------

@router.post("/cases/{case_id}/documents", status_code=status.HTTP_201_CREATED)
async def upload_document(
    case_id: str,
    document_type: str = Form(..., max_length=100),
    file: UploadFile = File(...),
    principal: Principal = Depends(current_principal),
):
    data = await file.read()
    with transaction() as conn:
        _case_or_404(conn, principal, case_id)
        try:
            result = document_service.add_document_version(
                conn,
                organization_id=principal.organization_id,
                case_id=case_id,
                document_type=document_type,
                data=data,
                original_name=file.filename,
                declared_mime=file.content_type,
                user_id=principal.user_id,
            )
        except UnsupportedFile as exc:
            raise HTTPException(
                status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
                detail={"code": "unsupported_file", "message": str(exc)},
            )

        # Automated extraction: only possible for a PDF with an embedded
        # text layer (see app/pipeline/extract.py). No OCR engine or vision
        # model is configured, so an image upload is honestly reported as
        # requiring manual field entry rather than silently skipped.
        if result["detected_mime"] == "application/pdf":
            result["auto_extraction"] = extraction_service.auto_extract_pdf(
                conn,
                organization_id=principal.organization_id,
                case_id=case_id,
                document_version_id=result["version_id"],
                data=data,
                user_id=principal.user_id,
            )
        else:
            result["auto_extraction"] = {
                "has_text_layer": False,
                "fields_found": 0,
                "note": (
                    "Automated extraction is not available for image uploads "
                    "yet — no OCR engine or vision model is configured. "
                    "Fields must be entered manually for this document."
                ),
            }

        case_service.set_status(
            conn,
            organization_id=principal.organization_id,
            case_id=case_id,
            status="in_review",
            user_id=principal.user_id,
        )
    return result


@router.get("/documents/{version_id}/content")
def download_document(version_id: str, principal: Principal = Depends(current_principal)):
    with read_connection() as conn:
        version = document_service.get_version_for_download(
            conn, organization_id=principal.organization_id, version_id=version_id
        )
    if version is None:
        raise not_found("Document")

    try:
        handle = storage.open(version["storage_key"])
    except FileNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail={"code": "object_missing", "message": "Stored file is unavailable."},
        )

    filename = (version.get("original_name") or "document").replace('"', "")
    return StreamingResponse(
        handle,
        media_type=version["detected_mime"],
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )


# --------------------------------------------------------------------------
# Extracted fields
#
# Until an OCR/extraction provider is configured, fields are supplied
# explicitly. The rules engine does not care how a value was obtained, only
# that its provenance is recorded -- so `extraction_method` is 'manual' here
# and becomes 'ocr'/'model' unchanged when a provider is wired in.
# --------------------------------------------------------------------------

@router.put("/cases/{case_id}/fields")
def set_fields(
    case_id: str,
    fields: list[ExtractedFieldInput],
    principal: Principal = Depends(current_principal),
):
    from sqlalchemy import delete, insert, select

    from app.db import table

    docs = table("case_documents")
    versions = table("case_document_versions")
    extracted = table("extracted_fields")

    with transaction() as conn:
        _case_or_404(conn, principal, case_id)

        current_versions = {
            r.document_type: r.version_id
            for r in conn.execute(
                select(
                    docs.c.document_type,
                    versions.c.id.label("version_id"),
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
                    docs.c.organization_id == principal.organization_id,
                )
            )
        }

        unknown = sorted({f.document_type for f in fields} - set(current_versions))
        if unknown:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={
                    "code": "unknown_document",
                    "message": "Upload these documents before recording their fields: "
                    + ", ".join(unknown),
                },
            )

        written = 0
        for f in fields:
            version_id = current_versions[f.document_type]
            conn.execute(
                delete(extracted).where(
                    extracted.c.case_id == case_id,
                    extracted.c.document_version_id == version_id,
                    extracted.c.field_key == f.field_key,
                )
            )
            conn.execute(
                insert(extracted).values(
                    organization_id=principal.organization_id,
                    case_id=case_id,
                    document_version_id=version_id,
                    field_key=f.field_key,
                    raw_value=f.raw_value,
                    page=f.page,
                    extraction_method="manual",
                    confidence=1.0,
                )
            )
            written += 1

    return {"fields_recorded": written}


# --------------------------------------------------------------------------
# Processing
# --------------------------------------------------------------------------

@router.post("/cases/{case_id}/runs", status_code=status.HTTP_202_ACCEPTED)
def create_run(
    case_id: str,
    idempotency_key: Optional[str] = Query(default=None, max_length=100),
    principal: Principal = Depends(current_principal),
):
    key = idempotency_key or f"auto-{uuid.uuid4().hex}"
    with transaction() as conn:
        _case_or_404(conn, principal, case_id)
        try:
            run = processing_service.start_run(
                conn,
                organization_id=principal.organization_id,
                case_id=case_id,
                user_id=principal.user_id,
                idempotency_key=key,
            )
        except Exception:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail={
                    "code": "processing_failed",
                    "message": "The review could not be completed. The run has been "
                    "recorded as failed and can be retried.",
                },
            )
    return run


# --------------------------------------------------------------------------
# Findings and decisions
# --------------------------------------------------------------------------

def _public_finding(f: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(f["id"]),
        "rule": {"id": f["rule_id"], "version": f["rule_version"]},
        "template": {"key": f["template_key"], "version": f["template_version"]},
        "severity": f["severity"],
        "summary": f["summary"],
        "explanation": f["explanation"],
        "suggested_action": f["suggested_action"],
        "confidence": float(f["confidence"]) if f["confidence"] is not None else None,
        "origin": f["origin"],
        "evidence": f["evidence"],
        "review_status": f["review_status"],
        "created_at": f["created_at"],
    }


@router.get("/cases/{case_id}/findings")
def list_findings(
    case_id: str,
    review_status: Optional[str] = Query(default=None),
    principal: Principal = Depends(current_principal),
):
    with read_connection() as conn:
        _case_or_404(conn, principal, case_id)
        rows = processing_service.list_findings(
            conn,
            organization_id=principal.organization_id,
            case_id=case_id,
            status=review_status,
        )
    return {"items": [_public_finding(r) for r in rows]}


@router.post("/findings/{finding_id}/decision")
def decide(
    finding_id: str,
    body: DecisionRequest,
    principal: Principal = Depends(require_reviewer),
):
    with transaction() as conn:
        try:
            result = review_service.decide(
                conn,
                organization_id=principal.organization_id,
                finding_id=finding_id,
                reviewer_id=principal.user_id,
                action=body.action,
                reason=body.reason,
            )
        except review_service.ReviewError as exc:
            code = (
                status.HTTP_404_NOT_FOUND
                if exc.code == "not_found"
                else status.HTTP_422_UNPROCESSABLE_ENTITY
            )
            raise HTTPException(
                status_code=code, detail={"code": exc.code, "message": exc.message}
            )
    return result


@router.get("/findings/{finding_id}/decisions")
def decision_history(finding_id: str, principal: Principal = Depends(current_principal)):
    with read_connection() as conn:
        rows = review_service.decision_history(
            conn, organization_id=principal.organization_id, finding_id=finding_id
        )
    return {
        "items": [
            {
                "action": r["action"],
                "reason": r["reason"],
                "previous_status": r["previous_status"],
                "created_at": r["created_at"],
            }
            for r in rows
        ]
    }


# --------------------------------------------------------------------------
# Session
# --------------------------------------------------------------------------

@router.get("/me")
def me(principal: Principal = Depends(current_principal)):
    return {
        "user_id": principal.user_id,
        "email": principal.email,
        "organization_id": principal.organization_id,
        "role": principal.role,
        "can_review": principal.can_review,
    }
