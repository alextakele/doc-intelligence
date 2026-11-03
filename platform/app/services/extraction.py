"""
Automated extraction, wired to upload.

Writes to the same `extracted_fields` table the manual PUT /fields endpoint
uses. The rules engine (app/pipeline/rules.py, via
app/services/processing.py) reads that table without caring whether a value
arrived by manual entry, regex, OCR or a model -- so this is the minimum
change needed to make a case fillable without a human typing in values,
and the path an OCR or LLM provider will plug into later unchanged.
"""

from __future__ import annotations

from typing import Any

from sqlalchemy import delete, insert
from sqlalchemy.engine import Connection

from app.db import table
from app.pipeline.extract import ExtractionResult
from app.pipeline import extract as extract_pipeline
from app.services import audit


def auto_extract_pdf(
    conn: Connection,
    *,
    organization_id: str,
    case_id: str,
    document_version_id: str,
    data: bytes,
    user_id: str,
) -> dict[str, Any]:
    """
    Run the deterministic text-layer extractor over a PDF's bytes and
    persist what it finds. Safe to call again for the same version: prior
    automated rows for it are replaced, never duplicated.
    """
    result: ExtractionResult = extract_pipeline.run(data)

    fields = table("extracted_fields")
    conn.execute(
        delete(fields).where(
            fields.c.document_version_id == document_version_id,
            fields.c.extraction_method == "template",
        )
    )

    for candidate in result.fields:
        conn.execute(
            insert(fields).values(
                organization_id=organization_id,
                case_id=case_id,
                document_version_id=document_version_id,
                field_key=candidate.field_key,
                raw_value=candidate.raw_value,
                page=candidate.page,
                extraction_method="template",
                engine_version="text-pattern-v1",
                confidence=candidate.confidence,
            )
        )

    audit.record(
        conn,
        organization_id=organization_id,
        user_id=user_id,
        action="document.auto_extracted",
        entity_type="case_document_version",
        entity_id=document_version_id,
        after={
            "has_text_layer": result.has_text_layer,
            "suggested_document_type": result.suggested_document_type,
            "fields_found": len(result.fields),
        },
    )

    return {
        "has_text_layer": result.has_text_layer,
        "suggested_document_type": result.suggested_document_type,
        "classification_confidence": result.classification_confidence,
        "fields_found": len(result.fields),
        "fields": [
            {"field_key": f.field_key, "raw_value": f.raw_value,
             "page": f.page, "confidence": f.confidence}
            for f in result.fields
        ],
        "note": result.note,
    }
