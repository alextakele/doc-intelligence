"""
Tests for deterministic PDF text extraction.

Fixtures are real PDFs built with PyMuPDF (see conftest), not stubs, so
`extract.run` actually parses a PDF page tree and a text layer rather than
a mock.
"""
from __future__ import annotations

from pathlib import Path

from app.pipeline import extract

FIXTURES = Path(__file__).parent / "fixtures"


def _bytes(name: str) -> bytes:
    return (FIXTURES / name).read_bytes()


# --- the honest negative case: no text layer -------------------------------

def test_an_image_only_pdf_reports_no_text_layer_rather_than_guessing():
    result = extract.run(_bytes("scanned.pdf"))
    assert result.has_text_layer is False
    assert result.fields == []
    assert result.suggested_document_type is None
    assert "no embedded text" in result.note.lower()
    assert "ocr" in result.note.lower()


def test_a_blank_page_does_not_crash():
    # A real single-page PDF with no text content at all.
    import fitz
    doc = fitz.open()
    doc.new_page()
    result = extract.run(doc.tobytes())
    assert result.has_text_layer is False
    assert result.fields == []


# --- classification ---------------------------------------------------------

def test_a_passport_is_classified_as_a_passport():
    result = extract.run(_bytes("passport.pdf"))
    assert result.has_text_layer is True
    assert result.suggested_document_type == "passport"
    assert 0 < result.classification_confidence <= 1.0


def test_a_transcript_is_classified_as_a_transcript():
    result = extract.run(_bytes("transcript.pdf"))
    assert result.suggested_document_type == "academic_transcript"


def test_unrecognisable_text_is_left_unclassified_not_guessed():
    doc_type, confidence = extract.classify("The quick brown fox jumps over the lazy dog.")
    assert doc_type is None and confidence == 0.0


def test_a_tie_is_not_classified():
    # Exactly one keyword hit for two different types: a tie, not a winner.
    doc_type, _ = extract.classify("passport and transcript both mentioned once")
    assert doc_type is None


# --- field extraction ---------------------------------------------------------

def test_passport_fields_are_found_with_low_confidence():
    result = extract.run(_bytes("passport.pdf"))
    by_key = {f.field_key: f for f in result.fields}

    assert by_key["full_name"].raw_value == "Abebe Bikila"
    assert by_key["passport_number"].raw_value == "EP1234567"
    assert "2031" in by_key["expiry_date"].raw_value

    # Every automated value is a candidate, never asserted as verified.
    for f in result.fields:
        assert 0 < f.confidence < 1.0, f"{f.field_key} must not claim full confidence"
        assert f.page == 1


def test_transcript_fields_are_found():
    result = extract.run(_bytes("transcript.pdf"))
    by_key = {f.field_key: f for f in result.fields}
    assert by_key["full_name"].raw_value == "Abebe Bikila"
    assert by_key["institution"].raw_value == "Addis Ababa University"


def test_a_field_with_no_matching_label_is_simply_absent():
    """Absence, not a guessed/empty value, is the correct outcome."""
    result = extract.run(_bytes("passport.pdf"))
    keys = {f.field_key for f in result.fields}
    assert "institution" not in keys, "a passport has no institution field to find"


def test_extraction_never_invents_a_value_for_missing_text():
    import fitz
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 80), "This document mentions a passport but gives no details.")
    data = doc.tobytes()
    result = extract.run(data)
    assert result.fields == [], "no labelled values exist, so none should be invented"
