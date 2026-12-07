"""
Automated field extraction from a document's own embedded text.

This is deterministic pattern matching against text already present in a
PDF -- no OCR engine and no LLM. Per docs/AI_OCR_AND_MODEL_POLICY.md: "Use
pretrained OCR/classification and deterministic post-processing first,"
and per CLAUDE.md: "Rules before models." This is the rule-based baseline
that comes before either.

What it can and cannot do, stated plainly rather than silently:

* CAN read a PDF that was generated with selectable text (a typed form, an
  exported transcript, a bank's PDF statement).
* CANNOT read a photograph of a document or a scanned image with no text
  layer -- that needs an OCR engine (Tesseract/PaddleOCR, per the policy
  doc's benchmark-first requirement) or a vision model, neither of which is
  configured. Such a document returns zero fields and says so; it is never
  silently treated as empty or failed.

Every value extracted this way is low-confidence by construction: a regex
match is a candidate, not a verified reading. The rules engine already
requires human confirmation of low-confidence fields, so this feeds the
existing review flow rather than bypassing it.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field as dc_field
from typing import Optional

import fitz  # PyMuPDF

#: One regex per field, matched against a "Label: value" style line. These
#: are deliberately simple and will miss unusual layouts -- this is the
#: baseline the policy doc says to measure before investing in anything
#: more capable, not a finished extractor.
_DATE = r"(\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4})"
_FIELD_PATTERNS: dict[str, list[re.Pattern]] = {
    "full_name": [
        re.compile(r"(?:full\s*name|name|student\s*name|account\s*holder)\s*[:\-]\s*(.+)", re.I),
    ],
    "date_of_birth": [
        re.compile(r"(?:date\s*of\s*birth|dob|born)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "passport_number": [
        re.compile(r"passport\s*(?:no\.?|number)\s*[:\-]\s*([A-Za-z0-9]{6,12})", re.I),
    ],
    "expiry_date": [
        re.compile(r"(?:expiry|expires?|valid\s*until)\s*[:\-]?\s*" + _DATE, re.I),
    ],
    "issue_date": [
        re.compile(r"(?:issue(?:d)?\s*(?:date)?)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "institution": [
        re.compile(r"(?:institution|university|college)\s*[:\-]\s*(.+)", re.I),
    ],
    "award_date": [
        re.compile(r"(?:date\s*awarded|award\s*date|graduat\w*\s*date)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "closing_balance": [
        re.compile(r"(?:closing\s*balance|balance)\s*[:\-]\s*([\d,]+(?:\.\d+)?)", re.I),
    ],
    "period_start": [
        re.compile(r"(?:statement\s*period\s*start|from)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "period_end": [
        re.compile(r"(?:statement\s*period\s*end|to|through)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "start_date": [
        re.compile(r"(?:programme\s*start|start\s*date|commenc\w*)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "vendor_name": [
        re.compile(r"(?:vendor|supplier|merchant|billed\s*by|sold\s*by)\s*[:\-]\s*(.+)", re.I),
    ],
    "invoice_number": [
        re.compile(r"(?:invoice\s*(?:no\.?|number|#|id))\s*[:\-]?\s*([A-Za-z0-9\-/]+)", re.I),
    ],
    "invoice_date": [
        re.compile(r"(?:invoice\s*date|date\s*issued)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "due_date": [
        re.compile(r"(?:due\s*date|payment\s*due)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "receipt_number": [
        re.compile(r"(?:receipt\s*(?:no\.?|number|#)|transaction\s*id)\s*[:\-]?\s*([A-Za-z0-9\-/]+)", re.I),
    ],
    "receipt_date": [
        re.compile(r"(?:receipt\s*date|transaction\s*date)\s*[:\-]\s*" + _DATE, re.I),
    ],
    "subtotal": [
        re.compile(r"subtotal\s*[:\-]?\s*(?:[A-Z]{3}\s*)?([\d,]+(?:\.\d{1,2})?)", re.I),
    ],
    "tax_amount": [
        re.compile(r"(?:tax\s*amount|tax|VAT)\s*[:\-]?\s*(?:[A-Z]{3}\s*)?([\d,]+(?:\.\d{1,2})?)", re.I),
    ],
    "total_amount": [
        re.compile(r"(?:grand\s*total|total\s*due|invoice\s*total|total\s*amount|amount\s*due|\btotal\b)\s*[:\-]?\s*(?:[A-Z]{3}\s*)?([\d,]+(?:\.\d{1,2})?)", re.I),
    ],
    "amount_paid": [
        re.compile(r"(?:amount\s*paid|paid\s*amount|payment\s*received)\s*[:\-]?\s*(?:[A-Z]{3}\s*)?([\d,]+(?:\.\d{1,2})?)", re.I),
    ],
    "currency": [
        re.compile(r"(?:currency)\s*[:\-]\s*([A-Z]{3}|[A-Za-z ]+)", re.I),
        re.compile(r"\b(ETB|USD|EUR|GBP|KES|DJF|SOS|TZS|UGX|RWF|BIRR)\b", re.I),
    ],
}

#: Keyword votes for the heuristic classifier. A document type wins if it
#: has the most keyword hits; ties and zero-hit documents are left
#: unclassified rather than guessed.
_CLASSIFICATION_KEYWORDS: dict[str, list[str]] = {
    "passport": ["passport", "nationality", "place of birth", "date of expiry"],
    "academic_transcript": ["transcript", "grade", "gpa", "semester", "course", "awarded"],
    "bank_statement": ["statement", "balance", "account number", "transaction", "deposit"],
    "admission_letter": ["admission", "offer of", "enrolled", "programme", "congratulations"],
    "national_id": ["national id", "kebele", "fayda", "identification card"],
    "invoice": ["invoice", "invoice number", "bill to", "amount due", "subtotal"],
    "receipt": ["receipt", "payment received", "amount paid", "transaction id", "paid by"],
}

#: A page with fewer characters than this is presumed to have no usable
#: text layer -- i.e. it is a scan or a photo, not a generated PDF.
_MIN_TEXT_CHARS = 20


@dataclass
class FieldCandidate:
    field_key: str
    raw_value: str
    page: int
    confidence: float


@dataclass
class ExtractionResult:
    has_text_layer: bool
    page_count: int
    suggested_document_type: Optional[str]
    classification_confidence: float
    fields: list[FieldCandidate] = dc_field(default_factory=list)
    note: str = ""


def extract_pdf_text(data: bytes) -> list[str]:
    """Per-page embedded text. Empty string for a page with no text layer."""
    with fitz.open(stream=data, filetype="pdf") as doc:
        return [page.get_text() for page in doc]


def classify(text: str) -> tuple[Optional[str], float]:
    """
    Heuristic keyword vote. Returns (document_type, confidence) or
    (None, 0.0) when nothing scores above the others.

    This is explicitly the "deterministic post-processing" baseline, not a
    trained classifier -- there is no accuracy figure for it because none
    has been measured, and none should be claimed.
    """
    lowered = text.lower()
    scores = {
        doc_type: sum(1 for kw in keywords if kw in lowered)
        for doc_type, keywords in _CLASSIFICATION_KEYWORDS.items()
    }
    best_type, best_score = max(scores.items(), key=lambda kv: kv[1])
    if best_score == 0:
        return None, 0.0
    runner_up = sorted(scores.values(), reverse=True)[1] if len(scores) > 1 else 0
    # A tie is not a classification.
    if best_score == runner_up:
        return None, 0.0
    # Confidence is a rough separation measure, not a calibrated probability.
    confidence = min(0.4 + 0.15 * (best_score - runner_up), 0.75)
    return best_type, confidence


def extract_fields(text: str, page: int) -> list[FieldCandidate]:
    found: list[FieldCandidate] = []
    for field_key, patterns in _FIELD_PATTERNS.items():
        for pattern in patterns:
            m = pattern.search(text)
            if m:
                value = m.group(1).strip()
                if value:
                    # A regex match on a label is a candidate, never
                    # treated as verified -- hence the flat, low confidence.
                    found.append(FieldCandidate(field_key, value, page, confidence=0.55))
                break
    return found


def run(data: bytes) -> ExtractionResult:
    pages = extract_pdf_text(data)
    full_text = "\n".join(pages)
    has_text = len(full_text.strip()) >= _MIN_TEXT_CHARS

    if not has_text:
        return ExtractionResult(
            has_text_layer=False,
            page_count=len(pages),
            suggested_document_type=None,
            classification_confidence=0.0,
            fields=[],
            note=(
                "This file has no embedded text layer, so it could not be read "
                "automatically. It is likely a scanned image or photograph. "
                "No OCR engine is configured -- fields must be entered manually "
                "until one is benchmarked and added."
            ),
        )

    doc_type, doc_conf = classify(full_text)
    fields: list[FieldCandidate] = []
    for i, page_text in enumerate(pages, start=1):
        fields.extend(extract_fields(page_text, page=i))

    note = (
        f"Classified as '{doc_type}' and {len(fields)} candidate field(s) found. "
        "All values are low-confidence pattern matches and require reviewer confirmation."
        if doc_type
        else f"Text was readable but the document type could not be determined. "
        f"{len(fields)} candidate field(s) found from labelled text."
    )

    return ExtractionResult(
        has_text_layer=True,
        page_count=len(pages),
        suggested_document_type=doc_type,
        classification_confidence=doc_conf,
        fields=fields,
        note=note,
    )
