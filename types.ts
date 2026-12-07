// ---------------------------------------------------------------------------
// Identity
// ---------------------------------------------------------------------------

export enum UserRole {
  MEMBER = 'member',
  ADMIN = 'admin',
}

/** Organisation-scoped role as the review platform resolves it. */
export type PlatformRole = 'applicant' | 'reviewer' | 'supervisor' | 'admin';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  avatar?: string;
  phone?: string;
  orgName?: string;
  /** Tenant the review platform resolved for this account. */
  organizationId?: string;
  platformRole?: PlatformRole;
  /** Whether this account may confirm, dismiss or request corrections. */
  canReview?: boolean;
  profileVerified?: boolean;
  createdAt?: string;
}

export interface PlatformIdentity {
  user_id: string;
  email: string;
  organization_id: string;
  role: PlatformRole;
  can_review: boolean;
}

// ---------------------------------------------------------------------------
// Review platform resources (platform/app/api/routes.py)
// ---------------------------------------------------------------------------

export type CaseStatus =
  | 'open'
  | 'awaiting_documents'
  | 'in_review'
  | 'correction_requested'
  | 'reviewed'
  | 'closed';

export interface CaseSummary {
  id: string;
  reference: string;
  subject_name: string | null;
  status: CaseStatus;
  created_at: string;
  updated_at: string | null;
  template_key: string | null;
  template_version: number | null;
  /** Present on the list endpoint only. */
  document_count?: number;
  open_findings?: number;
  high_open_findings?: number;
}

export interface CaseDocument {
  document_id: string;
  document_type: string;
  display_name: string | null;
  version: number;
  version_id: string;
  content_hash: string;
  detected_mime: string;
  file_size: number;
  page_count: number | null;
}

export interface CaseDetail extends CaseSummary {
  documents: CaseDocument[];
  findings: Finding[];
}

export interface AutoExtraction {
  has_text_layer: boolean;
  suggested_document_type?: string | null;
  classification_confidence?: number;
  fields_found: number;
  fields?: { field_key: string; raw_value: string; page: number; confidence: number }[];
  note: string;
}

export interface UploadResult {
  document_id: string;
  document_type: string;
  version: number;
  version_id: string;
  content_hash: string;
  detected_mime: string;
  declared_mime: string | null;
  size: number;
  page_count: number | null;
  original_name: string | null;
  auto_extraction: AutoExtraction;
}

export type FindingSeverity = 'high' | 'medium' | 'low' | 'info';
export type ReviewStatus = 'open' | 'confirmed' | 'dismissed' | 'correction_requested' | 'resolved';
export type FindingOrigin = 'deterministic' | 'model_assisted' | 'external_verification';

export interface EvidenceItem {
  document_id: string;
  field_id: string | null;
  raw_value: string | null;
  normalised_value: string | null;
  page: number | null;
}

export interface Finding {
  id: string;
  rule: { id: string; version: number };
  template: { key: string; version: number };
  severity: FindingSeverity;
  summary: string;
  explanation: string;
  suggested_action: string | null;
  confidence: number | null;
  origin: FindingOrigin;
  evidence: EvidenceItem[];
  review_status: ReviewStatus;
  created_at: string;
}

export type DecisionAction = 'confirm' | 'dismiss' | 'request_correction' | 'resolve';

export interface DecisionRecord {
  action: ReviewStatus;
  reason: string | null;
  previous_status: string | null;
  created_at: string;
}

export type RunState =
  | 'queued'
  | 'running'
  | 'retrying'
  | 'succeeded'
  | 'partially_reviewable'
  | 'failed'
  | 'cancelled';

export interface ProcessingRun {
  id: string;
  state: RunState;
  engine: string;
  engine_version: string | null;
  template_key: string | null;
  template_version: number | null;
  failure_code?: string | null;
  started_at?: string | null;
  finished_at?: string | null;
  created_at?: string;
  deduplicated?: boolean;
  findings_created?: number;
  findings_updated?: number;
  findings_auto_resolved?: number;
}

export interface TemplateField {
  id: string;
  label: string;
  type: 'name' | 'date' | 'string' | 'number';
  required: boolean;
}

export interface TemplateDocument {
  id: string;
  label: string;
  required: boolean;
  description: string;
  fields: TemplateField[];
}

export interface CaseTemplate {
  key: string;
  version: number;
  name: string;
  description: string;
  documents: TemplateDocument[];
  rules: { id: string; type: string; version: number; severity: FindingSeverity; description: string }[];
}

export interface ReportSummary {
  id: string;
  version: number;
  generated_by: string | null;
  created_at: string;
}

export interface Report {
  id: string;
  case_id: string;
  version: number;
  created_at: string;
  content: Record<string, unknown> & {
    summary?: {
      documents: number;
      findings_total: number;
      findings_by_status: Record<string, number>;
      open_high_severity: number;
    };
  };
}

// ---------------------------------------------------------------------------
// Legacy browser-only workspace types.
//
// Used only by the biometric verification flow, which is retained on disk
// but not routed pending owner decision D2 (IMPLEMENTATION_BACKLOG.md).
// Nothing routed from App.tsx depends on these.
// ---------------------------------------------------------------------------

export enum DocumentType {
  PASSPORT = 'PASSPORT',
  NATIONAL_ID = 'NATIONAL_ID',
  DRIVERS_LICENSE = 'DRIVERS_LICENSE',
  INCORPORATION = 'INCORPORATION',
  CONTRACT = 'CONTRACT',
  INVOICE = 'INVOICE',
  BANK_STATEMENT = 'BANK_STATEMENT',
  TAX_FORM = 'TAX_FORM',
  EMPLOYMENT_LETTER = 'EMPLOYMENT_LETTER',
  UTILITY_BILL = 'UTILITY_BILL',
  COMPLIANCE = 'COMPLIANCE',
  OTHER = 'OTHER',
}

export enum DocumentStatus {
  UPLOADING = 'UPLOADING',
  PROCESSING = 'PROCESSING',
  ANALYZED = 'ANALYZED',
  VERIFIED = 'VERIFIED',
  REJECTED = 'REJECTED',
  PENDING_REVIEW = 'PENDING_REVIEW',
}

export enum VerificationStatus {
  NOT_STARTED = 'NOT_STARTED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  REQUIRES_RETRY = 'REQUIRES_RETRY',
}

export type LegacyFindingSeverity = 'info' | 'warning' | 'critical';
export type ReviewAction = 'accept' | 'request_reupload' | 'reject' | 'pending';
export type DocPack = 'kyc' | 'legal' | 'finance' | 'people' | 'general';

export interface ReviewFinding {
  id: string;
  severity: LegacyFindingSeverity;
  title: string;
  detail: string;
  field?: string;
}

export interface DocumentReview {
  summary: string;
  findings: ReviewFinding[];
  missingFields: string[];
  extractedFields: Record<string, string | number | boolean | null>;
  recommendedAction: ReviewAction;
  riskScore: number;
  confidence: number;
  completedAt: string;
}

export interface Document {
  id: string;
  type: DocumentType;
  pack: DocPack;
  name: string;
  url?: string;
  base64?: string;
  extractedData?: Record<string, unknown>;
  uploadDate: string;
  status: DocumentStatus;
  fileSize?: number;
  mimeType?: string;
  confidence?: number;
  humanDecision?: ReviewAction;
  reviewerNote?: string;
  aiAnalysis?: {
    quality: number;
    completeness: number;
    authenticity: number;
    fraudIndicators: string[];
  };
  review?: DocumentReview;
  version?: number;
}

export interface Notification {
  id: string;
  type: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS';
  title: string;
  message: string;
  date: string;
  read: boolean;
}

export interface VerificationSession {
  id: string;
  userId: string;
  documentId?: string;
  step: 1 | 2 | 3 | 4;
  idPhoto?: string;
  livePhoto?: string;
  videoFrames?: string[];
  confidence?: number;
  status: VerificationStatus;
  attempts?: number;
  lastAttempt?: string;
  failureReason?: string;
  biometricData?: {
    faceMatch: boolean;
    livenessDetected: boolean;
    documentAuthentic: boolean;
    overallScore: number;
    decision?: string;
    reasons?: string[];
  };
}

export interface Workspace {
  userId: string;
  orgName: string;
  documents: Document[];
  verification?: VerificationSession;
  notifications: Notification[];
  packReviews: Record<DocPack, PackReview | undefined>;
  updatedAt: string;
}

export interface PackReview {
  pack: DocPack;
  completeness: number;
  consistencyIssues: ReviewFinding[];
  overallRisk: number;
  summary: string;
  updatedAt: string;
}

export const IDENTITY_TYPES: DocumentType[] = [
  DocumentType.PASSPORT,
  DocumentType.NATIONAL_ID,
  DocumentType.DRIVERS_LICENSE,
];

export const DOC_TYPE_META: Record<DocumentType, { label: string; pack: DocPack; identity: boolean }> = {
  [DocumentType.PASSPORT]: { label: 'Passport', pack: 'kyc', identity: true },
  [DocumentType.NATIONAL_ID]: { label: 'National ID', pack: 'kyc', identity: true },
  [DocumentType.DRIVERS_LICENSE]: { label: "Driver's license", pack: 'kyc', identity: true },
  [DocumentType.INCORPORATION]: { label: 'Incorporation papers', pack: 'legal', identity: false },
  [DocumentType.CONTRACT]: { label: 'Contract', pack: 'legal', identity: false },
  [DocumentType.INVOICE]: { label: 'Invoice', pack: 'finance', identity: false },
  [DocumentType.BANK_STATEMENT]: { label: 'Bank statement', pack: 'finance', identity: false },
  [DocumentType.TAX_FORM]: { label: 'Tax form', pack: 'finance', identity: false },
  [DocumentType.EMPLOYMENT_LETTER]: { label: 'Employment letter', pack: 'people', identity: false },
  [DocumentType.UTILITY_BILL]: { label: 'Proof of address', pack: 'kyc', identity: false },
  [DocumentType.COMPLIANCE]: { label: 'Policy / compliance', pack: 'legal', identity: false },
  [DocumentType.OTHER]: { label: 'Other', pack: 'general', identity: false },
};

export const PACK_LABELS: Record<DocPack, string> = {
  kyc: 'Identity & KYC',
  legal: 'Legal & company',
  finance: 'Finance',
  people: 'People / HR',
  general: 'General',
};
