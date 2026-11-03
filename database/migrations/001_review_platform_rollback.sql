-- ============================================================================
-- Rollback for 001_review_platform.sql
--
-- Drops only what 001 created. Pre-existing tables (users, cases, documents,
-- document_versions, audit_logs) survive; the tenant columns added to them
-- are removed, which discards the backfilled default-organization reference
-- but no other data.
--
-- Review-platform data (cases, documents, findings, decisions, reports) IS
-- destroyed by this script. Take a dump first if any of it matters.
-- ============================================================================

BEGIN;

DROP TABLE IF EXISTS reports                CASCADE;
DROP TABLE IF EXISTS correction_requests    CASCADE;
DROP TABLE IF EXISTS reviewer_decisions     CASCADE;
DROP TABLE IF EXISTS findings               CASCADE;
DROP TABLE IF EXISTS extracted_fields       CASCADE;
DROP TABLE IF EXISTS processing_runs        CASCADE;
DROP TABLE IF EXISTS case_document_versions CASCADE;
DROP TABLE IF EXISTS case_documents         CASCADE;
DROP TABLE IF EXISTS review_cases           CASCADE;
DROP TABLE IF EXISTS case_templates         CASCADE;
DROP TABLE IF EXISTS organization_members   CASCADE;

ALTER TABLE cases      DROP COLUMN IF EXISTS organization_id;
ALTER TABLE documents  DROP COLUMN IF EXISTS organization_id;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS organization_id;

DROP TABLE IF EXISTS organizations CASCADE;

COMMIT;
