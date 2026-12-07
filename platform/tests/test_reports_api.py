"""
Reports, templates, case-list counts and run history.

The property under test for reports is immutability: generating twice
yields two retained versions, and a version's content does not change when
the case does afterwards. Tenant isolation is asserted on every new route.
"""
from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, insert

from app.config import settings
from app.db import table, transaction
from app.main import app

API = settings.API_PREFIX

PDF_BYTES = (
    b"%PDF-1.4\n"
    b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
    b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
    b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>\nendobj\n"
    b"trailer\n<< /Root 1 0 R >>\n%%EOF\n"
)


def _token(user_id: str, email: str) -> str:
    return jwt.encode(
        {"userId": user_id, "email": email, "role": "lawyer",
         "exp": datetime.now(timezone.utc) + timedelta(minutes=15)},
        settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM,
    )


@pytest.fixture(scope="module")
def world():
    """Two organizations; alpha has a reviewer and an applicant, beta a reviewer."""
    orgs, users, members = table("organizations"), table("users"), table("organization_members")
    suffix = uuid.uuid4().hex[:8]
    created: dict[str, str] = {}

    def make_user(conn, org_id, label, role):
        user_id = conn.execute(
            insert(users).values(email=f"{label}-{suffix}@test.invalid",
                                 password_hash="x", role="lawyer")
            .returning(users.c.id)
        ).scalar_one()
        conn.execute(insert(members).values(organization_id=org_id, user_id=user_id, role=role))
        created[f"{label}_user"] = str(user_id)
        created[f"{label}_token"] = _token(str(user_id), f"{label}-{suffix}@test.invalid")

    with transaction() as conn:
        for label in ("alpha", "beta"):
            org_id = conn.execute(
                insert(orgs).values(name=f"Rep {label} {suffix}", slug=f"rep-{label}-{suffix}")
                .returning(orgs.c.id)
            ).scalar_one()
            created[f"{label}_org"] = str(org_id)
            make_user(conn, org_id, label, "reviewer")
        make_user(conn, created["alpha_org"], "alpha_applicant", "applicant")

    yield created

    audit = table("audit_logs")
    with transaction() as conn:
        for label in ("alpha", "beta"):
            org_id = created[f"{label}_org"]
            conn.execute(delete(audit).where(audit.c.organization_id == org_id))
            conn.execute(delete(orgs).where(orgs.c.id == org_id))
        for key in ("alpha_user", "beta_user", "alpha_applicant_user"):
            conn.execute(delete(users).where(users.c.id == created[key]))


@pytest.fixture(scope="module")
def client():
    return TestClient(app)


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def _seed_case(client, token) -> str:
    case = client.post(f"{API}/cases", json={"subject_name": "Report Subject"},
                       headers=auth(token)).json()
    cid = case["id"]
    client.post(
        f"{API}/cases/{cid}/documents",
        data={"document_type": "passport"},
        files={"file": ("passport.pdf", PDF_BYTES, "application/pdf")},
        headers=auth(token),
    )
    client.put(
        f"{API}/cases/{cid}/fields",
        json=[
            {"document_type": "passport", "field_key": "full_name", "raw_value": "Abebe Bikila"},
            {"document_type": "passport", "field_key": "expiry_date", "raw_value": "2020-01-01"},
        ],
        headers=auth(token),
    )
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=rep-{uuid.uuid4().hex[:6]}",
                headers=auth(token))
    return cid


# --- templates -------------------------------------------------------------

def test_templates_require_auth(client):
    assert client.get(f"{API}/templates").status_code == 401


def test_templates_expose_documents_and_rules(client, world):
    body = client.get(f"{API}/templates", headers=auth(world["alpha_token"])).json()
    visa = next(t for t in body["items"] if t["key"] == "visa-pack")
    assert visa["version"] >= 1
    doc_ids = {d["id"] for d in visa["documents"]}
    assert {"passport", "academic_transcript", "bank_statement", "admission_letter"} <= doc_ids
    passport = next(d for d in visa["documents"] if d["id"] == "passport")
    assert passport["required"] is True
    assert any(f["id"] == "expiry_date" and f["type"] == "date" for f in passport["fields"])
    assert any(r["id"] == "VP-001" for r in visa["rules"])


# --- case list counts ------------------------------------------------------

def test_case_list_carries_open_and_high_counts(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    items = client.get(f"{API}/cases", headers=auth(token)).json()["items"]
    row = next(i for i in items if i["id"] == cid)
    assert row["document_count"] == 1
    assert row["open_findings"] > 0
    # Missing required documents (VP-001) are high severity.
    assert row["high_open_findings"] > 0
    assert row["high_open_findings"] <= row["open_findings"]


def test_case_list_counts_drop_after_a_decision(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    before = next(i for i in client.get(f"{API}/cases", headers=auth(token)).json()["items"]
                  if i["id"] == cid)["open_findings"]
    finding = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"][0]
    client.post(f"{API}/findings/{finding['id']}/decision",
                json={"action": "confirm"}, headers=auth(token))
    after = next(i for i in client.get(f"{API}/cases", headers=auth(token)).json()["items"]
                 if i["id"] == cid)["open_findings"]
    assert after == before - 1


# --- run history -----------------------------------------------------------

def test_run_history_is_listed_newest_first_without_operator_detail(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/runs?idempotency_key=h2-{uuid.uuid4().hex[:6]}",
                headers=auth(token))
    runs = client.get(f"{API}/cases/{cid}/runs", headers=auth(token)).json()["items"]
    assert len(runs) == 2
    assert all(r["state"] == "succeeded" for r in runs)
    assert runs[0]["created_at"] >= runs[1]["created_at"]
    assert "failure_detail" not in runs[0]


def test_run_history_is_tenant_scoped(client, world):
    cid = _seed_case(client, world["alpha_token"])
    assert client.get(f"{API}/cases/{cid}/runs", headers=auth(world["beta_token"])).status_code == 404


# --- reports ---------------------------------------------------------------

def test_report_records_versions_findings_and_decisions(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    finding = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"][0]
    client.post(f"{API}/findings/{finding['id']}/decision",
                json={"action": "dismiss", "reason": "Checked with the applicant."},
                headers=auth(token))

    r = client.post(f"{API}/cases/{cid}/reports", headers=auth(token))
    assert r.status_code == 201
    body = r.json()
    assert body["version"] == 1
    content = body["content"]

    assert content["case"]["id"] == cid
    assert content["engine"]["template_key"] == "visa-pack"
    assert content["engine"]["version"] is not None
    assert len(content["documents"]) == 1
    assert len(content["documents"][0]["content_hash"]) == 64

    reported = next(f for f in content["findings"] if f["id"] == finding["id"])
    assert reported["review_status"] == "dismissed"
    assert reported["rule"]["version"] >= 1
    assert reported["decisions"][-1]["action"] == "dismissed"
    assert reported["decisions"][-1]["reason"] == "Checked with the applicant."
    assert "not decisions" in content["notice"]

    # Operational secrets never travel in a customer-facing document.
    assert "storage_key" not in str(content)


def test_each_generation_is_a_new_immutable_version(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)

    first = client.post(f"{API}/cases/{cid}/reports", headers=auth(token)).json()
    # Change the case afterwards: a decision on a finding.
    finding = client.get(f"{API}/cases/{cid}/findings", headers=auth(token)).json()["items"][0]
    client.post(f"{API}/findings/{finding['id']}/decision",
                json={"action": "confirm"}, headers=auth(token))
    second = client.post(f"{API}/cases/{cid}/reports", headers=auth(token)).json()

    assert (first["version"], second["version"]) == (1, 2)
    assert first["id"] != second["id"]

    listed = client.get(f"{API}/cases/{cid}/reports", headers=auth(token)).json()["items"]
    assert [r["version"] for r in listed] == [2, 1]

    # Version 1 re-read later still says what it said at generation time.
    v1 = client.get(f"{API}/reports/{first['id']}", headers=auth(token)).json()
    v1_status = next(f for f in v1["content"]["findings"] if f["id"] == finding["id"])["review_status"]
    v2_status = next(f for f in second["content"]["findings"] if f["id"] == finding["id"])["review_status"]
    assert v1_status == "open" and v2_status == "confirmed"


def test_only_reviewers_generate_reports(client, world):
    cid = _seed_case(client, world["alpha_token"])
    r = client.post(f"{API}/cases/{cid}/reports", headers=auth(world["alpha_applicant_token"]))
    assert r.status_code == 403
    assert r.json()["detail"]["code"] == "forbidden"


def test_reports_are_tenant_scoped(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    report = client.post(f"{API}/cases/{cid}/reports", headers=auth(token)).json()

    beta = world["beta_token"]
    assert client.post(f"{API}/cases/{cid}/reports", headers=auth(beta)).status_code == 404
    assert client.get(f"{API}/cases/{cid}/reports", headers=auth(beta)).status_code == 404
    assert client.get(f"{API}/reports/{report['id']}", headers=auth(beta)).status_code == 404


def test_report_generation_is_audited(client, world):
    token = world["alpha_token"]
    cid = _seed_case(client, token)
    client.post(f"{API}/cases/{cid}/reports", headers=auth(token))
    audit = table("audit_logs")
    from sqlalchemy import select
    with transaction() as conn:
        actions = conn.execute(
            select(audit.c.action_type).where(audit.c.organization_id == world["alpha_org"])
        ).scalars().all()
    assert "report.generated" in actions
