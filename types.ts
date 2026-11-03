export enum UserRole {
  MEMBER = 'member',
  ADMIN = 'admin',
}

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

export type FindingSeverity = 'info' | 'warning' | 'critical';
export type ReviewAction = 'accept' | 'request_reupload' | 'reject' | 'pending';
export type DocPack = 'kyc' | 'legal' | 'finance' | 'people' | 'general';

export interface User {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  avatar?: string;
  phone?: string;
  orgName?: string;
  profileVerified?: boolean;
  createdAt?: string;
}

export interface ReviewFinding {
  id: string;
  severity: FindingSeverity;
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
