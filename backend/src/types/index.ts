// ============================================================================
// Type Definitions for NIIS Backend
// ============================================================================

export enum UserRole {
  APPLICANT = 'applicant',
  LAWYER = 'lawyer',
  OFFICER = 'officer',
  ADMIN = 'admin',
}

export enum CaseStatus {
  DRAFT = 'draft',
  SUBMITTED = 'submitted',
  UNDER_REVIEW = 'under_review',
  PENDING_DOCUMENTS = 'pending_documents',
  INTERVIEW_SCHEDULED = 'interview_scheduled',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  APPEALED = 'appealed',
}

export enum CaseType {
  ASYLUM = 'asylum',
  REFUGEE = 'refugee',
  HUMANITARIAN = 'humanitarian',
  FAMILY_BASED = 'family_based',
  EMPLOYMENT_BASED = 'employment_based',
}

export enum DocumentType {
  PASSPORT = 'passport',
  NATIONAL_ID = 'national_id',
  BIRTH_CERTIFICATE = 'birth_certificate',
  POLICE_CLEARANCE = 'police_clearance',
  MEDICAL_REPORT = 'medical_report',
  AFFIDAVIT = 'affidavit',
  EVIDENCE = 'evidence',
  FORM_I589 = 'form_i589',
  SUPPORTING_DOCUMENT = 'supporting_document',
  OTHER = 'other',
}

export enum DocumentStatus {
  PENDING = 'pending',
  ANALYZED = 'analyzed',
  PENDING_REVIEW = 'pending_review',
  APPROVED = 'approved',
  REJECTED = 'rejected',
}

export enum VerificationStatus {
  PENDING = 'pending',
  VERIFIED = 'verified',
  REJECTED = 'rejected',
  REQUIRES_REVIEW = 'requires_review',
}

export enum RiskLevel {
  LOW = 'low',
  MEDIUM = 'medium',
  HIGH = 'high',
  CRITICAL = 'critical',
}

export enum QueryRouting {
  RAG = 'RAG',
  GENERAL = 'GENERAL',
  HYBRID = 'HYBRID',
}

// User Types
export interface User {
  id: string;
  role: UserRole;
  email: string;
  /**
   * Declared in database/schema.sql:18 but ABSENT from the live `users`
   * table, so this is undefined at runtime. Display names come from
   * user_profiles.first_name/last_name. Optional until the schema drift is
   * resolved one way or the other.
   */
  full_name?: string;
  password_hash: string;
  is_verified: boolean;
  is_active: boolean;
  mfa_enabled: boolean;
  mfa_secret?: string;
  last_login_at?: Date;
  created_at: Date;
  updated_at: Date;
}

export interface UserProfile {
  user_id: string;
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  nationality?: string;
  date_of_birth?: Date;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  postal_code?: string;
  country?: string;
  profile_photo_url?: string;
  created_at: Date;
  updated_at: Date;
}

// Case Types
export interface Case {
  id: string;
  case_number: string;
  applicant_id: string;
  lawyer_id?: string;
  officer_id?: string;
  country_of_origin?: string;
  case_type: CaseType;
  status: CaseStatus;
  risk_score?: number;
  risk_level?: RiskLevel;
  submission_status: string;
  filing_deadline?: Date;
  interview_date?: Date;
  decision_date?: Date;
  notes?: string;
  created_at: Date;
  updated_at: Date;
}

// Document Types
export interface Document {
  id: string;
  case_id: string;
  uploaded_by: string;
  file_name: string;
  file_path: string;
  file_size?: number;
  mime_type?: string;
  document_type: DocumentType;
  extracted_text?: string;
  ocr_confidence?: number;
  verification_status: VerificationStatus;
  face_match_score?: number;
  is_encrypted: boolean;
  encryption_key_id?: string;
  created_at: Date;
  updated_at: Date;
}

// RAG Types
export interface RAGDocument {
  id: string;
  title: string;
  source?: string;
  source_url?: string;
  country_tag?: string;
  document_type: string;
  version: number;
  is_active: boolean;
  effective_date?: Date;
  expiration_date?: Date;
  content_hash?: string;
  created_at: Date;
  updated_at: Date;
}

export interface RAGChunk {
  id: string;
  rag_document_id: string;
  chunk_index: number;
  chunk_text: string;
  embedding_id?: string;
  embedding_model?: string;
  metadata?: Record<string, any>;
  token_count?: number;
  created_at: Date;
}

// AI Types
export interface AIQuery {
  id: string;
  user_id: string;
  case_id?: string;
  query_text: string;
  query_type: string;
  routed_to: QueryRouting;
  classification_confidence?: number;
  language: string;
  created_at: Date;
}

export interface AIResponse {
  id: string;
  query_id: string;
  response_text: string;
  confidence_score?: number;
  sources?: Record<string, any>;
  tool_used?: string;
  model_version?: string;
  tokens_used?: number;
  response_time_ms?: number;
  created_at: Date;
}

// Request/Response Types
export interface LoginRequest {
  email: string;
  password: string;
}

export interface RegisterRequest {
  email: string;
  password: string;
  role: UserRole;
  first_name: string;
  last_name: string;
}

export interface AuthResponse {
  user: Omit<User, 'password_hash'>;
  profile?: UserProfile | null;
  /** Tenant the account belongs to; null only for legacy accounts with no membership. */
  organization?: { id: string; name: string; role: string } | null;
  access_token: string;
  refresh_token: string;
}

export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  message?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// JWT Payload
export interface JWTPayload {
  userId: string;
  email: string;
  role: UserRole;
  iat?: number;
  exp?: number;
}

// Query Parameters
export interface QueryParams {
  page?: number;
  limit?: number;
  sort?: string;
  order?: 'asc' | 'desc';
  search?: string;
  filter?: Record<string, any>;
}

// Audit Log
export interface AuditLog {
  id: string;
  user_id?: string;
  action_type: string;
  entity_type?: string;
  entity_id?: string;
  old_values?: Record<string, any>;
  new_values?: Record<string, any>;
  ip_address?: string;
  user_agent?: string;
  request_id?: string;
  created_at: Date;
}

// Risk Prediction
export interface RiskPrediction {
  id: string;
  case_id: string;
  approval_probability: number;
  risk_level: RiskLevel;
  risk_factors?: Record<string, any>;
  model_version: string;
  model_confidence: number;
  prediction_date: Date;
  created_at: Date;
}

// System Settings
export interface SystemSetting {
  id: string;
  key: string;
  value: string;
  value_type: 'string' | 'number' | 'boolean' | 'json';
  description?: string;
  is_sensitive: boolean;
  updated_by?: string;
  updated_at: Date;
}
