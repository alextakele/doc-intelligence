import React, { useCallback, useEffect, useState } from 'react';
import { User, CaseSummary, Report, ReportSummary } from '../types';
import { platformApi, describeError } from '../services/platformApi';
import { ErrorBanner, Spinner, formatDate } from '../components/ui';
import { Download, FilePlus2 } from 'lucide-react';

interface ReportsProps { user: User; }

/**
 * Versioned case reports. Each generation is an immutable snapshot of the
 * case: documents by hash and version, every finding with the rule and
 * template versions that produced it, and the decision history.
 */
const Reports: React.FC<ReportsProps> = ({ user }) => {
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [caseId, setCaseId] = useState('');
  const [versions, setVersions] = useState<ReportSummary[]>([]);
  const [selected, setSelected] = useState<Report | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    platformApi.listCases()
      .then(items => {
        setCases(items);
        if (items.length && !caseId) setCaseId(items[0].id);
      })
      .catch(e => { setError(describeError(e)); setCases([]); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadVersions = useCallback(async (id: string) => {
    if (!id) return;
    try {
      const items = await platformApi.listReports(id);
      setVersions(items);
      setSelected(null);
      setError('');
    } catch (e) {
      setError(describeError(e));
    }
  }, []);

  useEffect(() => { void loadVersions(caseId); }, [caseId, loadVersions]);

  const generate = async () => {
    setBusy(true);
    setError('');
    try {
      const report = await platformApi.createReport(caseId);
      setSelected(report);
      setVersions(await platformApi.listReports(caseId));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const open = async (id: string) => {
    setError('');
    try {
      setSelected(await platformApi.getReport(id));
    } catch (e) {
      setError(describeError(e));
    }
  };

  const download = () => {
    if (!selected) return;
    const blob = new Blob([JSON.stringify(selected.content, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const ref = (selected.content as { case?: { reference?: string } }).case?.reference || selected.case_id;
    a.href = url;
    a.download = `${ref}-report-v${selected.version}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const summary = selected?.content.summary;

  return (
    <div className="space-y-5 slide-up">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Reports</h1>
        <p className="text-sm text-slate-500">
          A report records exactly what was reviewed: document hashes, rule versions, findings and decisions. Each generation is a new version; earlier versions never change.
        </p>
      </div>

      {error && <ErrorBanner message={error} onClose={() => setError('')} />}

      {cases === null ? (
        <Spinner label="Loading cases…" />
      ) : cases.length === 0 ? (
        <div className="intel-card p-8 text-center text-sm text-slate-500">Create a case before generating a report.</div>
      ) : (
        <>
          <div className="intel-card p-4 flex flex-wrap gap-3 items-end">
            <label className="flex-1 min-w-[240px]">
              <span className="text-xs font-bold text-slate-700">Case</span>
              <select className="niis-input mt-1" value={caseId} onChange={e => setCaseId(e.target.value)}>
                {cases.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.reference}{c.subject_name ? ` · ${c.subject_name}` : ''} · {c.open_findings ?? 0} open
                  </option>
                ))}
              </select>
            </label>
            {user.canReview ? (
              <button onClick={generate} disabled={busy || !caseId} className="btn-primary flex items-center gap-2 disabled:opacity-60">
                <FilePlus2 className="w-4 h-4" /> {busy ? 'Generating…' : 'Generate new version'}
              </button>
            ) : (
              <p className="text-xs text-slate-500">Only reviewers can generate reports.</p>
            )}
          </div>

          <div className="grid lg:grid-cols-3 gap-4">
            <div className="intel-card p-4">
              <h2 className="text-sm font-bold text-slate-900 mb-2">Versions</h2>
              {versions.length === 0 ? (
                <p className="text-sm text-slate-500">No report generated for this case yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {versions.map(v => (
                    <li key={v.id}>
                      <button
                        onClick={() => open(v.id)}
                        className={`w-full text-left py-2 px-1 rounded text-sm hover:bg-slate-50 ${selected?.id === v.id ? 'bg-cyan-50' : ''}`}
                      >
                        <span className="font-semibold">Version {v.version}</span>
                        <span className="block text-xs text-slate-500">{formatDate(v.created_at)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="lg:col-span-2 intel-card p-4 space-y-3">
              {!selected ? (
                <p className="text-sm text-slate-500">Select a version to view it.</p>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-slate-900">Version {selected.version} · {formatDate(selected.created_at)}</h2>
                    <button onClick={download} className="btn-ghost flex items-center gap-1 text-xs">
                      <Download className="w-4 h-4" /> Download JSON
                    </button>
                  </div>
                  {summary && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      <Stat label="Documents" value={summary.documents} />
                      <Stat label="Findings" value={summary.findings_total} />
                      <Stat label="Open" value={summary.findings_by_status.open ?? 0} />
                      <Stat label="High open" value={summary.open_high_severity} tone="text-rose-700" />
                    </div>
                  )}
                  <pre className="text-[11px] overflow-auto max-h-[28rem] bg-slate-50 rounded-lg p-3 text-slate-700">
                    {JSON.stringify(selected.content, null, 2)}
                  </pre>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};

const Stat: React.FC<{ label: string; value: number; tone?: string }> = ({ label, value, tone = 'text-slate-900' }) => (
  <div className="rounded-lg bg-slate-50 p-3">
    <p className={`text-xl font-black ${tone}`}>{value}</p>
    <p className="text-xs text-slate-500">{label}</p>
  </div>
);

export default Reports;
