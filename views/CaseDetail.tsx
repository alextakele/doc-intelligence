import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  User, CaseDetail as CaseDetailModel, CaseTemplate, Finding, ProcessingRun,
  DecisionAction, DecisionRecord, UploadResult, CaseDocument,
} from '../types';
import { platformApi, describeError } from '../services/platformApi';
import {
  CaseStatusPill, ErrorBanner, ReviewStatusPill, SeverityPill, Spinner,
  REVIEW_STATUS_LABEL, formatBytes, formatDate, navigate,
} from '../components/ui';
import {
  ArrowLeft, Upload, Download, Play, Check, X, RefreshCw, CheckCircle2, History, FileText,
} from 'lucide-react';

interface CaseDetailProps { user: User; caseId: string; }

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;

type FindingFilter = 'open' | 'all';

const CaseDetail: React.FC<CaseDetailProps> = ({ user, caseId }) => {
  const [detail, setDetail] = useState<CaseDetailModel | null>(null);
  const [template, setTemplate] = useState<CaseTemplate | null>(null);
  const [runs, setRuns] = useState<ProcessingRun[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [filter, setFilter] = useState<FindingFilter>('open');
  const [lastUpload, setLastUpload] = useState<UploadResult | null>(null);

  const load = useCallback(async () => {
    try {
      const [d, r, templates] = await Promise.all([
        platformApi.getCase(caseId), platformApi.listRuns(caseId), platformApi.listTemplates(),
      ]);
      setDetail(d);
      setRuns(r);
      setTemplate(templates.find(t => t.key === d.template_key) || null);
      setError('');
    } catch (e) {
      setError(describeError(e));
    }
  }, [caseId]);

  useEffect(() => {
    setDetail(null);
    setLastUpload(null);
    void load();
  }, [caseId, load]);

  const announce = () => window.dispatchEvent(new CustomEvent('filewise:refresh'));

  const upload = async (documentType: string, file: File) => {
    setError('');
    setNotice('');
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Files must be 12 MB or smaller.');
      return;
    }
    setBusy(`upload:${documentType}`);
    try {
      const result = await platformApi.uploadDocument(caseId, documentType, file);
      setLastUpload(result);
      await load();
      announce();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const run = async () => {
    setError('');
    setNotice('');
    setBusy('run');
    try {
      const result = await platformApi.runReview(caseId);
      setNotice(
        result.state === 'succeeded'
          ? `Review complete: ${result.findings_created ?? 0} new, ${result.findings_updated ?? 0} updated, ${result.findings_auto_resolved ?? 0} resolved.`
          : `Run ended in state "${result.state}".`
      );
      await load();
      announce();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const download = async (doc: CaseDocument) => {
    setError('');
    try {
      const blob = await platformApi.downloadDocument(doc.version_id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.display_name || `${doc.document_type}-v${doc.version}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(describeError(e));
    }
  };

  const decide = async (finding: Finding, action: DecisionAction, reason?: string) => {
    setError('');
    setBusy(`decide:${finding.id}`);
    try {
      await platformApi.decide(finding.id, action, reason);
      await load();
      announce();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(null);
    }
  };

  const docsByType = useMemo(() => {
    const map = new Map<string, CaseDocument>();
    detail?.documents.forEach(d => map.set(d.document_type, d));
    return map;
  }, [detail]);

  if (!detail && !error) return <Spinner label="Loading case…" />;
  if (!detail) {
    return (
      <div className="space-y-4">
        <button onClick={() => navigate('cases')} className="btn-ghost flex items-center gap-1 text-sm"><ArrowLeft className="w-4 h-4" /> Cases</button>
        <ErrorBanner message={error} />
      </div>
    );
  }

  const templateDocs = template?.documents || [];
  const knownTypes = new Set(templateDocs.map(d => d.id));
  const extraDocs = detail.documents.filter(d => !knownTypes.has(d.document_type));
  const findings = filter === 'open' ? detail.findings.filter(f => f.review_status === 'open') : detail.findings;
  const lastRun = runs[0];
  const missingRequired = templateDocs.filter(d => d.required && !docsByType.has(d.id)).length;

  return (
    <div className="space-y-5 slide-up">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button onClick={() => navigate('cases')} className="text-xs font-semibold text-cyan-700 flex items-center gap-1 mb-1">
            <ArrowLeft className="w-3 h-3" /> All cases
          </button>
          <h1 className="text-2xl font-black text-slate-900 flex items-center gap-3">
            {detail.reference} <CaseStatusPill status={detail.status} />
          </h1>
          <p className="text-sm text-slate-500">
            {detail.subject_name || 'No reference name recorded'} · {template?.name || 'No workflow template'} · created {formatDate(detail.created_at)}
          </p>
        </div>
        <div className="text-right">
          <button
            onClick={run}
            disabled={busy !== null || detail.documents.length === 0}
            className="btn-primary flex items-center gap-2 disabled:opacity-60"
            title={detail.documents.length === 0 ? 'Upload at least one document first' : undefined}
          >
            <Play className="w-4 h-4" /> {busy === 'run' ? 'Running…' : 'Run review'}
          </button>
          {lastRun && (
            <p className="text-[11px] text-slate-500 mt-1">
              Last run {lastRun.state} · {lastRun.engine} v{lastRun.engine_version} · template {lastRun.template_key} v{lastRun.template_version} · {formatDate(lastRun.finished_at)}
            </p>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onClose={() => setError('')} />}
      {notice && <div className="alert alert-success text-sm">{notice}</div>}
      {!detail.template_key && (
        <div className="alert alert-warning text-sm">
          This older case has no workflow template, so it cannot be processed reliably. Create a new case and choose an available template.
        </div>
      )}

      {/* Documents */}
      <section className="intel-card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Documents {template ? `· ${template.name} v${template.version}` : ''}
          </h2>
          {missingRequired > 0 && (
            <span className="text-xs font-semibold text-amber-700">{missingRequired} required document{missingRequired === 1 ? '' : 's'} missing</span>
          )}
        </div>
        <p className="text-xs text-slate-500">
          PDF, JPEG, PNG or WebP, max 12 MB. Originals are stored unchanged; re-uploading a type adds a new version.
          Text-layer PDFs are read automatically; scans and photos need an OCR engine that is not yet configured.
        </p>
        <ul className="divide-y divide-slate-100">
          {templateDocs.map(td => (
            <DocumentRow
              key={td.id}
              documentType={td.id}
              label={td.label}
              required={td.required}
              description={td.description}
              doc={docsByType.get(td.id)}
              busy={busy === `upload:${td.id}`}
              disabled={busy !== null}
              onUpload={file => upload(td.id, file)}
              onDownload={download}
            />
          ))}
          {extraDocs.map(d => (
            <DocumentRow
              key={d.document_id}
              documentType={d.document_type}
              label={d.document_type}
              required={false}
              description="Not part of the current template."
              doc={d}
              busy={busy === `upload:${d.document_type}`}
              disabled={busy !== null}
              onUpload={file => upload(d.document_type, file)}
              onDownload={download}
            />
          ))}
        </ul>
        {lastUpload && (
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-700">
            <p className="font-semibold text-slate-900 mb-1">
              Uploaded {lastUpload.original_name || lastUpload.document_type} · version {lastUpload.version} · {formatBytes(lastUpload.size)}
              {lastUpload.page_count ? ` · ${lastUpload.page_count} page${lastUpload.page_count === 1 ? '' : 's'}` : ''}
            </p>
            <p>{lastUpload.auto_extraction.note}</p>
            {lastUpload.auto_extraction.fields && lastUpload.auto_extraction.fields.length > 0 && (
              <ul className="mt-2 grid sm:grid-cols-2 gap-1">
                {lastUpload.auto_extraction.fields.map(f => (
                  <li key={`${f.field_key}-${f.page}`} className="bg-white rounded px-2 py-1 border border-slate-100">
                    <span className="text-[10px] uppercase text-slate-500 font-bold">{f.field_key.replace(/_/g, ' ')}</span>
                    <span className="block truncate">{f.raw_value}</span>
                    <span className="text-[10px] text-slate-400">page {f.page} · candidate, confidence {Math.round(f.confidence * 100)}%</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Findings */}
      <section className="intel-card p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">Findings</h2>
          <div className="flex gap-1 text-xs">
            {(['open', 'all'] as FindingFilter[]).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 rounded-full border font-semibold ${filter === f ? 'bg-cyan-600 text-white border-cyan-600' : 'bg-white text-slate-600 border-slate-200'}`}
              >
                {f === 'open' ? `Open (${detail.findings.filter(x => x.review_status === 'open').length})` : `All (${detail.findings.length})`}
              </button>
            ))}
          </div>
        </div>
        {!user.canReview && (
          <p className="text-xs text-slate-500">Your role can view findings but not decide them.</p>
        )}
        {findings.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">
            {detail.findings.length === 0
              ? 'No findings yet. Upload documents and run the review.'
              : 'No open findings.'}
          </p>
        ) : (
          findings.map(f => (
            <FindingCard
              key={f.id}
              finding={f}
              canReview={Boolean(user.canReview)}
              busy={busy === `decide:${f.id}`}
              disabled={busy !== null}
              onDecide={(action, reason) => decide(f, action, reason)}
            />
          ))
        )}
      </section>
    </div>
  );
};

// ---------------------------------------------------------------------------

interface DocumentRowProps {
  documentType: string;
  label: string;
  required: boolean;
  description: string;
  doc?: CaseDocument;
  busy: boolean;
  disabled: boolean;
  onUpload: (file: File) => void;
  onDownload: (doc: CaseDocument) => void;
}

const DocumentRow: React.FC<DocumentRowProps> = ({ documentType, label, required, description, doc, busy, disabled, onUpload, onDownload }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <li className="py-3 flex flex-wrap items-center gap-3">
      <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center flex-shrink-0">
        <FileText className={`w-4 h-4 ${doc ? 'text-emerald-600' : 'text-slate-400'}`} />
      </div>
      <div className="flex-1 min-w-[200px]">
        <p className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          {label}
          {required && !doc && <span className="text-[10px] font-bold uppercase text-amber-700">Required</span>}
        </p>
        {doc ? (
          <p className="text-xs text-slate-500">
            {doc.display_name || documentType} · v{doc.version} · {formatBytes(doc.file_size)}
            {doc.page_count ? ` · ${doc.page_count} p.` : ''} · sha256 {doc.content_hash.slice(0, 12)}…
          </p>
        ) : (
          <p className="text-xs text-slate-500">{description || 'Not uploaded yet.'}</p>
        )}
      </div>
      <div className="flex gap-1">
        {doc && (
          <button className="btn-ghost p-2" title="Download original" onClick={() => onDownload(doc)} disabled={disabled}>
            <Download className="w-4 h-4" />
          </button>
        )}
        <button
          className="btn-ghost flex items-center gap-1 text-xs"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="w-4 h-4" /> {busy ? 'Uploading…' : doc ? 'Replace' : 'Upload'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          className="hidden"
          onChange={e => {
            const file = e.target.files?.[0];
            if (file) onUpload(file);
            e.target.value = '';
          }}
        />
      </div>
    </li>
  );
};

// ---------------------------------------------------------------------------

interface FindingCardProps {
  finding: Finding;
  canReview: boolean;
  busy: boolean;
  disabled: boolean;
  onDecide: (action: DecisionAction, reason?: string) => void;
}

const REASON_REQUIRED: DecisionAction[] = ['dismiss', 'request_correction'];

const FindingCard: React.FC<FindingCardProps> = ({ finding, canReview, busy, disabled, onDecide }) => {
  const [pending, setPending] = useState<DecisionAction | null>(null);
  const [reason, setReason] = useState('');
  const [history, setHistory] = useState<DecisionRecord[] | null>(null);
  const [historyError, setHistoryError] = useState('');

  const start = (action: DecisionAction) => {
    if (REASON_REQUIRED.includes(action)) {
      setPending(action);
      setReason('');
    } else {
      onDecide(action);
    }
  };

  const submit = () => {
    if (!pending) return;
    onDecide(pending, reason.trim());
    setPending(null);
  };

  const toggleHistory = async () => {
    if (history) {
      setHistory(null);
      return;
    }
    try {
      setHistory(await platformApi.decisionHistory(finding.id));
      setHistoryError('');
    } catch (e) {
      setHistoryError(describeError(e));
    }
  };

  return (
    <article className="rounded-xl border border-slate-200 p-4 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <SeverityPill severity={finding.severity} />
        <ReviewStatusPill status={finding.review_status} />
        <span className="text-[11px] text-slate-500">
          Rule {finding.rule.id} v{finding.rule.version} · template {finding.template.key} v{finding.template.version} · {finding.origin.replace(/_/g, ' ')}
        </span>
      </div>
      <h3 className="text-sm font-bold text-slate-900">{finding.summary}</h3>
      <p className="text-sm text-slate-700">{finding.explanation}</p>
      {finding.suggested_action && (
        <p className="text-xs text-slate-600"><span className="font-semibold">Suggested action:</span> {finding.suggested_action}</p>
      )}

      {finding.evidence.length > 0 && (
        <table className="w-full text-xs mt-1">
          <thead className="text-[10px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="text-left py-1 font-semibold">Document</th>
              <th className="text-left py-1 font-semibold">Field</th>
              <th className="text-left py-1 font-semibold">As written</th>
              <th className="text-left py-1 font-semibold">Normalised</th>
              <th className="text-left py-1 font-semibold">Page</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {finding.evidence.map((e, i) => (
              <tr key={i}>
                <td className="py-1 pr-2">{e.document_id.replace(/_/g, ' ')}</td>
                <td className="py-1 pr-2">{e.field_id ? e.field_id.replace(/_/g, ' ') : '—'}</td>
                <td className="py-1 pr-2 font-mono">{e.raw_value ?? '—'}</td>
                <td className="py-1 pr-2 font-mono text-slate-500">{e.normalised_value ?? '—'}</td>
                <td className="py-1">{e.page ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {canReview && (
        <div className="pt-1 space-y-2">
          {pending ? (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Reason for {pending === 'dismiss' ? 'dismissing' : 'requesting a correction'} (required)
                <textarea
                  className="niis-input mt-1 text-sm"
                  rows={2}
                  value={reason}
                  onChange={e => setReason(e.target.value)}
                  maxLength={2000}
                  autoFocus
                />
              </label>
              <div className="flex gap-2">
                <button className="btn-primary text-sm" disabled={!reason.trim() || disabled} onClick={submit}>Record decision</button>
                <button className="btn-ghost text-sm" onClick={() => setPending(null)}>Cancel</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => start('confirm')} disabled={disabled} className="btn-primary flex items-center gap-1 text-xs disabled:opacity-60">
                <Check className="w-3.5 h-3.5" /> Confirm
              </button>
              <button onClick={() => start('dismiss')} disabled={disabled} className="btn-ghost flex items-center gap-1 text-xs">
                <X className="w-3.5 h-3.5" /> Dismiss
              </button>
              <button onClick={() => start('request_correction')} disabled={disabled} className="btn-ghost flex items-center gap-1 text-xs">
                <RefreshCw className="w-3.5 h-3.5" /> Request correction
              </button>
              <button onClick={() => start('resolve')} disabled={disabled} className="btn-ghost flex items-center gap-1 text-xs text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" /> Resolve
              </button>
              {busy && <span className="text-xs text-slate-500 self-center">Saving…</span>}
            </div>
          )}
        </div>
      )}

      <button onClick={toggleHistory} className="text-[11px] text-slate-500 flex items-center gap-1 hover:text-cyan-700">
        <History className="w-3 h-3" /> {history ? 'Hide decision history' : 'Decision history'}
      </button>
      {historyError && <p className="text-xs text-rose-600">{historyError}</p>}
      {history && (
        history.length === 0 ? (
          <p className="text-xs text-slate-500">No decisions recorded.</p>
        ) : (
          <ul className="text-xs space-y-1">
            {history.map((h, i) => (
              <li key={i} className="flex flex-wrap gap-2">
                <span className="text-slate-500">{formatDate(h.created_at)}</span>
                <span className="font-semibold">{REVIEW_STATUS_LABEL[h.action] || h.action}</span>
                {h.previous_status && <span className="text-slate-400">from {h.previous_status}</span>}
                {h.reason && <span className="text-slate-700">— {h.reason}</span>}
              </li>
            ))}
          </ul>
        )
      )}
    </article>
  );
};

export default CaseDetail;
