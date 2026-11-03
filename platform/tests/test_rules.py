"""Tests for the deterministic rules engine.

Covers normal, boundary, low-quality and failure cases. The most important
tests here are the ones proving the engine does NOT fire: a false finding
costs a reviewer more trust than a missed one.
"""
from datetime import date

import pytest

from app.pipeline.rules import CaseData, ExtractedField, RulesEngine
from app.templates.schema import CaseTemplate, Severity, load_template

TODAY = date(2026, 11, 2)


@pytest.fixture(scope="module")
def template() -> CaseTemplate:
    return load_template("app/templates/visa_pack.yaml")


def run(template, present, fields, today=TODAY):
    case = CaseData("CASE-TEST", set(present), list(fields))
    return RulesEngine(template, today=today).run(case)


def ids(findings):
    return sorted({f.rule_id for f in findings})


def complete_pack():
    """A clean pack that should produce no findings at all."""
    return {"passport", "academic_transcript", "bank_statement", "admission_letter"}, [
        ExtractedField("passport", "full_name", "Abebe Bikila", page=1),
        ExtractedField("passport", "date_of_birth", "1990-04-12", page=1),
        ExtractedField("passport", "passport_number", "EP1234567", page=1),
        ExtractedField("passport", "expiry_date", "2030-01-01", page=1),
        ExtractedField("academic_transcript", "full_name", "Abebe Bikila"),
        ExtractedField("academic_transcript", "institution", "Addis Ababa University"),
        ExtractedField("academic_transcript", "award_date", "2014-10-15"),
        ExtractedField("bank_statement", "account_holder", "Abebe Bikila"),
        ExtractedField("bank_statement", "closing_balance", "250000"),
        ExtractedField("bank_statement", "period_start", "2026-05-01"),
        ExtractedField("bank_statement", "period_end", "2026-10-31"),
        ExtractedField("admission_letter", "full_name", "Abebe Bikila"),
        ExtractedField("admission_letter", "institution", "Addis Ababa University"),
        ExtractedField("admission_letter", "start_date", "2027-02-01"),
    ]


# --- the clean case -------------------------------------------------------

def test_a_complete_consistent_pack_produces_no_findings(template):
    present, fields = complete_pack()
    assert run(template, present, fields) == []


# --- completeness ---------------------------------------------------------

def test_missing_required_document_is_flagged(template):
    present, fields = complete_pack()
    present.discard("bank_statement")
    fields = [f for f in fields if f.document_id != "bank_statement"]
    findings = run(template, present, fields)
    assert "VP-001" in ids(findings)
    assert any("Bank statement is missing" == f.summary for f in findings)


def test_optional_document_absent_is_not_flagged(template):
    present, fields = complete_pack()
    # national_id is required: false in the template
    assert "VP-001" not in ids(run(template, present, fields))


def test_unreadable_field_is_flagged_as_quality_not_mismatch(template):
    present, fields = complete_pack()
    fields = [f for f in fields if not (f.document_id == "passport" and f.field_id == "passport_number")]
    findings = run(template, present, fields)
    assert "VP-002" in ids(findings)
    f = next(f for f in findings if f.rule_id == "VP-002")
    assert "document-quality" in f.explanation


# --- cross-document matching ---------------------------------------------

def test_different_names_are_flagged(template):
    present, fields = complete_pack()
    fields = [f for f in fields
              if not (f.document_id == "admission_letter" and f.field_id == "full_name")]
    fields.append(ExtractedField("admission_letter", "full_name", "Tirunesh Dibaba"))
    assert "VP-003" in ids(run(template, present, fields))


def test_spelling_variation_does_not_fire(template):
    """A near-miss spelling must not reach the reviewer as a discrepancy."""
    present, fields = complete_pack()
    fields = [f for f in fields
              if not (f.document_id == "academic_transcript" and f.field_id == "full_name")]
    fields.append(ExtractedField("academic_transcript", "full_name", "Abebe Bekila"))
    assert "VP-003" not in ids(run(template, present, fields))


def test_amharic_and_latin_spelling_of_one_name_does_not_fire(template):
    present, fields = complete_pack()
    present.add("national_id")
    fields.append(ExtractedField("national_id", "full_name", "አበበ ቢቂላ"))
    fields.append(ExtractedField("national_id", "date_of_birth", "1982-08-04"))
    assert "VP-003" not in ids(run(template, present, fields))


def test_same_birth_date_in_two_calendars_does_not_fire(template):
    """1982-08-04 Ethiopian is 1990-04-12 Gregorian: the same day."""
    present, fields = complete_pack()
    present.add("national_id")
    fields.append(ExtractedField("national_id", "full_name", "Abebe Bikila"))
    fields.append(ExtractedField("national_id", "date_of_birth", "1982-08-04"))
    assert "VP-004" not in ids(run(template, present, fields))


def test_genuinely_different_birth_dates_are_flagged(template):
    present, fields = complete_pack()
    present.add("national_id")
    fields.append(ExtractedField("national_id", "full_name", "Abebe Bikila"))
    fields.append(ExtractedField("national_id", "date_of_birth", "1975-02-02"))
    assert "VP-004" in ids(run(template, present, fields))


def test_a_field_present_on_only_one_document_is_not_compared(template):
    present, fields = complete_pack()
    fields = [f for f in fields
              if not (f.document_id == "admission_letter" and f.field_id == "institution")]
    assert "VP-005" not in ids(run(template, present, fields))


# --- expiry ---------------------------------------------------------------

def test_expired_passport_is_flagged(template):
    present, fields = complete_pack()
    fields = [f for f in fields if f.field_id != "expiry_date"]
    fields.append(ExtractedField("passport", "expiry_date", "2026-01-01"))
    findings = run(template, present, fields)
    assert any(f.rule_id == "VP-006" and "has expired" in f.summary for f in findings)


def test_passport_inside_the_validity_window_is_flagged(template):
    present, fields = complete_pack()
    fields = [f for f in fields if f.field_id != "expiry_date"]
    fields.append(ExtractedField("passport", "expiry_date", "2027-01-01"))  # 60 days
    findings = run(template, present, fields)
    assert any(f.rule_id == "VP-006" and "sooner than required" in f.summary for f in findings)


@pytest.mark.parametrize("expiry,should_flag", [
    ("2027-04-30", True),    # 179 days: inside the 180-day window
    ("2027-05-02", False),   # 181 days: outside it
])
def test_validity_threshold_boundary(template, expiry, should_flag):
    present, fields = complete_pack()
    fields = [f for f in fields if f.field_id != "expiry_date"]
    fields.append(ExtractedField("passport", "expiry_date", expiry))
    assert ("VP-006" in ids(run(template, present, fields))) is should_flag


def test_unreadable_expiry_asks_for_confirmation_rather_than_guessing(template):
    present, fields = complete_pack()
    fields = [f for f in fields if f.field_id != "expiry_date"]
    fields.append(ExtractedField("passport", "expiry_date", "garbled"))
    findings = run(template, present, fields)
    f = next(f for f in findings if f.rule_id == "VP-006")
    assert "could not be read" in f.summary and f.confidence < 1.0


# --- date order -----------------------------------------------------------

def test_reversed_statement_period_is_flagged(template):
    present, fields = complete_pack()
    fields = [f for f in fields if f.field_id not in ("period_start", "period_end")]
    fields += [
        ExtractedField("bank_statement", "period_start", "2026-10-31"),
        ExtractedField("bank_statement", "period_end", "2026-05-01"),
    ]
    assert "VP-007" in ids(run(template, present, fields))


# --- the finding contract -------------------------------------------------

def test_findings_are_ordered_most_severe_first(template):
    findings = run(template, {"passport"}, [])
    severities = [f.severity for f in findings]
    assert severities == sorted(severities, key=lambda s: {
        Severity.HIGH: 0, Severity.MEDIUM: 1, Severity.LOW: 2, Severity.INFO: 3}[s])


def test_every_finding_carries_the_evidence_contract(template):
    present, fields = complete_pack()
    present.discard("bank_statement")
    fields = [f for f in fields if f.document_id != "bank_statement"]
    fields = [f for f in fields if f.field_id != "expiry_date"]
    fields.append(ExtractedField("passport", "expiry_date", "2026-01-01"))

    for f in run(template, present, fields):
        d = f.to_dict()
        assert d["finding_id"].startswith("F-")
        assert d["case_id"] == "CASE-TEST"
        assert d["rule"]["id"] and d["rule"]["version"] >= 1
        assert d["template"]["id"] == "visa-pack" and d["template"]["version"] >= 1
        assert d["severity"] in {"high", "medium", "low", "info"}
        assert d["summary"] and d["explanation"]
        assert d["review_status"] == "open"
        assert d["suggested_action"]
        assert d["evidence"], "a finding with no evidence cannot be verified"


def test_findings_never_assert_a_decision_or_fraud(template):
    """Section 17.1: AI flags are not decisions, proof of fraud or conclusions."""
    banned = ["fraud", "forged", "forgery", "rejected", "approved", "denied", "fake"]
    present, fields = complete_pack()
    present.discard("bank_statement")
    fields = [f for f in fields if f.document_id != "bank_statement"]
    for f in run(template, present, fields):
        text = (f.summary + " " + f.explanation + " " + f.suggested_action).lower()
        for word in banned:
            assert word not in text, f"finding {f.rule_id} uses '{word}': {text}"


# --- robustness -----------------------------------------------------------

def test_empty_case_does_not_crash(template):
    findings = run(template, set(), [])
    assert all(f.rule_id == "VP-001" for f in findings)
    assert len(findings) == 4  # the four required documents


def test_blank_values_are_treated_as_missing_not_as_mismatches(template):
    present, fields = complete_pack()
    fields = [f for f in fields
              if not (f.document_id == "admission_letter" and f.field_id == "full_name")]
    fields.append(ExtractedField("admission_letter", "full_name", "   "))
    found = ids(run(template, present, fields))
    assert "VP-002" in found and "VP-003" not in found


def test_low_extraction_confidence_propagates_to_the_finding(template):
    present, fields = complete_pack()
    fields = [f for f in fields
              if not (f.document_id == "admission_letter" and f.field_id == "full_name")]
    fields.append(ExtractedField("admission_letter", "full_name", "Tirunesh Dibaba", confidence=0.42))
    f = next(f for f in run(template, present, fields) if f.rule_id == "VP-003")
    assert f.confidence == pytest.approx(0.42)
