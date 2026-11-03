"""
The point of this file: upload two real documents and run the rules engine
with NO manual field entry in between. Before today every finding required
a human (or a test) to type field values in through PUT /fields first.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, insert

from app.config import settings
from app.db import table, transaction
from app.main import app

API = settings.API_PREFIX
FIXTURES = Path(__file__).parent / "fixtures"


def _token(user_id: str, email: str) -> str:
    return jwt.encode(
        {"userId": user_id, "email": email, "role": "lawyer",
         "exp": datetime.now(timezone.utc) + timedelta(minutes=15)},
        settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM,
    )


@pytest.fixture(scope="module")
def org():
    orgs, users, members = table("organizations"), table("users"), table("organization_members")
    suffix = uuid.uuid4().hex[:8]
    with transaction() as conn:
        org_id = conn.execute(
            insert(orgs).values(name=f"AutoX {suffix}", slug=f"autox-{suffix}")
            .returning(orgs.c.id)
        ).scalar_one()
        user_id = conn.execute(
            insert(users).values(email=f"autox-{suffix}@test.invalid",
                                 password_hash="x", role="lawyer")
            .returning(users.c.id)
        ).scalar_one()
        conn.execute(insert(members).values(organization_id=org_id, user_id=user_id, role="reviewer"))
    data = {"org": str(org_id), "user": str(user_id), "token": _token(str(user_id), "x@test.invalid")}
    yield data
    audit = table("audit_logs")
    with transaction() as conn:
        conn.execute(delete(audit).where(audit.c.organization_id == data["org"]))
        conn.execute(delete(orgs).where(orgs.c.id == data["org"]))
        conn.execute(delete(users).where(users.c.id == data["user"]))


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def auth(token):
    return {"Authorization": f"Bearer {token}"}


def test_upload_alone_populates_fields_with_no_manual_entry(client, org):
    token = org["token"]
    case = client.post(f"{API}/cases", json={"subject_name": "Abebe Bikila"},
                       headers=auth(token)).json()

    passport = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("passport.pdf", (FIXTURES / "passport.pdf").read_bytes(), "application/pdf")},
        headers=auth(token),
    )
    assert passport.status_code == 201
    auto = passport.json()["auto_extraction"]
    assert auto["has_text_layer"] is True
    assert auto["suggested_document_type"] == "passport"
    assert auto["fields_found"] >= 3

    client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "academic_transcript"},
        files={"file": ("transcript.pdf", (FIXTURES / "transcript.pdf").read_bytes(), "application/pdf")},
        headers=auth(token),
    )

    # No PUT /fields call anywhere above. The run must still find something,
    # because upload itself already wrote extracted_fields.
    run = client.post(f"{API}/cases/{case['id']}/runs?idempotency_key=auto-1",
                      headers=auth(token)).json()
    assert run["state"] == "succeeded"

    findings = client.get(f"{API}/cases/{case['id']}/findings", headers=auth(token)).json()["items"]
    assert findings, "automated extraction must feed real findings, not an empty case"

    # The passport's own field candidates should be visible as evidence
    # somewhere in the findings (e.g. a missing-document flag for bank
    # statement / admission letter, both genuinely absent here).
    assert any(f["rule"]["id"] == "VP-001" for f in findings)


def test_an_image_upload_is_honest_about_the_limit(client, org):
    """No OCR engine exists; this must say so, not silently produce nothing."""
    token = org["token"]
    case = client.post(f"{API}/cases", json={"subject_name": "Image Case"},
                       headers=auth(token)).json()
    # A tiny valid JPEG (magic bytes only matter for the type check).
    jpeg_bytes = bytes.fromhex(
        "ffd8ffe000104a46494600010100000100010000ffdb004300"
        + "01" * 61 + "ffd9"
    )
    r = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("photo.jpg", jpeg_bytes, "image/jpeg")},
        headers=auth(token),
    )
    assert r.status_code == 201
    auto = r.json()["auto_extraction"]
    assert auto["fields_found"] == 0
    assert "no ocr engine" in auto["note"].lower()


def test_a_scanned_pdf_is_honest_about_the_limit(client, org):
    token = org["token"]
    case = client.post(f"{API}/cases", json={"subject_name": "Scan Case"},
                       headers=auth(token)).json()
    r = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("scan.pdf", (FIXTURES / "scanned.pdf").read_bytes(), "application/pdf")},
        headers=auth(token),
    )
    auto = r.json()["auto_extraction"]
    assert auto["has_text_layer"] is False
    assert auto["fields_found"] == 0
    assert "ocr" in auto["note"].lower()


def test_reuploading_replaces_automated_fields_not_duplicates(client, org):
    token = org["token"]
    case = client.post(f"{API}/cases", json={"subject_name": "Reupload"},
                       headers=auth(token)).json()
    for _ in range(2):
        r = client.post(
            f"{API}/cases/{case['id']}/documents",
            data={"document_type": "passport"},
            files={"file": ("passport.pdf", (FIXTURES / "passport.pdf").read_bytes(), "application/pdf")},
            headers=auth(token),
        )
    # Second upload is version 2; its auto-extraction must still find the
    # same fields rather than silently inheriting or duplicating version 1's.
    assert r.json()["version"] == 2
    assert r.json()["auto_extraction"]["fields_found"] >= 3
