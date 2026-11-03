"""
End-to-end API tests against a real PostgreSQL database.

These exercise the workflow the product exists to deliver: create a case,
upload documents, record fields, run the deterministic rules, and let a
reviewer decide. The most important tests here are the negative ones --
cross-tenant reads, unauthenticated access, and decisions surviving a re-run.

Test data lives in two throwaway organizations created in setup and removed
in teardown. No pre-existing row is modified.
"""

from __future__ import annotations

import os
import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, insert, select, text

from app.config import settings
from app.db import table, transaction
from app.main import app

API = settings.API_PREFIX

# A minimal real PDF, so upload exercises genuine magic-byte detection
# rather than a stubbed-out check.
PDF_BYTES = (
    b"%PDF-1.4\n"
    b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
    b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
    b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n"
    b"trailer\n<< /Root 1 0 R >>\n%%EOF\n"
)


def _token(user_id: str, email: str) -> str:
    return jwt.encode(
        {
            "userId": user_id,
            "email": email,
            "role": "lawyer",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
        },
        settings.JWT_SECRET,
        algorithm=settings.JWT_ALGORITHM,
    )


@pytest.fixture(scope="module")
def world():
    """Two isolated organizations, each with one reviewer."""
    orgs, users, members = table("organizations"), table("users"), table("organization_members")
    suffix = uuid.uuid4().hex[:8]
    created: dict[str, str] = {}

    with transaction() as conn:
        for label in ("alpha", "beta"):
            org_id = conn.execute(
                insert(orgs)
                .values(name=f"Test {label} {suffix}", slug=f"test-{label}-{suffix}")
                .returning(orgs.c.id)
            ).scalar_one()
            user_id = conn.execute(
                insert(users)
                .values(
                    # NB: the live users table has no full_name column, though
                    # database/schema.sql declares one. Names live in
                    # user_profiles. See REPOSITORY_AUDIT.md.
                    email=f"{label}-{suffix}@test.invalid",
                    password_hash="x",  # never used; these accounts cannot log in
                    role="lawyer",
                )
                .returning(users.c.id)
            ).scalar_one()
            conn.execute(
                insert(members).values(
                    organization_id=org_id, user_id=user_id, role="reviewer"
                )
            )
            created[f"{label}_org"] = str(org_id)
            created[f"{label}_user"] = str(user_id)
            created[f"{label}_token"] = _token(str(user_id), f"{label}-{suffix}@test.invalid")

    yield created

    # Remove only what this module created. audit_logs deliberately has no
    # ON DELETE CASCADE -- an audit trail should not vanish because someone
    # deleted an organization -- so test rows are cleared explicitly.
    audit = table("audit_logs")
    with transaction() as conn:
        for label in ("alpha", "beta"):
            org_id = created[f"{label}_org"]
            conn.execute(delete(audit).where(audit.c.organization_id == org_id))
            conn.execute(delete(orgs).where(orgs.c.id == org_id))
            conn.execute(delete(users).where(users.c.id == created[f"{label}_user"]))


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


# --- health ---------------------------------------------------------------

def test_health_needs_no_auth(client):
    assert client.get("/health").status_code == 200


def test_ready_reports_database(client):
    body = client.get("/ready").json()
    assert body["status"] == "ready" and body["database"] == "connected"


# --- authentication -------------------------------------------------------

def test_unauthenticated_request_is_rejected(client):
    assert client.get(f"{API}/cases").status_code == 401


def test_garbage_token_is_rejected(client):
    r = client.get(f"{API}/cases", headers=auth("not-a-token"))
    assert r.status_code == 401


def test_token_signed_with_the_wrong_secret_is_rejected(client, world):
    forged = jwt.encode(
        {
            "userId": world["alpha_user"],
            "email": "x@test.invalid",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
        },
        "the-wrong-secret",
        algorithm="HS256",
    )
    assert client.get(f"{API}/cases", headers=auth(forged)).status_code == 401


def test_expired_token_is_rejected(client, world):
    stale = jwt.encode(
        {
            "userId": world["alpha_user"],
            "email": "x@test.invalid",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
        },
        settings.JWT_SECRET,
        algorithm="HS256",
    )
    assert client.get(f"{API}/cases", headers=auth(stale)).status_code == 401


def test_me_reports_the_resolved_tenant(client, world):
    body = client.get(f"{API}/me", headers=auth(world["alpha_token"])).json()
    assert body["organization_id"] == world["alpha_org"]
    assert body["role"] == "reviewer" and body["can_review"] is True


# --- tenant isolation -----------------------------------------------------

def test_a_case_is_invisible_to_another_tenant(client, world):
    created = client.post(
        f"{API}/cases", json={"subject_name": "Alpha Subject"},
        headers=auth(world["alpha_token"]),
    ).json()

    # Beta knows the exact id and still must not see it.
    r = client.get(f"{API}/cases/{created['id']}", headers=auth(world["beta_token"]))
    assert r.status_code == 404, "another tenant's case must not be readable"
    assert r.json()["detail"]["code"] == "not_found"


def test_listing_never_includes_another_tenant(client, world):
    client.post(f"{API}/cases", json={"subject_name": "Alpha Only"},
                headers=auth(world["alpha_token"]))
    beta_items = client.get(f"{API}/cases", headers=auth(world["beta_token"])).json()["items"]
    assert all(i["subject_name"] != "Alpha Only" for i in beta_items)


def test_upload_to_another_tenants_case_is_refused(client, world):
    case = client.post(f"{API}/cases", json={"subject_name": "Alpha"},
                       headers=auth(world["alpha_token"])).json()
    r = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("p.pdf", PDF_BYTES, "application/pdf")},
        headers=auth(world["beta_token"]),
    )
    assert r.status_code == 404


# --- upload ---------------------------------------------------------------

def test_upload_records_hash_size_and_detected_type(client, world):
    case = client.post(f"{API}/cases", json={"subject_name": "Upload"},
                       headers=auth(world["alpha_token"])).json()
    r = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("passport.pdf", PDF_BYTES, "application/pdf")},
        headers=auth(world["alpha_token"]),
    )
    assert r.status_code == 201
    body = r.json()
    assert len(body["content_hash"]) == 64
    assert body["detected_mime"] == "application/pdf"
    assert body["size"] == len(PDF_BYTES)
    assert body["version"] == 1
    assert "storage_key" not in body, "internal storage keys must not be exposed"


def test_content_type_is_detected_not_trusted(client, world):
    """A file claiming to be a PDF but containing something else is refused."""
    case = client.post(f"{API}/cases", json={"subject_name": "Spoof"},
                       headers=auth(world["alpha_token"])).json()
    r = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("evil.pdf", b"MZ\x90\x00 this is an executable", "application/pdf")},
        headers=auth(world["alpha_token"]),
    )
    assert r.status_code == 415
    assert r.json()["detail"]["code"] == "unsupported_file"


def test_reupload_creates_a_new_version_not_an_overwrite(client, world):
    case = client.post(f"{API}/cases", json={"subject_name": "Versions"},
                       headers=auth(world["alpha_token"])).json()
    for _ in range(2):
        client.post(
            f"{API}/cases/{case['id']}/documents",
            data={"document_type": "passport"},
            files={"file": ("p.pdf", PDF_BYTES + b"% edit\n", "application/pdf")},
            headers=auth(world["alpha_token"]),
        )
    second = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("p2.pdf", PDF_BYTES + b"% different\n", "application/pdf")},
        headers=auth(world["alpha_token"]),
    ).json()
    assert second["version"] == 3


def test_download_is_scoped_to_the_tenant(client, world):
    case = client.post(f"{API}/cases", json={"subject_name": "Download"},
                       headers=auth(world["alpha_token"])).json()
    up = client.post(
        f"{API}/cases/{case['id']}/documents",
        data={"document_type": "passport"},
        files={"file": ("p.pdf", PDF_BYTES, "application/pdf")},
        headers=auth(world["alpha_token"]),
    ).json()

    ok = client.get(f"{API}/documents/{up['version_id']}/content",
                    headers=auth(world["alpha_token"]))
    assert ok.status_code == 200 and ok.content.startswith(b"%PDF-")

    denied = client.get(f"{API}/documents/{up['version_id']}/content",
                        headers=auth(world["beta_token"]))
    assert denied.status_code == 404


# --- the full workflow ----------------------------------------------------

def _seed_case(client, token) -> str:
    """A case with a passport and transcript whose names disagree."""
    case = client.post(f"{API}/cases", json={"subject_name": "Abebe Bikila"},
                       headers=auth(token)).json()
    cid = case["id"]
    for doc_type in ("passport", "academic_transcript"):
        client.post(
            f"{API}/cases/{cid}/documents",
            data={"document_type": doc_type},
            files={"file": (f"{doc_type}.pdf", PDF_BYTES, "application/pdf")},
            headers=auth(token),
        )
    client.put(
        f"{API}/cases/{cid}/fields",
        json=[
            {"document_type": "passport", "field_key": "full_name",
             "raw_value": "Abebe Bikila", "page": 1},
            {"document_type": "passport", "field_key": "date_of_birth",
             "raw_value": "1990-04-12", "page": 1},
            {"document_type": "passport", "field_key": "passport_number",
             "raw_value": "EP1234567", "page": 1},
            {"document_type": "passport", "field_key": "expiry_date",
             "raw_value": "2031-01-01", "page": 1},
            {"document_type": "academic_transcript", "field_key": "full_name",
             "raw_value": "Tirunesh Dibaba", "page": 1},
            {"document_type": "academic_transcript", "field_key": "institution",
             "raw_value": "Addis Ababa University", "page": 1},
            {"document_type": "academic_transcript", "field_key": "award_date",
             "raw_value": "2014-10-15", "page": 1},
        ],
        headers=auth(token),
    )
    return cid


def test_fields_for_an_unuploaded_document_are_refused(client, world):
    case = client.post(f"{API}/cases", json={"subject_name": "NoDocs"},
                       headers=auth(world["alpha_token"])).json()
    r = client.put(
        f"{API}/cases/{case['id']}/fields",
        json=[{"document_type": "passport", "field_key": "full_name",
               "raw_value": "X"}],
        headers=auth(world["alpha_token"]),
    )
    assert r.status_code == 422
    assert r.json()["detail"]["code"] == "unknown_document"


def test_run_produces_evidence_linked_findings(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)

    run = client.post(f"{API}/cases/{cid}/runs?idempotency_key=run-1",
                      headers=auth(token))
    assert run.status_code == 202
    assert run.json()["state"] == "succeeded"
    assert run.json()["findings_created"] > 0

    findings = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"]
    assert findings, "a pack missing documents and with mismatched names must flag"

    # Missing required documents are reported.
    assert any(f["rule"]["id"] == "VP-001" for f in findings)
    # The name mismatch is reported with both values as evidence.
    mismatch = next(f for f in findings if f["rule"]["id"] == "VP-003")
    values = {e["raw_value"] for e in mismatch["evidence"]}
    assert "Abebe Bikila" in values and "Tirunesh Dibaba" in values
    assert mismatch["origin"] == "deterministic"
    assert mismatch["rule"]["version"] >= 1 and mismatch["template"]["key"] == "visa-pack"

    # Findings are observations, never verdicts.
    for f in findings:
        text_blob = f"{f['summary']} {f['explanation']}".lower()
        for banned in ("fraud", "forged", "rejected", "approved", "fake"):
            assert banned not in text_blob


def test_findings_are_ordered_most_severe_first(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=order-1", headers=auth(token))
    items = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"]
    rank = {"high": 0, "medium": 1, "low": 2, "info": 3}
    order = [rank[i["severity"]] for i in items]
    assert order == sorted(order)


def test_repeating_a_run_is_idempotent(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    key = f"dup-{uuid.uuid4().hex[:6]}"

    first = client.post(f"{API}/cases/{cid}/runs?idempotency_key={key}",
                        headers=auth(token)).json()
    again = client.post(f"{API}/cases/{cid}/runs?idempotency_key={key}",
                        headers=auth(token)).json()

    assert again["deduplicated"] is True
    assert str(again["id"]) == str(first["id"])

    count = len(client.get(f"{API}/cases/{cid}/findings",
                           headers=auth(token)).json()["items"])
    assert count == first["findings_created"], "duplicate delivery must not duplicate findings"


# --- reviewer decisions ---------------------------------------------------

def test_dismissing_requires_a_reason(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=dec-{uuid.uuid4().hex[:6]}",
                headers=auth(token))
    finding = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"][0]

    bad = client.post(f"{API}/findings/{finding['id']}/decision",
                      json={"action": "dismiss"}, headers=auth(token))
    assert bad.status_code == 422
    assert bad.json()["detail"]["code"] == "reason_required"

    good = client.post(
        f"{API}/findings/{finding['id']}/decision",
        json={"action": "dismiss", "reason": "Verified against the original by phone."},
        headers=auth(token),
    )
    assert good.status_code == 200
    assert good.json()["review_status"] == "dismissed"


def test_decision_history_is_preserved(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=hist-{uuid.uuid4().hex[:6]}",
                headers=auth(token))
    finding = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"][0]

    client.post(f"{API}/findings/{finding['id']}/decision",
                json={"action": "confirm"}, headers=auth(token))
    client.post(f"{API}/findings/{finding['id']}/decision",
                json={"action": "dismiss", "reason": "Resolved with the applicant."},
                headers=auth(token))

    history = client.get(f"{API}/findings/{finding['id']}/decisions",
                         headers=auth(token)).json()["items"]
    assert [h["action"] for h in history] == ["confirmed", "dismissed"]
    assert history[1]["previous_status"] == "confirmed"


def test_another_tenant_cannot_decide(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=x-{uuid.uuid4().hex[:6]}",
                headers=auth(token))
    finding = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"][0]

    r = client.post(f"{API}/findings/{finding['id']}/decision",
                    json={"action": "confirm"}, headers=auth(world["beta_token"]))
    assert r.status_code == 404


def test_reprocessing_preserves_a_reviewer_decision(client, world):
    """The point of the dedupe key: a re-run must not undo human work."""
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=r1-{uuid.uuid4().hex[:6]}",
                headers=auth(token))
    finding = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"][0]
    client.post(
        f"{API}/findings/{finding['id']}/decision",
        json={"action": "dismiss", "reason": "Checked manually."},
        headers=auth(token),
    )

    client.post(f"{API}/cases/{cid}/runs?idempotency_key=r2-{uuid.uuid4().hex[:6]}",
                headers=auth(token))

    after = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"]
    same = next(f for f in after if f["id"] == finding["id"])
    assert same["review_status"] == "dismissed", "a re-run must not reopen a decided finding"


# --- audit ----------------------------------------------------------------

def test_every_mutation_writes_an_audit_row(client, world):
    token = world["alpha_token"]
    audit = table("audit_logs")
    org = world["alpha_org"]

    with transaction() as conn:
        before = conn.execute(
            select(text("count(*)")).select_from(audit).where(audit.c.organization_id == org)
        ).scalar_one()

    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=aud-{uuid.uuid4().hex[:6]}",
                headers=auth(token))

    with transaction() as conn:
        rows = conn.execute(
            select(audit.c.action_type).where(audit.c.organization_id == org)
        ).scalars().all()

    assert len(rows) > before
    for expected in ("case.created", "document.uploaded", "processing.run_completed"):
        assert expected in rows, f"missing audit event: {expected}"
