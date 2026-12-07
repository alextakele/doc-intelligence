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
from app.llm.config import load_llm_settings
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
    document_type: str | None = None,
    template_key: str | None = None,
    template_definition: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """
    Run the deterministic text-layer extractor over a PDF's bytes and
    persist what it finds. Safe to call again for the same version: prior
    automated rows for it are replaced, never duplicated.

    When LLM_EXTRACTION_ENABLED is on, a model is then asked -- only for the
    template fields the deterministic pass left empty -- and its candidates
    are stored separately as `extraction_method='model'`. The model never
    overrides a deterministic value.
    """
    result: ExtractionResult = extract_pipeline.run(data)

    fields = table("extracted_fields")
    conn.execute(
        delete(fields).where(
            fields.c.document_version_id == document_version_id,
            fields.c.extraction_method == "template",
        )
    )

    allowed_fields: set[str] = set()
    if template_key and template_definition and document_type:
        from app.templates.schema import CaseTemplate

        template_doc = CaseTemplate.model_validate(template_definition).document(document_type)
        if template_doc:
            allowed_fields = {field.id for field in template_doc.fields}

    candidates = [candidate for candidate in result.fields if candidate.field_key in allowed_fields]
    for candidate in candidates:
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
            "fields_found": len(candidates),
        },
    )

    model_assist = _model_assisted_fill(
        conn,
        organization_id=organization_id,
        case_id=case_id,
        document_version_id=document_version_id,
        document_type=document_type or result.suggested_document_type,
        pages=extract_pipeline.extract_pdf_text(data) if result.has_text_layer else [],
        found={c.field_key for c in candidates},
        user_id=user_id,
        template_key=template_key,
        template_definition=template_definition,
    )

    return {
        "has_text_layer": result.has_text_layer,
        "suggested_document_type": result.suggested_document_type,
        "classification_confidence": result.classification_confidence,
        "fields_found": len(candidates) + len(model_assist.get("fields", [])),
        "fields": [
            {"field_key": f.field_key, "raw_value": f.raw_value,
             "page": f.page, "confidence": f.confidence, "method": "template"}
            for f in candidates
        ] + model_assist.get("fields", []),
        "note": result.note + (" " + model_assist["note"] if model_assist.get("note") else ""),
        "model_assist": {k: v for k, v in model_assist.items() if k != "fields"},
    }


#: LLM self-reported certainty is not calibrated, so every model candidate
#: carries the same flat confidence and goes to the reviewer like a regex hit.
MODEL_CANDIDATE_CONFIDENCE = 0.5


def _model_assisted_fill(
    conn: Connection,
    *,
    organization_id: str,
    case_id: str,
    document_version_id: str,
    document_type: str | None,
    pages: list[str],
    found: set[str],
    user_id: str,
    template_key: str | None,
    template_definition: dict[str, Any] | None,
) -> dict[str, Any]:
    """
    Ask the hybrid router for template fields the deterministic pass missed.
    Never raises: a provider outage is reported in the note, and the upload
    succeeds exactly as it would without a model.
    """
    settings = load_llm_settings()
    if not (settings.enabled and settings.extraction_enabled):
        return {"attempted": False}
    text = "\n".join(pages).strip()
    if not text or not document_type or not template_key or not template_definition:
        return {"attempted": False, "note": "Model-assisted extraction skipped: no text, template, or known document type."}

    from app.llm.prompts import extraction_request
    from app.llm.router import HybridRouter
    from app.llm.types import LLMUnavailable
    from app.templates.schema import CaseTemplate

    template = CaseTemplate.model_validate(template_definition)
    doc = template.document(document_type)
    if doc is None:
        return {"attempted": False, "note": f"Model-assisted extraction skipped: '{document_type}' is not in the template."}
    missing = [f for f in doc.fields if f.id not in found]
    if not missing:
        return {"attempted": False, "note": "All template fields were found deterministically; no model call made."}

    # Context budget: keep the prompt well inside the 4,096-token window.
    text = text[:6000]
    router = HybridRouter(settings)
    try:
        response = router.complete(extraction_request(doc.label, missing, text))
    except LLMUnavailable as exc:
        codes = ", ".join(f"{a.provider}={a.error_code}" for a in exc.attempts)
        return {"attempted": True, "ok": False, "note": f"Model-assisted extraction unavailable ({codes}).",
                "attempts": codes}

    fields_t = table("extracted_fields")
    conn.execute(
        delete(fields_t).where(
            fields_t.c.document_version_id == document_version_id,
            fields_t.c.extraction_method == "model",
        )
    )
    engine = f"{response.provider}:{response.model}"
    stored: list[dict[str, Any]] = []
    for f in missing:
        value = str(response.parsed.get(f.id) or "").strip()
        if not value:
            continue
        conn.execute(
            insert(fields_t).values(
                organization_id=organization_id,
                case_id=case_id,
                document_version_id=document_version_id,
                field_key=f.id,
                raw_value=value[:2000],
                page=None,
                extraction_method="model",
                engine_version=engine[:50],
                confidence=MODEL_CANDIDATE_CONFIDENCE,
            )
        )
        stored.append({"field_key": f.id, "raw_value": value, "page": None,
                       "confidence": MODEL_CANDIDATE_CONFIDENCE, "method": "model"})

    audit.record(
        conn,
        organization_id=organization_id,
        user_id=user_id,
        action="document.model_extracted",
        entity_type="case_document_version",
        entity_id=document_version_id,
        after={"provider": response.provider, "model": response.model,
               "fields_requested": len(missing), "fields_filled": len(stored),
               "latency_ms": round(response.latency_ms)},
    )
    return {
        "attempted": True, "ok": True, "provider": response.provider, "model": response.model,
        "latency_ms": round(response.latency_ms), "fields": stored,
        "note": f"{len(stored)} further candidate field(s) suggested by {engine}; "
                "model suggestions are low-confidence and need reviewer confirmation.",
    }
