import React, { useMemo } from 'react';
import { User, PACK_LABELS, DocPack } from '../types';
import { documentReviewService } from '../services/documentReviewService';
import { Download } from 'lucide-react';

interface ReportsProps { user: User; }

const Reports: React.FC<ReportsProps> = ({ user }) => {
  const ws = documentReviewService.workspace(user);
  const stats = documentReviewService.getStats(user);
  const json = useMemo(() => documentReviewService.exportReport(user), [user, ws.updatedAt]);

  const download = () => {
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `filewise-review-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5 slide-up">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-slate-900">Export</h1>
          <p className="text-sm text-slate-500">Share a structured review pack with counsel, banks, or co-founders.</p>
        </div>
        <button onClick={download} className="btn-primary flex items-center gap-2">
          <Download className="w-4 h-4" /> Download JSON
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <div className="intel-card p-4"><p className="text-2xl font-black">{stats.total}</p><p className="text-xs text-slate-500">Documents</p></div>
        <div className="intel-card p-4"><p className="text-2xl font-black">{stats.verified}</p><p className="text-xs text-slate-500">Human-accepted</p></div>
        <div className="intel-card p-4"><p className="text-2xl font-black">{stats.faceVerified ? 'Yes' : 'No'}</p><p className="text-xs text-slate-500">Face verified</p></div>
      </div>

      <div className="intel-card p-5">
        <h2 className="text-sm font-bold mb-3">Pack health</h2>
        {(Object.keys(PACK_LABELS) as DocPack[]).map(pack => {
          const review = ws.packReviews[pack];
          return (
            <div key={pack} className="py-2 border-b border-slate-100 last:border-0">
              <div className="flex justify-between text-sm">
                <span>{PACK_LABELS[pack]}</span>
                <span className="text-slate-500">{review?.summary || 'Empty'}</span>
              </div>
              {(review?.consistencyIssues || []).map(issue => (
                <p key={issue.id} className="text-xs text-amber-700 mt-1">{issue.title}: {issue.detail}</p>
              ))}
            </div>
          );
        })}
      </div>

      <pre className="intel-card p-4 text-[11px] overflow-auto max-h-80 text-slate-600">{json}</pre>
    </div>
  );
};

export default Reports;
