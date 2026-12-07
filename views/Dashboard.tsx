import React, { useCallback, useEffect, useState } from 'react';
import { User, CaseSummary } from '../types';
import { platformApi, describeError } from '../services/platformApi';
import { CaseStatusPill, ErrorBanner, Spinner, formatDate, navigate } from '../components/ui';
import { FolderOpen, FileCheck, ShieldAlert, Files, ArrowRight, Plus } from 'lucide-react';

interface DashboardProps { user: User; }

const Dashboard: React.FC<DashboardProps> = ({ user }) => {
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setCases(await platformApi.listCases());
      setError('');
    } catch (e) {
      setError(describeError(e));
      setCases([]);
    }
  }, []);

  useEffect(() => {
    void load();
    window.addEventListener('filewise:refresh', load);
    return () => window.removeEventListener('filewise:refresh', load);
  }, [load]);

  if (cases === null) return <Spinner label="Loading workspace…" />;

  const withOpen = cases.filter(c => (c.open_findings ?? 0) > 0);
  const stats = {
    cases: cases.length,
    documents: cases.reduce((s, c) => s + (c.document_count ?? 0), 0),
    open: cases.reduce((s, c) => s + (c.open_findings ?? 0), 0),
    high: cases.reduce((s, c) => s + (c.high_open_findings ?? 0), 0),
  };
  const recent = cases.slice(0, 5);

  return (
    <div className="space-y-6 slide-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-600">Workspace</p>
          <h1 className="text-2xl font-black text-slate-900">{user.orgName || 'My workspace'}</h1>
          <p className="text-sm text-slate-500">
            Application file readiness review. Findings are observations; a reviewer makes every decision.
          </p>
        </div>
        <button onClick={() => navigate('cases')} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" /> New case
        </button>
      </div>

      {error && <ErrorBanner message={error} />}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Cases', value: stats.cases, icon: FolderOpen, tone: 'text-slate-900' },
          { label: 'Documents on file', value: stats.documents, icon: Files, tone: 'text-slate-900' },
          { label: 'Open findings', value: stats.open, icon: FileCheck, tone: 'text-amber-600' },
          { label: 'High severity open', value: stats.high, icon: ShieldAlert, tone: 'text-rose-600' },
        ].map(card => (
          <div key={card.label} className="intel-card p-4">
            <card.icon className={`w-4 h-4 mb-2 ${card.tone}`} />
            <p className={`text-2xl font-black ${card.tone}`}>{card.value}</p>
            <p className="text-xs text-slate-500">{card.label}</p>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 intel-card p-5 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">Next actions</h2>
          {stats.cases === 0 && (
            <button onClick={() => navigate('cases')} className="w-full text-left p-3 rounded-xl bg-cyan-50 border border-cyan-100 hover:bg-cyan-100/70">
              <p className="text-sm font-semibold text-cyan-900">Create your first case</p>
              <p className="text-xs text-cyan-700">Then upload the applicant's documents and run the review.</p>
            </button>
          )}
          {withOpen.length > 0 && (
            <button onClick={() => navigate('review')} className="w-full text-left p-3 rounded-xl bg-amber-50 border border-amber-100 hover:bg-amber-100/70">
              <p className="text-sm font-semibold text-amber-900">
                {withOpen.length} case{withOpen.length === 1 ? '' : 's'} with open findings
              </p>
              <p className="text-xs text-amber-700">
                {user.canReview
                  ? 'Confirm, dismiss, or request a correction for each one.'
                  : 'A reviewer needs to decide on these.'}
              </p>
            </button>
          )}
          {stats.cases > 0 && withOpen.length === 0 && (
            <p className="text-sm text-emerald-700">No open findings. Generate a report from any reviewed case.</p>
          )}
        </div>

        <div className="intel-card p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Your access</h2>
          <dl className="text-sm space-y-1.5">
            <div className="flex justify-between"><dt className="text-slate-500">Role</dt><dd className="font-semibold capitalize">{user.platformRole || 'unknown'}</dd></div>
            <div className="flex justify-between"><dt className="text-slate-500">Can decide findings</dt><dd className="font-semibold">{user.canReview ? 'Yes' : 'No'}</dd></div>
          </dl>
        </div>
      </div>

      <div className="intel-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-900">Recent cases</h2>
          <button onClick={() => navigate('cases')} className="text-xs font-semibold text-cyan-700 flex items-center gap-1">
            All cases <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-slate-500">No cases yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recent.map(c => (
              <li key={c.id}>
                <button
                  onClick={() => navigate('case', c.id)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 rounded-lg px-1"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {c.reference}{c.subject_name ? ` · ${c.subject_name}` : ''}
                    </p>
                    <p className="text-xs text-slate-500">{formatDate(c.created_at)}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    {(c.high_open_findings ?? 0) > 0 && (
                      <span className="text-xs font-bold text-rose-600">{c.high_open_findings} high</span>
                    )}
                    <CaseStatusPill status={c.status} />
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
