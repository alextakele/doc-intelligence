/**
 * Typed client for the review platform API (platform/app/api/routes.py).
 *
 * Every call carries the bearer token issued at login. A 401 triggers one
 * refresh-and-retry; a second 401 ends the session. Errors arrive as
 * `ApiError` with the server's stable `code` so views can branch on it
 * without parsing prose.
 */

import {
  CaseDetail,
  CaseSummary,
  CaseTemplate,
  DecisionAction,
  DecisionRecord,
  Finding,
  PlatformIdentity,
  ProcessingRun,
  Report,
  ReportSummary,
  UploadResult,
} from '../types';
import {
  announceSessionExpired,
  getAccessToken,
  PLATFORM_API_URL,
  refreshAccessToken,
} from './session';

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** Message safe to show a user for any failure, API or network. */
export function describeError(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof TypeError) {
    return 'The review platform could not be reached. Check that the service is running.';
  }
  return error instanceof Error ? error.message : 'Something went wrong.';
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  form?: FormData;
  retry?: boolean;
}

async function parseError(response: Response): Promise<ApiError> {
  let code = 'http_error';
  let message = `Request failed (${response.status}).`;
  try {
    const data = await response.json();
    const detail = data?.detail;
    if (detail && typeof detail === 'object') {
      code = detail.code || code;
      message = detail.message || message;
    } else if (typeof detail === 'string') {
      message = detail;
    } else if (Array.isArray(detail)) {
      message = detail.map((d: { msg?: string }) => d.msg).filter(Boolean).join('; ') || message;
      code = 'validation_error';
    }
  } catch {
    // Body was not JSON; keep the generic message.
  }
  return new ApiError(response.status, code, message);
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, form, retry = true } = options;
  const headers: Record<string, string> = {};
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${PLATFORM_API_URL}${path}`, {
    method,
    headers,
    body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
  });

  if (response.status === 401) {
    if (retry && (await refreshAccessToken())) {
      return request<T>(path, { ...options, retry: false });
    }
    announceSessionExpired();
    throw new ApiError(401, 'unauthorized', 'Your session has expired. Please sign in again.');
  }
  if (!response.ok) throw await parseError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/** Fetch an authorized binary response as a Blob (document downloads). */
async function requestBlob(path: string, retry = true): Promise<Blob> {
  const headers: Record<string, string> = {};
  const token = getAccessToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(`${PLATFORM_API_URL}${path}`, { headers });
  if (response.status === 401) {
    if (retry && (await refreshAccessToken())) return requestBlob(path, false);
    announceSessionExpired();
    throw new ApiError(401, 'unauthorized', 'Your session has expired. Please sign in again.');
  }
  if (!response.ok) throw await parseError(response);
  return response.blob();
}

export const platformApi = {
  me: () => request<PlatformIdentity>('/me'),

  listTemplates: () => request<{ items: CaseTemplate[] }>('/templates').then(r => r.items),

  listCases: (limit = 200) =>
    request<{ items: CaseSummary[] }>(`/cases?limit=${limit}`).then(r => r.items),

  createCase: (subjectName: string | null, templateKey: string) =>
    request<CaseSummary>('/cases', { method: 'POST', body: { subject_name: subjectName, template_key: templateKey } }),

  getCase: (caseId: string) => request<CaseDetail>(`/cases/${encodeURIComponent(caseId)}`),

  uploadDocument: (caseId: string, documentType: string, file: File) => {
    const form = new FormData();
    form.append('document_type', documentType);
    form.append('file', file, file.name);
    return request<UploadResult>(`/cases/${encodeURIComponent(caseId)}/documents`, {
      method: 'POST',
      form,
    });
  },

  downloadDocument: (versionId: string) =>
    requestBlob(`/documents/${encodeURIComponent(versionId)}/content`),

  runReview: (caseId: string) => {
    const key = crypto.randomUUID();
    return request<ProcessingRun>(
      `/cases/${encodeURIComponent(caseId)}/runs?idempotency_key=${encodeURIComponent(key)}`,
      { method: 'POST' }
    );
  },

  listRuns: (caseId: string) =>
    request<{ items: ProcessingRun[] }>(`/cases/${encodeURIComponent(caseId)}/runs`).then(r => r.items),

  listFindings: (caseId: string, reviewStatus?: string) => {
    const query = reviewStatus ? `?review_status=${encodeURIComponent(reviewStatus)}` : '';
    return request<{ items: Finding[] }>(`/cases/${encodeURIComponent(caseId)}/findings${query}`).then(
      r => r.items
    );
  },

  decide: (findingId: string, action: DecisionAction, reason?: string) =>
    request<{ finding_id: string; review_status: Finding['review_status']; previous_status: string }>(
      `/findings/${encodeURIComponent(findingId)}/decision`,
      { method: 'POST', body: { action, reason: reason || null } }
    ),

  decisionHistory: (findingId: string) =>
    request<{ items: DecisionRecord[] }>(`/findings/${encodeURIComponent(findingId)}/decisions`).then(
      r => r.items
    ),

  listReports: (caseId: string) =>
    request<{ items: ReportSummary[] }>(`/cases/${encodeURIComponent(caseId)}/reports`).then(r => r.items),

  createReport: (caseId: string) =>
    request<Report>(`/cases/${encodeURIComponent(caseId)}/reports`, { method: 'POST' }),

  getReport: (reportId: string) => request<Report>(`/reports/${encodeURIComponent(reportId)}`),
};
