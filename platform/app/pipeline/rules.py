"""
Deterministic rules engine.

Critical validation is plain Python, never an LLM (section 17.1). Every check
is reproducible and testable, and every finding carries the evidence that
produced it so a reviewer can verify it without trusting the system.

Findings are observations, not decisions. The wording is deliberately
cautious -- "possible discrepancy", "requires verification" -- because an
extracted-value mismatch can equally be an OCR error, and a metadata
anomaly does not establish forgery (section 5.3).
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass, field as dc_field
from datetime import date
from enum import Enum
from typing import Any, Iterable, Optional

from app.pipeline.normalize import compare_names, parse_date
from app.templates.schema import CaseTemplate, Rule, Severity


class ReviewStatus(str, Enum):
    OPEN = "open"
    CONFIRMED = "confirmed"
    DISMISSED = "dismissed"
    CORRECTION_REQUESTED = "correction_requested"
    RESOLVED = "resolved"


@dataclass
class ExtractedField:
    """One field read off one document, with where it came from."""

    document_id: str
    field_id: str
    raw_value: str
    normalised_value: Any = None
    confidence: float = 1.0
    page: Optional[int] = None
    bounding_box: Optional[tuple] = None


@dataclass
class EvidenceItem:
    document_id: str
    field_id: Optional[str]
    raw_value: Optional[str]
    normalised_value: Optional[str]
    page: Optional[int] = None


@dataclass
class Finding:
    """The section 5.3 contract: everything needed to verify the claim."""

    finding_id: str
    case_id: str
    rule_id: str
    rule_version: int
    template_id: str
    template_version: int
    severity: Severity
    summary: str
    explanation: str
    evidence: list = dc_field(default_factory=list)
    confidence: float = 1.0
    review_status: ReviewStatus = ReviewStatus.OPEN
    resolution_note: str = ""
    suggested_action: str = ""

    def to_dict(self) -> dict:
        return {
            "finding_id": self.finding_id,
            "case_id": self.case_id,
            "rule": {"id": self.rule_id, "version": self.rule_version},
            "template": {"id": self.template_id, "version": self.template_version},
            "severity": self.severity.value,
            "summary": self.summary,
            "explanation": self.explanation,
            "confidence": self.confidence,
            "review_status": self.review_status.value,
            "suggested_action": self.suggested_action,
            "evidence": [
                {
                    "document_id": e.document_id,
                    "field_id": e.field_id,
                    "raw_value": e.raw_value,
                    "normalised_value": e.normalised_value,
                    "page": e.page,
                }
                for e in self.evidence
            ],
        }


@dataclass
class CaseData:
    """What the engine is given: which documents arrived and what was read."""

    case_id: str
    present_documents: set
    fields: list

    def get(self, document_id: str, field_id: str) -> Optional[ExtractedField]:
        return next(
            (f for f in self.fields
             if f.document_id == document_id and f.field_id == field_id),
            None,
        )


class RulesEngine:
    def __init__(self, template: CaseTemplate, today: Optional[date] = None):
        self.template = template
        self.today = today or date.today()

    # -- helpers ----------------------------------------------------------

    def _finding(self, rule: Rule, case: CaseData, **kw) -> Finding:
        return Finding(
            finding_id="F-" + uuid.uuid4().hex[:10],
            case_id=case.case_id,
            rule_id=rule.id,
            rule_version=rule.version,
            template_id=self.template.id,
            template_version=self.template.version,
            severity=rule.severity,
            **kw,
        )

    def _resolve_date(self, ef: ExtractedField, document_id: str, field_id: str):
        """Parse using the calendar the template declares for this field."""
        doc = self.template.document(document_id)
        tf = doc.field(field_id) if doc else None
        hint = tf.calendar if tf else "auto"
        return parse_date(ef.raw_value, hint)

    def _label(self, document_id: str) -> str:
        doc = self.template.document(document_id)
        return doc.label if doc else document_id

    @staticmethod
    def _a(noun: str) -> str:
        """Indefinite article, so messages read naturally to a reviewer."""
        return ("an " if noun[:1].lower() in "aeiou" else "a ") + noun

    # -- rule implementations ---------------------------------------------

    def _required_documents(self, rule: Rule, case: CaseData) -> Iterable[Finding]:
        for doc in self.template.required_documents:
            if doc.id in case.present_documents:
                continue
            yield self._finding(
                rule, case,
                summary=doc.label + " is missing",
                explanation=(
                    "The " + self.template.name + " requires "
                    + self._a(doc.label.lower())
                    + ", and no such document was found in this case."
                ),
                evidence=[EvidenceItem(doc.id, None, None, None)],
                suggested_action="Request the " + doc.label.lower() + " from the applicant.",
            )

    def _required_fields(self, rule: Rule, case: CaseData) -> Iterable[Finding]:
        for doc in self.template.documents:
            if doc.id not in case.present_documents:
                continue
            for tf in doc.fields:
                if not tf.required:
                    continue
                ef = case.get(doc.id, tf.id)
                if ef and ef.raw_value.strip():
                    continue
                yield self._finding(
                    rule, case,
                    summary=tf.label + " could not be read from the " + doc.label.lower(),
                    explanation=(
                        "No value for '" + tf.label + "' was extracted from the "
                        + doc.label.lower() + ". This is usually a document-quality "
                        "problem rather than a missing detail."
                    ),
                    evidence=[EvidenceItem(doc.id, tf.id, None, None,
                                           ef.page if ef else None)],
                    suggested_action=(
                        "Check the document image and re-upload a clearer copy, "
                        "or enter the value by hand."
                    ),
                )

    def _cross_document_match(self, rule: Rule, case: CaseData) -> Iterable[Finding]:
        present = [d for d in rule.documents if d in case.present_documents]
        pairs = [(d, case.get(d, rule.field)) for d in present]
        pairs = [(d, ef) for d, ef in pairs if ef and ef.raw_value.strip()]
        if len(pairs) < 2:
            return  # nothing to compare against

        base_doc, base_ef = pairs[0]
        tf = self.template.document(base_doc).field(rule.field)
        field_label = tf.label if tf else rule.field
        ftype = tf.type.value if tf else "string"

        for other_doc, other_ef in pairs[1:]:
            confidence = min(base_ef.confidence, other_ef.confidence)

            if ftype == "name":
                result = compare_names(base_ef.raw_value, other_ef.raw_value,
                                       rule.match_threshold)
                if result.matched:
                    continue
                summary = "Possible " + field_label.lower() + " discrepancy between documents"
                explanation = (
                    "'" + base_ef.raw_value + "' on the " + self._label(base_doc).lower()
                    + " and '" + other_ef.raw_value + "' on the "
                    + self._label(other_doc).lower() + " scored " + str(result.score)
                    + "% similarity after transliteration, below the "
                    + str(rule.match_threshold) + "% threshold. This can be a genuine "
                    "mismatch, a spelling variation, or an OCR error."
                )
                norm_a, norm_b = result.canonical_a, result.canonical_b

            elif ftype == "date":
                a = self._resolve_date(base_ef, base_doc, rule.field)
                b = self._resolve_date(other_ef, other_doc, rule.field)
                if not (a.confident and b.confident):
                    yield self._finding(
                        rule, case,
                        summary=field_label + " could not be compared reliably",
                        explanation=(
                            "'" + base_ef.raw_value + "' and '" + other_ef.raw_value
                            + "' could not both be resolved to a definite calendar, so "
                            "they were not compared. Confirm the calendar used on each "
                            "document."
                        ),
                        evidence=[
                            EvidenceItem(base_doc, rule.field, base_ef.raw_value,
                                         str(a), base_ef.page),
                            EvidenceItem(other_doc, rule.field, other_ef.raw_value,
                                         str(b), other_ef.page),
                        ],
                        confidence=0.5,
                        suggested_action="Confirm which calendar each document uses.",
                    )
                    continue
                if a.gregorian == b.gregorian:
                    continue
                summary = field_label + " differs between documents"
                explanation = (
                    "The " + self._label(base_doc).lower() + " gives " + str(a.gregorian)
                    + " (written '" + base_ef.raw_value + "') and the "
                    + self._label(other_doc).lower() + " gives " + str(b.gregorian)
                    + " (written '" + other_ef.raw_value + "'), after converting both "
                    "to the Gregorian calendar."
                )
                norm_a, norm_b = str(a), str(b)

            else:
                if base_ef.raw_value.strip().casefold() == other_ef.raw_value.strip().casefold():
                    continue
                summary = field_label + " differs between documents"
                explanation = (
                    "'" + base_ef.raw_value + "' on the " + self._label(base_doc).lower()
                    + " does not match '" + other_ef.raw_value + "' on the "
                    + self._label(other_doc).lower() + "."
                )
                norm_a, norm_b = base_ef.raw_value, other_ef.raw_value

            yield self._finding(
                rule, case,
                summary=summary,
                explanation=explanation,
                evidence=[
                    EvidenceItem(base_doc, rule.field, base_ef.raw_value, norm_a, base_ef.page),
                    EvidenceItem(other_doc, rule.field, other_ef.raw_value, norm_b, other_ef.page),
                ],
                confidence=confidence,
                suggested_action="Compare the two documents and confirm which value is correct.",
            )

    def _not_expired(self, rule: Rule, case: CaseData) -> Iterable[Finding]:
        if rule.document not in case.present_documents:
            return
        ef = case.get(rule.document, rule.field)
        if not ef or not ef.raw_value.strip():
            return

        parsed = self._resolve_date(ef, rule.document, rule.field)
        label = self._label(rule.document)

        if not parsed.confident or parsed.gregorian is None:
            yield self._finding(
                rule, case,
                summary=label + " expiry date could not be read",
                explanation=(
                    "'" + ef.raw_value + "' could not be resolved to a definite date, "
                    "so validity was not checked."
                ),
                evidence=[EvidenceItem(rule.document, rule.field, ef.raw_value, None, ef.page)],
                confidence=0.5,
                suggested_action="Confirm the expiry date by hand.",
            )
            return

        days_left = (parsed.gregorian - self.today).days
        if days_left < 0:
            yield self._finding(
                rule, case,
                summary=label + " has expired",
                explanation=(
                    "The " + label.lower() + " expired on " + str(parsed.gregorian)
                    + ", " + str(abs(days_left)) + " days ago."
                ),
                evidence=[EvidenceItem(rule.document, rule.field, ef.raw_value,
                                       str(parsed), ef.page)],
                suggested_action="Request a renewed " + label.lower() + ".",
            )
        elif days_left < rule.min_validity_days:
            yield self._finding(
                rule, case,
                summary=label + " expires sooner than required",
                explanation=(
                    "The " + label.lower() + " expires on " + str(parsed.gregorian)
                    + ", in " + str(days_left) + " days. This workflow expects at least "
                    + str(rule.min_validity_days) + " days of validity."
                ),
                evidence=[EvidenceItem(rule.document, rule.field, ef.raw_value,
                                       str(parsed), ef.page)],
                suggested_action=(
                    "Check whether the receiving authority accepts " + str(days_left)
                    + " days, or request a renewal."
                ),
            )

    def _date_order(self, rule: Rule, case: CaseData) -> Iterable[Finding]:
        if rule.document not in case.present_documents:
            return
        a_ef = case.get(rule.document, rule.earlier)
        b_ef = case.get(rule.document, rule.later)
        if not (a_ef and b_ef):
            return

        a = self._resolve_date(a_ef, rule.document, rule.earlier)
        b = self._resolve_date(b_ef, rule.document, rule.later)
        if not (a.confident and b.confident):
            return
        if a.gregorian is None or b.gregorian is None or a.gregorian <= b.gregorian:
            return

        doc = self.template.document(rule.document)
        yield self._finding(
            rule, case,
            summary="Dates on the " + doc.label.lower() + " are out of order",
            explanation=(
                doc.field(rule.earlier).label + " (" + str(a.gregorian) + ") falls after "
                + doc.field(rule.later).label + " (" + str(b.gregorian) + ")."
            ),
            evidence=[
                EvidenceItem(rule.document, rule.earlier, a_ef.raw_value, str(a), a_ef.page),
                EvidenceItem(rule.document, rule.later, b_ef.raw_value, str(b), b_ef.page),
            ],
            suggested_action="Check the document; this is often an extraction error.",
        )

    # -- entry point -------------------------------------------------------

    def run(self, case: CaseData) -> list:
        handlers = {
            "required_documents": self._required_documents,
            "required_fields": self._required_fields,
            "cross_document_match": self._cross_document_match,
            "not_expired": self._not_expired,
            "date_order": self._date_order,
        }
        findings = []
        for rule in self.template.rules:
            handler = handlers.get(rule.type)
            if handler is None:
                continue
            findings.extend(handler(rule, case))

        order = {Severity.HIGH: 0, Severity.MEDIUM: 1, Severity.LOW: 2, Severity.INFO: 3}
        return sorted(findings, key=lambda f: order[f.severity])
