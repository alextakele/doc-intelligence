"""
Case template schema.

A case template is configuration, not code: it declares which documents a
pack must contain, which fields are extracted from each, and which
deterministic rules run over them. Adding a customer segment means adding a
template file.

Templates are versioned. A finding records the template and rule version
that produced it, so a report stays reproducible after rules change.
"""

from __future__ import annotations

from enum import Enum
from pathlib import Path
from typing import Literal, Optional

import yaml
from pydantic import BaseModel, Field, field_validator


class Severity(str, Enum):
    HIGH = "high"
    MEDIUM = "medium"
    LOW = "low"
    INFO = "info"


class FieldType(str, Enum):
    NAME = "name"
    DATE = "date"
    STRING = "string"
    NUMBER = "number"


class TemplateField(BaseModel):
    id: str
    label: str
    type: FieldType = FieldType.STRING
    #: Which calendar this field's dates are written in. Declaring it here
    #: removes the Ethiopian/Gregorian ambiguity that cannot be resolved
    #: from a bare four-digit year.
    calendar: Literal["gregorian", "ethiopic", "auto"] = "auto"
    required: bool = True


class TemplateDocument(BaseModel):
    id: str
    label: str
    required: bool = True
    description: str = ""
    fields: list[TemplateField] = Field(default_factory=list)

    def field(self, field_id: str) -> Optional[TemplateField]:
        return next((f for f in self.fields if f.id == field_id), None)


class Rule(BaseModel):
    """
    A single deterministic check.

    `type` selects the checker in the rules engine; the remaining keys are
    its arguments. Every rule carries its own version so a finding can name
    the exact logic that produced it.
    """
    id: str
    type: Literal[
        "required_documents",
        "required_fields",
        "cross_document_match",
        "not_expired",
        "date_order",
    ]
    version: int = 1
    severity: Severity = Severity.MEDIUM
    description: str = ""

    # arguments, by rule type
    documents: list[str] = Field(default_factory=list)
    document: Optional[str] = None
    field: Optional[str] = None
    earlier: Optional[str] = None
    later: Optional[str] = None
    min_validity_days: int = 0
    match_threshold: float = 85.0

    @field_validator("id")
    @classmethod
    def _non_empty_id(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("rule id cannot be empty")
        return v


class CaseTemplate(BaseModel):
    id: str
    version: int
    name: str
    description: str = ""
    documents: list[TemplateDocument]
    rules: list[Rule]

    def document(self, document_id: str) -> Optional[TemplateDocument]:
        return next((d for d in self.documents if d.id == document_id), None)

    @property
    def required_documents(self) -> list[TemplateDocument]:
        return [d for d in self.documents if d.required]

    @field_validator("rules")
    @classmethod
    def _unique_rule_ids(cls, rules: list[Rule]) -> list[Rule]:
        seen = [r.id for r in rules]
        duplicates = {r for r in seen if seen.count(r) > 1}
        if duplicates:
            raise ValueError(f"duplicate rule ids: {sorted(duplicates)}")
        return rules

    def validate_references(self) -> list[str]:
        """Return human-readable problems with document/field references."""
        problems: list[str] = []
        known_docs = {d.id for d in self.documents}
        for rule in self.rules:
            for doc_id in [*rule.documents, rule.document] :
                if doc_id and doc_id not in known_docs:
                    problems.append(f"rule {rule.id} references unknown document '{doc_id}'")
            for doc_id in rule.documents or ([rule.document] if rule.document else []):
                doc = self.document(doc_id)
                for field_id in (rule.field, rule.earlier, rule.later):
                    if doc and field_id and not doc.field(field_id):
                        problems.append(
                            f"rule {rule.id} references unknown field '{field_id}' on '{doc_id}'"
                        )
        return problems


TEMPLATE_DIR = Path(__file__).parent


def load_template(path: str | Path) -> CaseTemplate:
    data = yaml.safe_load(Path(path).read_text(encoding="utf-8"))
    template = CaseTemplate.model_validate(data)
    problems = template.validate_references()
    if problems:
        raise ValueError(f"template '{template.id}' is inconsistent: " + "; ".join(problems))
    return template


def load_all_templates() -> dict[str, CaseTemplate]:
    out: dict[str, CaseTemplate] = {}
    for f in sorted(TEMPLATE_DIR.glob("*.yaml")):
        t = load_template(f)
        out[t.id] = t
    return out
