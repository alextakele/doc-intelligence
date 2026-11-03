import React, { useEffect, useState } from 'react';
import { User, PACK_LABELS, DocPack } from '../types';
import { documentReviewService } from '../services/documentReviewService';
import {
  FolderOpen, FileCheck, ShieldAlert, UserCheck, ArrowRight, Zap, Upload
} from 'lucide-react';

interface DashboardProps { user: User; }

const nav = (page: string) => window.dispatchEvent(new CustomEvent('navigate', { detail: { page } }));

const Dashboard: React.FC<DashboardProps> = ({ user }) => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const refresh = () => setTick(t => t + 1);
    window.addEventListener('filewise:workspace', refresh);
    return () => window.removeEventListener('filewise:workspace', refresh);
  }, []);

  const stats = documentReviewService.getStats(user);
  const ws = documentReviewService.workspace(user);
  const recent = ws.documents.slice(0, 5);
  const packs = Object.keys(PACK_LABELS) as DocPack[];

  void tick;

  return (
    <div className="space-y-6 slide-up">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-cyan-600">Workspace</p>
          <h1 className="text-2xl font-black text-slate-900">{ws.orgName}</h1>
          <p className="text-sm text-slate-500">AI document review for {user.name}. Upload a pack, get findings, confirm the call.</p>
        </div>
        <button onClick={() => nav('documents')} className="btn-primary flex items-center gap-2">
          <Upload className="w-4 h-4" /> Upload files
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Files', value: stats.total, icon: FolderOpen, tone: 'text-slate-900' },
          { label: 'Needs review', value: stats.pending, icon: FileCheck, tone: 'text-amber-600' },
          { label: 'Critical flags', value: stats.flagged, icon: ShieldAlert, tone: 'text-rose-600' },
          { label: 'Avg risk', value: stats.avgRisk, icon: Zap, tone: 'text-cyan-700' },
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
          {!stats.identityReady && (
            <button onClick={() => nav('documents')} className="w-full text-left p-3 rounded-xl bg-cyan-50 border border-cyan-100 hover:bg-cyan-100/70">
              <p className="text-sm font-semibold text-cyan-900">Add an identity document</p>
              <p className="text-xs text-cyan-700">Passport, national ID, or license unlocks face match.</p>
            </button>
          )}
          {stats.identityReady && !stats.faceVerified && (
            <button onClick={() => nav('verification')} className="w-full text-left p-3 rounded-xl bg-emerald-50 border border-emerald-100">
              <p className="text-sm font-semibold text-emerald-900 flex items-center gap-2"><UserCheck className="w-4 h-4" /> Run face verification</p>
              <p className="text-xs text-emerald-700">Compare a live selfie to the ID on file.</p>
            </button>
          )}
          {stats.pending > 0 && (
            <button onClick={() => nav('review')} className="w-full text-left p-3 rounded-xl bg-amber-50 border border-amber-100">
              <p className="text-sm font-semibold text-amber-900">{stats.pending} file{stats.pending === 1 ? '' : 's'} waiting for a human decision</p>
              <p className="text-xs text-amber-700">Accept, reject, or request a cleaner scan.</p>
            </button>
          )}
          {stats.total === 0 && (
            <p className="text-sm text-slate-500">No files yet. Drop contracts, invoices, or IDs to start a review pack.</p>
          )}
          {stats.total > 0 && stats.pending === 0 && stats.identityReady && (
            <p className="text-sm text-emerald-700">Inbox is clear. Export a report when you are ready to share.</p>
          )}
        </div>

        <div className="intel-card p-5">
          <h2 className="text-sm font-bold text-slate-900 mb-3">Packs</h2>
          <div className="space-y-2">
            {packs.map(pack => {
              const review = ws.packReviews[pack];
              return (
                <div key={pack} className="flex items-center justify-between text-sm">
                  <span className="text-slate-700">{PACK_LABELS[pack]}</span>
                  <span className="text-xs font-semibold text-slate-500">{review?.completeness ?? 0}%</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="intel-card p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-slate-900">Recent files</h2>
          <button onClick={() => nav('documents')} className="text-xs font-semibold text-cyan-700 flex items-center gap-1">
            All documents <ArrowRight className="w-3 h-3" />
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="text-sm text-slate-500">Nothing uploaded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {recent.map(doc => (
              <li key={doc.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900 truncate">{doc.name}</p>
                  <p className="text-xs text-slate-500">{doc.type.replace(/_/g, ' ')} · {doc.status.replace(/_/g, ' ')}</p>
                </div>
                <span className="text-xs font-bold text-slate-500">{doc.review?.riskScore ?? '—'}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
};

export default Dashboard;
