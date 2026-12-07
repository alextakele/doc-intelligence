-- ============================================================================
-- NIIS PostgreSQL Database Schema - Simplified
-- Production-Grade Schema for Hybrid Agentic RAG Immigration System
-- ============================================================================

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1️⃣ CORE USER & ACCESS CONTROL SCHEMA
-- ============================================================================

-- Users table: Stores all platform users (simplified)
-- Names live on user_profiles (first_name/last_name), not here. This matches
-- the live database; an earlier revision of this file declared a
-- users.full_name column that the running database never had.
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role VARCHAR(20) NOT NULL DEFAULT 'applicant' CHECK (role IN ('applicant','lawyer','officer','admin')),
    email VARCHAR(255) UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    is_verified BOOLEAN DEFAULT FALSE,
    is_active BOOLEAN DEFAULT TRUE,
    mfa_enabled BOOLEAN DEFAULT FALSE,
    mfa_secret TEXT,
    last_login_at TIMESTAMP,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- User profiles: Optional additional information (can be filled later)
CREATE TABLE user_profiles (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    first_name VARCHAR(100),
    last_name VARCHAR(100),
    phone_number VARCHAR(50),
    nationality VARCHAR(100),
    date_of_birth DATE,
    address_line1 VARCHAR(255),
    address_line2 VARCHAR(255),
    city VARCHAR(100),
    state VARCHAR(100),
    postal_code VARCHAR(20),
    country VARCHAR(100),
    profile_photo_url TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Refresh tokens for JWT authentication
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    token TEXT UNIQUE NOT NULL,
    expires_at TIMESTAMP NOT NULL,
    created_at TIMESTAMP DEFAULT NOW(),
    revoked_at TIMESTAMP
);

-- ============================================================================
-- 2️⃣ CASE MANAGEMENT SCHEMA
-- ============================================================================

-- Cases: Core case management
CREATE TABLE cases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_number VARCHAR(50) UNIQUE NOT NULL,
    applicant_id UUID REFERENCES users(id),
    lawyer_id UUID REFERENCES users(id),
    officer_id UUID REFERENCES users(id),
    country_of_origin VARCHAR(100),
    case_type VARCHAR(50) CHECK (case_type IN ('asylum','refugee','humanitarian','family_based','employment_based')),
    status VARCHAR(50) DEFAULT 'draft' CHECK (status IN ('draft','submitted','under_review','pending_documents','interview_scheduled','approved','rejected','appealed')),
    risk_score NUMERIC(5,2),
    risk_level VARCHAR(20) CHECK (risk_level IN ('low','medium','high','critical')),
    submission_status VARCHAR(50) DEFAULT 'not_submitted',
    filing_deadline DATE,
    interview_date TIMESTAMP,
    decision_date DATE,
    notes TEXT,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Case status history: Audit trail for case status changes
CREATE TABLE case_status_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    previous_status VARCHAR(50),
    new_status VARCHAR(50),
    changed_by UUID REFERENCES users(id),
    reason TEXT,
    changed_at TIMESTAMP DEFAULT NOW()
);

-- Case notes: Comments and notes on cases
CREATE TABLE case_notes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    note_type VARCHAR(50) CHECK (note_type IN ('general','legal','administrative','internal')),
    content TEXT NOT NULL,
    is_private BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================================
-- 3️⃣ DOCUMENT STORAGE & VERIFICATION
-- ============================================================================

-- Documents: File metadata and verification status
CREATE TABLE documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    uploaded_by UUID REFERENCES users(id),
    file_name VARCHAR(255) NOT NULL,
    file_path TEXT NOT NULL,
    file_size BIGINT,
    mime_type VARCHAR(100),
    document_type VARCHAR(100) CHECK (document_type IN ('passport','birth_certificate','police_clearance','medical_report','affidavit','evidence','form_i589','supporting_document','other')),
    extracted_text TEXT,
    ocr_confidence NUMERIC(5,2),
    verification_status VARCHAR(50) DEFAULT 'pending' CHECK (verification_status IN ('pending','verified','rejected','requires_review')),
    face_match_score NUMERIC(5,2),
    is_encrypted BOOLEAN DEFAULT FALSE,
    encryption_key_id VARCHAR(255),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Document verification logs: Audit trail for document verification
CREATE TABLE document_verification_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    verified_by UUID REFERENCES users(id),
    verification_result VARCHAR(50) CHECK (verification_result IN ('approved','rejected','flagged')),
    verification_method VARCHAR(50) CHECK (verification_method IN ('manual','ocr','face_recognition','automated')),
    confidence_score NUMERIC(5,2),
    notes TEXT,
    verified_at TIMESTAMP DEFAULT NOW()
);

-- Document versions: Track document revisions
CREATE TABLE document_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    version_number INTEGER NOT NULL,
    file_path TEXT NOT NULL,
    uploaded_by UUID REFERENCES users(id),
    change_description TEXT,
    created_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================================
-- 4️⃣ RAG KNOWLEDGE BASE SCHEMA
-- ============================================================================

-- RAG documents: Source documents for knowledge base
CREATE TABLE rag_documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    source TEXT,
    source_url TEXT,
    country_tag VARCHAR(100),
    document_type VARCHAR(100) CHECK (document_type IN ('law','regulation','policy','guideline','case_law','form_instruction','country_condition','other')),
    version INTEGER DEFAULT 1,
    is_active BOOLEAN DEFAULT TRUE,
    effective_date DATE,
    expiration_date DATE,
    content_hash VARCHAR(64),
    created_at TIMESTAMP DEFAULT NOW(),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- RAG chunks: Chunked text with embeddings
CREATE TABLE rag_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rag_document_id UUID REFERENCES rag_documents(id) ON DELETE CASCADE,
    chunk_index INTEGER NOT NULL,
    chunk_text TEXT NOT NULL,
    embedding_id VARCHAR(255),
    embedding_model VARCHAR(100),
    metadata JSONB,
    token_count INTEGER,
    created_at TIMESTAMP DEFAULT NOW()
);

-- Index metadata for filtering
CREATE INDEX idx_rag_chunks_metadata ON rag_chunks USING GIN (metadata);
CREATE INDEX idx_rag_chunks_document ON rag_chunks(rag_document_id);

-- ============================================================================
-- 5️⃣ AI INTERACTION & AUDIT LOGGING
-- ============================================================================

-- AI queries: User queries to the AI system
CREATE TABLE ai_queries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    case_id UUID REFERENCES cases(id),
    query_text TEXT NOT NULL,
    query_type VARCHAR(50) CHECK (query_type IN ('case_specific','general','legal_advice','procedural','document_help')),
    routed_to VARCHAR(20) CHECK (routed_to IN ('RAG','GENERAL','HYBRID')),
    classification_confidence NUMERIC(5,2),
    language VARCHAR(10) DEFAULT 'en',
    created_at TIMESTAMP DEFAULT NOW()
);

-- AI responses: Responses from the AI system
CREATE TABLE ai_responses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query_id UUID REFERENCES ai_queries(id) ON DELETE CASCADE,
    response_text TEXT,
    confidence_score NUMERIC(5,2),
    sources JSONB,
    tool_used VARCHAR(100),
    model_version VARCHAR(50),
    tokens_used INTEGER,
    response_time_ms INTEGER,
    created_at TIMESTAMP DEFAULT NOW()
);

-- AI feedback: User feedback on AI responses
CREATE TABLE ai_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    response_id UUID REFERENCES ai_responses(id) ON DELETE CASCADE,
    user_id UUID REFERENCES users(id),
    rating INTEGER CHECK (rating BETWEEN 1 AND 5),
    feedback_text TEXT,
    is_helpful BOOLEAN,
    created_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================================
-- 6️⃣ AGENTIC TOOL EXECUTION LOGS
-- ============================================================================

-- Agent tool executions: Log of all tool executions
CREATE TABLE agent_tool_executions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    query_id UUID REFERENCES ai_queries(id) ON DELETE CASCADE,
    tool_name VARCHAR(100),
    tool_category VARCHAR(50) CHECK (tool_category IN ('document_search','case_lookup','form_generation','risk_assessment','translation','other')),
    input_payload JSONB,
    output_payload JSONB,
    execution_status VARCHAR(50) CHECK (execution_status IN ('success','failure','timeout','error')),
    execution_time_ms INTEGER,
    error_message TEXT,
    executed_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================================
-- 7️⃣ RISK PREDICTION MODULE
-- ============================================================================

-- Risk predictions: ML model predictions for cases
CREATE TABLE risk_predictions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    approval_probability NUMERIC(5,4),
    risk_level VARCHAR(20) CHECK (risk_level IN ('low','medium','high','critical')),
    risk_factors JSONB,
    model_version VARCHAR(50),
    model_confidence NUMERIC(5,4),
    prediction_date TIMESTAMP DEFAULT NOW(),
    created_at TIMESTAMP DEFAULT NOW()
);

-- Risk factors: Individual risk factors for cases
CREATE TABLE risk_factors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    case_id UUID REFERENCES cases(id) ON DELETE CASCADE,
    factor_type VARCHAR(100),
    factor_value TEXT,
    weight NUMERIC(5,4),
    impact VARCHAR(20) CHECK (impact IN ('positive','negative','neutral')),
    created_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================================
-- 8️⃣ SECURITY & AUDIT TRAIL
-- ============================================================================

-- Audit logs: Complete audit trail of all actions
CREATE TABLE audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    action_type VARCHAR(100) NOT NULL,
    entity_type VARCHAR(100),
    entity_id UUID,
    old_values JSONB,
    new_values JSONB,
    ip_address VARCHAR(50),
    user_agent TEXT,
    request_id VARCHAR(100),
    created_at TIMESTAMP DEFAULT NOW()
);

-- Security events: Security-related events
CREATE TABLE security_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id),
    event_type VARCHAR(100) CHECK (event_type IN ('login_success','login_failure','password_change','mfa_enabled','mfa_disabled','suspicious_activity','account_locked')),
    ip_address VARCHAR(50),
    user_agent TEXT,
    details JSONB,
    severity VARCHAR(20) CHECK (severity IN ('low','medium','high','critical')),
    created_at TIMESTAMP DEFAULT NOW()
);

-- ============================================================================
-- 9️⃣ SYSTEM CONFIGURATION
-- ============================================================================

-- System settings: Application configuration
CREATE TABLE system_settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    key VARCHAR(100) UNIQUE NOT NULL,
    value TEXT,
    value_type VARCHAR(20) CHECK (value_type IN ('string','number','boolean','json')),
    description TEXT,
    is_sensitive BOOLEAN DEFAULT FALSE,
    updated_by UUID REFERENCES users(id),
    updated_at TIMESTAMP DEFAULT NOW()
);

-- Insert default system settings
INSERT INTO system_settings (key, value, value_type, description) VALUES
('rag_similarity_threshold', '0.75', 'number', 'Minimum similarity score for RAG retrieval'),
('classification_threshold', '0.80', 'number', 'Minimum confidence for query classification'),
('max_top_k', '5', 'number', 'Maximum number of RAG results to retrieve'),
('embedding_model_version', 'text-embedding-004', 'string', 'Current embedding model version'),
('max_file_size_mb', '10', 'number', 'Maximum file upload size in MB'),
('session_timeout_minutes', '30', 'number', 'Session timeout in minutes'),
('max_login_attempts', '5', 'number', 'Maximum failed login attempts before lockout'),
('lockout_duration_minutes', '15', 'number', 'Account lockout duration in minutes');

-- ============================================================================
-- 🔟 PERFORMANCE INDEXES
-- ============================================================================

-- Users indexes
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_role ON users(role);
CREATE INDEX idx_users_is_active ON users(is_active);

-- Cases indexes
CREATE INDEX idx_cases_applicant ON cases(applicant_id);
CREATE INDEX idx_cases_lawyer ON cases(lawyer_id);
CREATE INDEX idx_cases_officer ON cases(officer_id);
CREATE INDEX idx_cases_status ON cases(status);
CREATE INDEX idx_cases_case_number ON cases(case_number);
CREATE INDEX idx_cases_created_at ON cases(created_at DESC);

-- Documents indexes
CREATE INDEX idx_documents_case ON documents(case_id);
CREATE INDEX idx_documents_uploaded_by ON documents(uploaded_by);
CREATE INDEX idx_documents_type ON documents(document_type);
CREATE INDEX idx_documents_verification_status ON documents(verification_status);

-- AI queries indexes
CREATE INDEX idx_ai_queries_user ON ai_queries(user_id);
CREATE INDEX idx_ai_queries_case ON ai_queries(case_id);
CREATE INDEX idx_ai_queries_created_at ON ai_queries(created_at DESC);

-- AI responses indexes
CREATE INDEX idx_ai_responses_query ON ai_responses(query_id);

-- Audit logs indexes
CREATE INDEX idx_audit_logs_user ON audit_logs(user_id);
CREATE INDEX idx_audit_logs_entity ON audit_logs(entity_type, entity_id);
CREATE INDEX idx_audit_logs_created_at ON audit_logs(created_at DESC);

-- RAG documents indexes
CREATE INDEX idx_rag_documents_active ON rag_documents(is_active);
CREATE INDEX idx_rag_documents_country ON rag_documents(country_tag);
CREATE INDEX idx_rag_documents_type ON rag_documents(document_type);

-- ============================================================================
-- 🔐 ROW LEVEL SECURITY (Multi-Tenant)
-- ============================================================================

-- Enable RLS on sensitive tables
ALTER TABLE cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE case_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_queries ENABLE ROW LEVEL SECURITY;

-- Policy: Applicants can only see their own cases
CREATE POLICY applicant_case_policy ON cases
    FOR SELECT
    USING (
        applicant_id = current_setting('app.current_user_id', true)::UUID
        AND current_setting('app.current_user_role', true) = 'applicant'
    );

-- Policy: Lawyers can see their assigned cases
CREATE POLICY lawyer_case_policy ON cases
    FOR SELECT
    USING (
        lawyer_id = current_setting('app.current_user_id', true)::UUID
        AND current_setting('app.current_user_role', true) = 'lawyer'
    );

-- Policy: Officers can see cases assigned to them
CREATE POLICY officer_case_policy ON cases
    FOR SELECT
    USING (
        officer_id = current_setting('app.current_user_id', true)::UUID
        AND current_setting('app.current_user_role', true) = 'officer'
    );

-- Policy: Admins can see all cases
CREATE POLICY admin_case_policy ON cases
    FOR ALL
    USING (current_setting('app.current_user_role', true) = 'admin');

-- ============================================================================
-- 🔄 TRIGGERS FOR AUTOMATIC UPDATES
-- ============================================================================

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger to tables with updated_at
CREATE TRIGGER update_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_user_profiles_updated_at BEFORE UPDATE ON user_profiles
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_cases_updated_at BEFORE UPDATE ON cases
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_documents_updated_at BEFORE UPDATE ON documents
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

CREATE TRIGGER update_rag_documents_updated_at BEFORE UPDATE ON rag_documents
    FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- Function to create audit log on case status change
CREATE OR REPLACE FUNCTION log_case_status_change()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.status IS DISTINCT FROM NEW.status THEN
        INSERT INTO case_status_history (case_id, previous_status, new_status, changed_by)
        VALUES (NEW.id, OLD.status, NEW.status, current_setting('app.current_user_id', true)::UUID);
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply trigger for case status changes
CREATE TRIGGER log_case_status_change_trigger AFTER UPDATE ON cases
    FOR EACH ROW EXECUTE FUNCTION log_case_status_change();

-- ============================================================================
-- 📊 VIEWS FOR COMMON QUERIES
-- ============================================================================

-- View: Case summary with user details
CREATE VIEW case_summary AS
SELECT 
    c.id,
    c.case_number,
    c.status,
    c.case_type,
    c.risk_level,
    c.created_at,
    c.updated_at,
    a.email as applicant_email,
    ap.first_name as applicant_first_name,
    ap.last_name as applicant_last_name,
    l.email as lawyer_email,
    lp.first_name as lawyer_first_name,
    lp.last_name as lawyer_last_name,
    o.email as officer_email,
    op.first_name as officer_first_name,
    op.last_name as officer_last_name
FROM cases c
LEFT JOIN users a ON c.applicant_id = a.id
LEFT JOIN user_profiles ap ON a.id = ap.user_id
LEFT JOIN users l ON c.lawyer_id = l.id
LEFT JOIN user_profiles lp ON l.id = lp.user_id
LEFT JOIN users o ON c.officer_id = o.id
LEFT JOIN user_profiles op ON o.id = op.user_id;

-- View: Document statistics per case
CREATE VIEW case_document_stats AS
SELECT 
    case_id,
    COUNT(*) as total_documents,
    COUNT(*) FILTER (WHERE verification_status = 'verified') as verified_documents,
    COUNT(*) FILTER (WHERE verification_status = 'pending') as pending_documents,
    COUNT(*) FILTER (WHERE verification_status = 'rejected') as rejected_documents
FROM documents
GROUP BY case_id;

-- ============================================================================
-- ✅ SCHEMA COMPLETE
-- ============================================================================

-- Grant permissions (adjust as needed for your environment)
-- GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO niis_app_user;
-- GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA 