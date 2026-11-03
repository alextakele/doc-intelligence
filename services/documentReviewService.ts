import {
  Document,
  DocumentStatus,
  DocumentType,
  DOC_TYPE_META,
  DocPack,
  IDENTITY_TYPES,
  PackReview,
  ReviewFinding,
  ReviewAction,
  User,
  VerificationSession,
  VerificationStatus,
  Workspace,
} from '../types';
import { DocumentProcessingService } from './documentProcessingService';
import {
  currentUser,
  loadWorkspace,
  pushNotification,
  saveWorkspace,
  setPackReview,
  setVerification,
} from './workspaceStore';

const processor = new DocumentProcessingService();

const REQUIRED_BY_PACK: Record<DocPack, DocumentType[]> = {
  kyc: [DocumentType.PASSPORT, DocumentType.NATIONAL_ID],
  legal: [DocumentType.CONTRACT, DocumentType.INCORPORATION],
  finance: [DocumentType.INVOICE, DocumentType.BANK_STATEMENT],
  people: [DocumentType.EMPLOYMENT_LETTER],
  general: [],
};

function stripBase64(data: string): string {
  return data.includes(',') ? data.split(',')[1] : data;
}

function normalizeName(value: unknown): string {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function finding(
  severity: ReviewFinding['severity'],
  title: string,
  detail: string,
  field?: string
): ReviewFinding {
  return {
    id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    severity,
    title,
    detail,
    field,
  };
}

export class DocumentReviewService {
  workspace(user: User = currentUser()!): Workspace {
    if (!user) throw new Error('Not signed in');
    return loadWorkspace(user);
  }

  listDocuments(user: User): Document[] {
    return this.workspace(user).documents;
  }

  getDocument(user: User, id: string): Document | undefined {
    return this.workspace(user).documents.find(d => d.id === id);
  }

  async uploadDocument(user: User, file: File, type: DocumentType): Promise<Document> {
    if (file.size > 12 * 1024 * 1024) throw new Error('File must be under 12MB');
    const allowed = ['image/jpeg', 'image/png', 'image/jpg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) throw new Error('Use JPG, PNG, WebP, or PDF');

    const base64 = await this.fileToBase64(file);
    const meta = DOC_TYPE_META[type];
    const document: Document = {
      id: `doc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      pack: meta.pack,
      name: file.name,
      base64,
      uploadDate: new Date().toISOString(),
      status: DocumentStatus.UPLOADING,
      fileSize: file.size,
      mimeType: file.type,
      version: 1,
      humanDecision: 'pending',
    };

    const ws = this.workspace(user);
    ws.documents.unshift(document);
    saveWorkspace(ws);
    void this.processDocument(user, document.id);
    return document;
  }

  async processDocument(user: User, documentId: string): Promise<void> {
    const ws = this.workspace(user);
    const document = ws.documents.find(d => d.id === documentId);
    if (!document || !document.base64) return;

    document.status = DocumentStatus.PROCESSING;
    saveWorkspace(ws);

    try {
      const payload = stripBase64(document.base64);
      const isIdentity = IDENTITY_TYPES.includes(document.type);
      const fraudKind =
        document.type === DocumentType.PASSPORT
          ? 'passport'
          : isIdentity
            ? 'id'
            : 'other';

      // The uploaded file may be a PDF as well as an image; pass its real
      // media type so the model is not handed a PDF labelled as a JPEG.
      const media = document.mimeType || 'image/jpeg';

      const [extracted, fraud, smart] = await Promise.all([
        isIdentity
          ? processor.extractIdentityData(payload, 'en', media)
          : processor.extractBusinessDocument(payload, document.type, media),
        processor.detectDocumentFraud(payload, fraudKind, media),
        processor.reviewDocument(payload, document.type, DOC_TYPE_META[document.type].label, media),
      ]);

      const extractedFields: Record<string, string | number | boolean | null> = {};
      Object.entries(extracted as Record<string, unknown>).forEach(([k, v]) => {
        if (v === null || v === undefined || v === '') return;
        if (typeof v === 'object') return;
        extractedFields[k] = v as string | number | boolean;
      });

      const findings: ReviewFinding[] = (smart.findings || []).map(f => ({
        ...f,
        id: `f-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      }));
      if (fraud.fraudIndicators?.length) {
        fraud.fraudIndicators.forEach(ind =>
          findings.push(finding('critical', 'Authenticity flag', ind))
        );
      }
      fraud.anomalies?.forEach(a => findings.push(finding('warning', 'Anomaly', a)));

      if (extractedFields.expiryDate) {
        const expiry = new Date(String(extractedFields.expiryDate));
        if (!Number.isNaN(expiry.getTime()) && expiry < new Date()) {
          findings.push(
            finding('critical', 'Expired document', `Expiry date ${extractedFields.expiryDate} is in the past.`, 'expiryDate')
          );
        }
      }

      const missing = smart.missingFields || [];
      const criticalCount = findings.filter(f => f.severity === 'critical').length;
      const recommendedAction: ReviewAction =
        fraud.documentAuthentic === false || criticalCount >= 2
          ? 'reject'
          : missing.length || criticalCount
            ? 'request_reupload'
            : 'accept';

      const riskScore = Math.min(
        100,
        Number(fraud.riskScore || 0) + criticalCount * 12 + missing.length * 6
      );

      document.extractedData = extracted as Record<string, unknown>;
      document.aiAnalysis = {
        quality: smart.quality ?? 80,
        completeness: Math.max(0, 100 - missing.length * 12),
        authenticity: fraud.documentAuthentic ? 92 : 28,
        fraudIndicators: fraud.fraudIndicators || [],
      };
      document.confidence = smart.confidence ?? (fraud.documentAuthentic ? 88 : 42);
      document.review = {
        summary: smart.summary || 'AI review complete.',
        findings,
        missingFields: missing,
        extractedFields,
        recommendedAction,
        riskScore,
        confidence: document.confidence,
        completedAt: new Date().toISOString(),
      };
      document.status =
        recommendedAction === 'accept' ? DocumentStatus.ANALYZED : DocumentStatus.PENDING_REVIEW;

      pushNotification(ws, {
        type: recommendedAction === 'accept' ? 'SUCCESS' : 'WARNING',
        title: recommendedAction === 'accept' ? 'Document cleared' : 'Needs a human pass',
        message: `${document.name}: ${document.review.summary}`,
      });

      this.refreshPackReview(ws, document.pack);
      saveWorkspace(ws);
    } catch (error) {
      console.error(error);
      const latest = this.workspace(user);
      const doc = latest.documents.find(d => d.id === documentId);
      if (doc) {
        doc.status = DocumentStatus.REJECTED;
        doc.review = {
          summary: 'Processing failed. Re-upload a clearer scan.',
          findings: [finding('critical', 'Processing failed', 'The AI pipeline could not read this file.')],
          missingFields: [],
          extractedFields: {},
          recommendedAction: 'request_reupload',
          riskScore: 70,
          confidence: 0,
          completedAt: new Date().toISOString(),
        };
        saveWorkspace(latest);
      }
    }
  }

  deleteDocument(user: User, documentId: string): void {
    const ws = this.workspace(user);
    const doc = ws.documents.find(d => d.id === documentId);
    ws.documents = ws.documents.filter(d => d.id !== documentId);
    if (doc) this.refreshPackReview(ws, doc.pack);
    saveWorkspace(ws);
  }

  decide(user: User, documentId: string, decision: ReviewAction, note?: string): void {
    const ws = this.workspace(user);
    const doc = ws.documents.find(d => d.id === documentId);
    if (!doc) return;
    doc.humanDecision = decision;
    doc.reviewerNote = note;
    if (decision === 'accept') doc.status = DocumentStatus.VERIFIED;
    if (decision === 'reject') doc.status = DocumentStatus.REJECTED;
    if (decision === 'request_reupload') doc.status = DocumentStatus.PENDING_REVIEW;
    this.refreshPackReview(ws, doc.pack);
    saveWorkspace(ws);
  }

  refreshPackReview(ws: Workspace, pack: DocPack): PackReview {
    const docs = ws.documents.filter(d => d.pack === pack);
    const required = REQUIRED_BY_PACK[pack];
    const presentTypes = new Set(docs.map(d => d.type));
    const missingTypes = required.filter(t => !presentTypes.has(t) && !docs.some(d => IDENTITY_TYPES.includes(d.type) && pack === 'kyc'));
    const issues: ReviewFinding[] = [];

    if (pack === 'kyc' && !docs.some(d => IDENTITY_TYPES.includes(d.type) && d.status !== DocumentStatus.REJECTED)) {
      issues.push(finding('warning', 'No identity document', 'Upload a passport, national ID, or driver license for KYC.'));
    }
    missingTypes.forEach(t => {
      issues.push(finding('info', 'Suggested document', `${DOC_TYPE_META[t].label} is commonly needed in this pack.`));
    });

    const names = docs
      .map(d => normalizeName(d.extractedData?.fullName || d.extractedData?.legalName || d.extractedData?.partyName))
      .filter(Boolean);
    const uniqueNames = [...new Set(names)];
    if (uniqueNames.length > 1) {
      issues.push(
        finding(
          'critical',
          'Name mismatch across files',
          `Extracted names do not match: ${uniqueNames.join(' vs ')}. Confirm these belong to the same person or entity.`
        )
      );
    }

    const risks = docs.map(d => d.review?.riskScore || 0);
    const overallRisk = risks.length ? Math.round(risks.reduce((a, b) => a + b, 0) / risks.length) : 0;
    const accepted = docs.filter(d => d.status === DocumentStatus.VERIFIED || d.status === DocumentStatus.ANALYZED).length;
    const completeness = docs.length === 0 ? 0 : Math.round((accepted / Math.max(docs.length, required.length || 1)) * 100);

    const review: PackReview = {
      pack,
      completeness: Math.min(100, completeness),
      consistencyIssues: issues,
      overallRisk,
      summary:
        docs.length === 0
          ? 'No files in this pack yet.'
          : `${docs.length} file${docs.length === 1 ? '' : 's'}; ${issues.length} consistency note${issues.length === 1 ? '' : 's'}.`,
      updatedAt: new Date().toISOString(),
    };
    setPackReview(ws, pack, review);
    return review;
  }

  getStats(user: User) {
    const ws = this.workspace(user);
    const docs = ws.documents;
    const pending = docs.filter(d => d.status === DocumentStatus.PENDING_REVIEW || d.humanDecision === 'pending').length;
    const verified = docs.filter(d => d.status === DocumentStatus.VERIFIED).length;
    const flagged = docs.filter(d => (d.review?.findings || []).some(f => f.severity === 'critical')).length;
    const processing = docs.filter(d => d.status === DocumentStatus.PROCESSING || d.status === DocumentStatus.UPLOADING).length;
    const avgRisk = docs.length
      ? Math.round(docs.reduce((s, d) => s + (d.review?.riskScore || 0), 0) / docs.length)
      : 0;
    return {
      total: docs.length,
      pending,
      verified,
      flagged,
      processing,
      avgRisk,
      identityReady: docs.some(d => IDENTITY_TYPES.includes(d.type) && (d.status === DocumentStatus.ANALYZED || d.status === DocumentStatus.VERIFIED)),
      faceVerified: ws.verification?.status === VerificationStatus.COMPLETED,
    };
  }

  saveVerification(user: User, session: VerificationSession): void {
    const ws = this.workspace(user);
    setVerification(ws, session);
    if (session.status === VerificationStatus.COMPLETED) {
      user.profileVerified = true;
      localStorage.setItem('filewise_user', JSON.stringify({ ...user, profileVerified: true }));
      pushNotification(ws, {
        type: 'SUCCESS',
        title: 'Face match complete',
        message: `Identity confidence ${session.confidence ?? 0}%.`,
      });
    }
    saveWorkspace(ws);
  }

  exportReport(user: User): string {
    const ws = this.workspace(user);
    const payload = {
      product: 'Filewise',
      generatedAt: new Date().toISOString(),
      workspace: ws.orgName,
      owner: { id: user.id, name: user.name, email: user.email },
      identity: ws.verification
        ? {
            status: ws.verification.status,
            confidence: ws.verification.confidence,
            biometrics: ws.verification.biometricData,
          }
        : null,
      documents: ws.documents.map(d => ({
        id: d.id,
        name: d.name,
        type: d.type,
        pack: d.pack,
        status: d.status,
        decision: d.humanDecision,
        confidence: d.confidence,
        review: d.review
          ? {
              summary: d.review.summary,
              riskScore: d.review.riskScore,
              recommendedAction: d.review.recommendedAction,
              findings: d.review.findings,
              missingFields: d.review.missingFields,
              extractedFields: d.review.extractedFields,
            }
          : null,
      })),
      packs: ws.packReviews,
    };
    return JSON.stringify(payload, null, 2);
  }

  private fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        resolve(stripBase64(result));
      };
      reader.onerror = () => reject(new Error('Could not read file'));
      reader.readAsDataURL(file);
    });
  }
}

export const documentReviewService = new DocumentReviewService();
