import React from 'react';
import { AlertCircle, X } from 'lucide-react';
import { CaseStatus, FindingSeverity, ReviewStatus } from '../types';

/** Small shared presentational pieces used across the review views. */

export const SEVERITY_LABEL: Record<FindingSeverity, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};

const SEVERITY_CLASS: Record<FindingSeverity, string> = {
  high: 'bg-rose-50 text-rose-700 border-rose-200',
  medium: 'bg-amber-50 text-amber-700 border-amber-200',
  low: 'bg-sky-50 text-sky-700 border-sky-200',
  info: 'bg-slate-50 text-slate-600 border-slate-200',
};

export const SeverityPill: React.FC<{ severity: FindingSeverity }> = ({ severity }) => (
  <span className={`text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded-full border ${SEVERITY_CLASS[severity]}`}>
    {SEVERITY_LABEL[severity]}
  </span>
);

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  open: 'Open',
  confirmed: 'Confirmed',
  dismissed: 'Dismissed',
  correction_requested: 'Correction requested',
  resolved: 'Resolved',
};

const REVIEW_STATUS_CLASS: Record<ReviewStatus, string> = {
  open: 'bg-amber-50 text-amber-800',
  confirmed: 'bg-rose-50 text-rose-800',
  dismissed: 'bg-slate-100 text-slate-600',
  correction_requested: 'bg-violet-50 text-violet-800',
  resolved: 'bg-emerald-50 text-emerald-800',
};

export const ReviewStatusPill: React.FC<{ status: ReviewStatus }> = ({ status }) => (
  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${REVIEW_STATUS_CLASS[status]}`}>
    {REVIEW_STATUS_LABEL[status]}
  </span>
);

export const CASE_STATUS_LABEL: Record<CaseStatus, string> = {
  open: 'Open',
  awaiting_documents: 'Awaiting documents',
  in_review: 'In review',
  correction_requested: 'Correction requested',
  reviewed: 'Reviewed',
  closed: 'Closed',
};

export const CaseStatusPill: React.FC<{ status: CaseStatus }> = ({ status }) => (
  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
    {CASE_STATUS_LABEL[status] || status}
  </span>
);

export const ErrorBanner: React.FC<{ message: string; onClose?: () => void }> = ({ message, onClose }) => (
  <div className="alert alert-error flex gap-2 items-start" role="alert">
    <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
    <span className="flex-1">{message}</span>
    {onClose && (
      <button type="button" onClick={onClose} aria-label="Dismiss"><X className="w-4 h-4" /></button>
    )}
  </div>
);

export const Spinner: React.FC<{ label?: string }> = ({ label }) => (
  <div className="flex items-center justify-center gap-3 py-10 text-sm text-slate-500">
    <div className="w-6 h-6 border-4 border-cyan-500 border-t-transparent rounded-full animate-spin" />
    {label}
  </div>
);

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleString();
}

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes && bytes !== 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function navigate(page: string, caseId?: string): void {
  window.dispatchEvent(new CustomEvent('navigate', { detail: { page, caseId } }));
}
