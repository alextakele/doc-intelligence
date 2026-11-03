-- ============================================================================
-- 001_review_platform.sql
--
-- Adds the entities the AI Document Review Platform needs, per
-- docs/DATA_MODEL_AND_PROVENANCE.md. Additive only: no existing table is
-- dropped, no column is removed or retyped, and no existing row is deleted.
--
-- Existing tables are adapted rather than duplicated:
--   users, cases, documents, document_versions, audit_logs  -> tenant column
--   audit_logs                                              -> already the
--     right shape (actor, action, entity, old/new values, request id)
--
-- Rollback: database/migrations/001_review_platform_rollback.sql
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS organizations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        VARCHAR(255) NOT NULL,
    slug        VARCHAR(100) UNIQUE NOT NULL,
    is_active   BOOLEAN NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Role is scoped to the organization, not global to the user, so one person
-- can be a reviewer for one consultancy and a supervisor at another.
CREATE TABLE IF NOT EXISTS organization_members (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            VARCHAR(20) NOT NULL
                    CHECK (role IN ('applicant','reviewer','supervisor','admin')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_org_members_user ON organization_members(user_id);
CREATE INDEX IF NOT EXISTS idx_org_members_org  ON organization_members(organization_id);

-- Tenant scope on existing records. Nullable for now so the migration cannot
-- fail on legacy rows; backfilled below and tightened in a later migration
-- once every row is known to belong to an organization.
ALTER TABLE cases       ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id);
ALTER TABLE documents   ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id);
ALTER TABLE audit_logs  ADD COLUMN IF NOT EXISTS organization_id UUID REFERENCES organizations(id);

CREATE INDEX IF NOT EXISTS idx_cases_org      ON cases(organization_id);
CREATE INDEX IF NOT EXISTS idx_documents_org  ON documents(organization_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org ON audit_logs(organization_id);

-- ---------------------------------------------------------------------------
-- Case templates (versioned configuration, not code)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS case_templates (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID REFERENCES organizations(id) ON DELETE CASCADE,
    template_key    VARCHAR(100) NOT NULL,
    version         INTEGER NOT NULL,
    name            VARCHAR(255) NOT NULL,
    definition      JSONB NOT NULL,
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, template_key, version)
);

-- ---------------------------------------------------------------------------
-- Review cases
--
-- A separate table from the legacy `cases`, which holds 8 rows of NIIS
-- immigration data with a different shape (country_of_origin, case_type
-- constrained to asylum/refugee/...). Mixing the two would mean either
-- loosening that CHECK or writing meaningless values. The legacy table is
-- left untouched.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS review_cases (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    reference           VARCHAR(50) NOT NULL,
    template_id         UUID REFERENCES case_templates(id),
    subject_name        VARCHAR(255),
    status              VARCHAR(30) NOT NULL DEFAULT 'open'
                        CHECK (status IN ('open','awaiting_documents','in_review',
                                          'correction_requested','reviewed','closed')),
    created_by          UUID REFERENCES users(id),
    assigned_reviewer   UUID REFERENCES users(id),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, reference)
);
CREATE INDEX IF NOT EXISTS idx_review_cases_org_status ON review_cases(organization_id, status);

-- ---------------------------------------------------------------------------
-- Documents and immutable versions
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS case_documents (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    case_id          UUID NOT NULL REFERENCES review_cases(id) ON DELETE CASCADE,
    document_type    VARCHAR(100) NOT NULL,
    display_name     VARCHAR(255),
    current_version  INTEGER NOT NULL DEFAULT 1,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_case_documents_case ON case_documents(case_id);

-- Original bytes are immutable. A re-upload creates a new version row; the
-- previous object is never overwritten.
CREATE TABLE IF NOT EXISTS case_document_versions (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id     UUID NOT NULL REFERENCES case_documents(id) ON DELETE CASCADE,
    version_number  INTEGER NOT NULL,
    storage_key     TEXT NOT NULL,
    content_hash    CHAR(64) NOT NULL,
    file_size       BIGINT NOT NULL,
    detected_mime   VARCHAR(100) NOT NULL,
    declared_mime   VARCHAR(100),
    original_name   VARCHAR(255),
    page_count      INTEGER,
    uploaded_by     UUID REFERENCES users(id),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (document_id, version_number)
);
CREATE INDEX IF NOT EXISTS idx_cdv_hash ON case_document_versions(content_hash);

-- ---------------------------------------------------------------------------
-- Processing runs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS processing_runs (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    case_id          UUID NOT NULL REFERENCES review_cases(id) ON DELETE CASCADE,
    -- Repeated delivery of the same job must not duplicate findings.
    idempotency_key  VARCHAR(100) NOT NULL,
    state            VARCHAR(30) NOT NULL DEFAULT 'queued'
                     CHECK (state IN ('queued','running','retrying','succeeded',
                                      'partially_reviewable','failed','cancelled')),
    engine           VARCHAR(50)  NOT NULL DEFAULT 'deterministic-rules',
    engine_version   VARCHAR(50),
    template_key     VARCHAR(100),
    template_version INTEGER,
    failure_code     VARCHAR(50),
    failure_detail   TEXT,
    started_at       TIMESTAMPTZ,
    finished_at      TIMESTAMPTZ,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS idx_runs_case ON processing_runs(case_id);

-- ---------------------------------------------------------------------------
-- Extracted fields, with provenance
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS extracted_fields (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id     UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    case_id             UUID NOT NULL REFERENCES review_cases(id) ON DELETE CASCADE,
    document_version_id UUID NOT NULL REFERENCES case_document_versions(id) ON DELETE CASCADE,
    run_id              UUID REFERENCES processing_runs(id) ON DELETE SET NULL,
    field_key           VARCHAR(100) NOT NULL,
    raw_value           TEXT,
    normalized_value    TEXT,
    -- Where on the page the value came from, when the engine can say.
    page                INTEGER,
    bbox                JSONB,
    raw_span            TEXT,
    extraction_method   VARCHAR(30) NOT NULL DEFAULT 'manual'
                        CHECK (extraction_method IN ('manual','ocr','model','template')),
    engine_version      VARCHAR(50),
    confidence          NUMERIC(5,4),
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fields_case ON extracted_fields(case_id, field_key);

-- ---------------------------------------------------------------------------
-- Findings
--
-- A finding is an observation with evidence, never a decision. Status
-- vocabulary is deliberately cautious.
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS findings (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id   UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    case_id           UUID NOT NULL REFERENCES review_cases(id) ON DELETE CASCADE,
    run_id            UUID REFERENCES processing_runs(id) ON DELETE SET NULL,
    rule_id           VARCHAR(50) NOT NULL,
    rule_version      INTEGER NOT NULL,
    template_key      VARCHAR(100),
    template_version  INTEGER,
    severity          VARCHAR(10) NOT NULL CHECK (severity IN ('high','medium','low','info')),
    summary           TEXT NOT NULL,
    explanation       TEXT NOT NULL,
    suggested_action  TEXT,
    confidence        NUMERIC(5,4),
    origin            VARCHAR(30) NOT NULL DEFAULT 'deterministic'
                      CHECK (origin IN ('deterministic','model_assisted','external_verification')),
    evidence          JSONB NOT NULL DEFAULT '[]'::jsonb,
    review_status     VARCHAR(30) NOT NULL DEFAULT 'open'
                      CHECK (review_status IN ('open','confirmed','dismissed',
                                               'correction_requested','resolved')),
    -- Stable across re-runs so reprocessing updates rather than duplicates.
    dedupe_key        VARCHAR(200) NOT NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (case_id, dedupe_key)
);
CREATE INDEX IF NOT EXISTS idx_findings_case ON findings(case_id, severity);

-- ---------------------------------------------------------------------------
-- Reviewer decisions and correction requests
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reviewer_decisions (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    finding_id       UUID NOT NULL REFERENCES findings(id) ON DELETE CASCADE,
    reviewer_id      UUID NOT NULL REFERENCES users(id),
    action           VARCHAR(30) NOT NULL
                     CHECK (action IN ('confirmed','dismissed','correction_requested','resolved')),
    reason           TEXT,
    previous_status  VARCHAR(30),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_decisions_finding ON reviewer_decisions(finding_id);

CREATE TABLE IF NOT EXISTS correction_requests (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    case_id          UUID NOT NULL REFERENCES review_cases(id) ON DELETE CASCADE,
    finding_id       UUID REFERENCES findings(id) ON DELETE SET NULL,
    requested_by     UUID NOT NULL REFERENCES users(id),
    message          TEXT NOT NULL,
    status           VARCHAR(20) NOT NULL DEFAULT 'open'
                     CHECK (status IN ('open','fulfilled','cancelled')),
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at      TIMESTAMPTZ
);

-- ---------------------------------------------------------------------------
-- Reports (immutable versions)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS reports (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id  UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    case_id          UUID NOT NULL REFERENCES review_cases(id) ON DELETE CASCADE,
    version          INTEGER NOT NULL,
    generated_by     UUID REFERENCES users(id),
    -- Records exactly which template and rule versions produced it.
    content          JSONB NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (case_id, version)
);

-- ---------------------------------------------------------------------------
-- Backfill: one organization so existing users remain usable
-- ---------------------------------------------------------------------------

INSERT INTO organizations (name, slug)
SELECT 'Default Organization', 'default'
WHERE NOT EXISTS (SELECT 1 FROM organizations WHERE slug = 'default');

-- Existing users join it. Legacy NIIS roles map onto the review vocabulary:
-- lawyer and officer both review files; admin stays admin.
INSERT INTO organization_members (organization_id, user_id, role)
SELECT o.id,
       u.id,
       CASE u.role
            WHEN 'admin'   THEN 'admin'
            WHEN 'officer' THEN 'supervisor'
            WHEN 'lawyer'  THEN 'reviewer'
            ELSE 'applicant'
       END
FROM users u
CROSS JOIN organizations o
WHERE o.slug = 'default'
  AND NOT EXISTS (
      SELECT 1 FROM organization_members m
      WHERE m.user_id = u.id AND m.organization_id = o.id
  );

UPDATE cases      SET organization_id = (SELECT id FROM organizations WHERE slug='default')
WHERE organization_id IS NULL;
UPDATE documents  SET organization_id = (SELECT id FROM organizations WHERE slug='default')
WHERE organization_id IS NULL;

COMMIT;
