import React, { useCallback, useEffect, useState } from 'react';
import { User, CaseSummary } from '../types';
import { platformApi, describeError } from '../services/platformApi';
import { CaseStatusPill, ErrorBanner, Spinner, formatDate, navigate } from '../components/ui';
import { ShieldAlert, ArrowRight } from 'lucide-react';

interface ReviewInboxProps { user: User; }

/** Cases with findings a reviewer still has to decide, worst first. */
const ReviewInbox: React.FC<ReviewInboxProps> = ({ user }) => {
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

  const queue = (cases || [])
    .filter(c => (c.open_findings ?? 0) > 0)
    .sort((a, b) =>
      (b.high_open_findings ?? 0) - (a.high_open_findings ?? 0) ||
      (b.open_findings ?? 0) - (a.open_findings ?? 0)
    );

  return (
    <div className="space-y-5 slide-up">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Review queue</h1>
        <p className="text-sm text-slate-500">
          Open findings waiting for a decision. {user.canReview ? 'You can decide them.' : 'Your role is read-only here.'}
        </p>
      </div>

      {error && <ErrorBanner message={error} />}

      {cases === null ? (
        <Spinner label="Loading queue…" />
      ) : queue.length === 0 ? (
        <div className="intel-card p-10 text-center text-sm text-slate-500">
          Nothing waiting. Every finding in this workspace has been decided or resolved.
        </div>
      ) : (
        queue.map(c => (
          <button
            key={c.id}
            onClick={() => navigate('case', c.id)}
            className="intel-card p-4 w-full text-left flex items-center gap-4 hover:bg-slate-50"
          >
            <ShieldAlert className={`w-5 h-5 flex-shrink-0 ${(c.high_open_findings ?? 0) > 0 ? 'text-rose-500' : 'text-amber-500'}`} />
            <div className="flex-1 min-w-0">
              <p className="font-bold text-slate-900 truncate">
                {c.reference}{c.subject_name ? ` · ${c.subject_name}` : ''}
              </p>
              <p className="text-xs text-slate-500">
                {c.open_findings} open · {c.high_open_findings} high severity · {c.document_count} document{c.document_count === 1 ? '' : 's'} · {formatDate(c.created_at)}
              </p>
            </div>
            <CaseStatusPill status={c.status} />
            <ArrowRight className="w-4 h-4 text-slate-400" />
          </button>
        ))
      )}
    </div>
  );
};

export default ReviewInbox;
