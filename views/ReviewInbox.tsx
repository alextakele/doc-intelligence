import React, { useEffect, useState } from 'react';
import { User, Document, DocumentStatus, DOC_TYPE_META, ReviewAction } from '../types';
import { documentReviewService } from '../services/documentReviewService';
import { Check, RefreshCw, X, ShieldAlert } from 'lucide-react';

interface ReviewInboxProps { user: User; }

const ReviewInbox: React.FC<ReviewInboxProps> = ({ user }) => {
  const [docs, setDocs] = useState<Document[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});

  const reload = () => setDocs(documentReviewService.listDocuments(user));

  useEffect(() => {
    reload();
    const onWs = () => reload();
    window.addEventListener('filewise:workspace', onWs);
    return () => window.removeEventListener('filewise:workspace', onWs);
  }, [user.id]);

  const decide = (id: string, action: ReviewAction) => {
    documentReviewService.decide(user, id, action, note[id]);
    reload();
  };

  const queue = docs.filter(d =>
    d.status === DocumentStatus.PENDING_REVIEW ||
    d.status === DocumentStatus.ANALYZED ||
    (d.humanDecision === 'pending' && d.review)
  );

  return (
    <div className="space-y-5 slide-up">
      <div>
        <h1 className="text-2xl font-black text-slate-900">AI review inbox</h1>
        <p className="text-sm text-slate-500">Confirm or override the model. Human decision is the record.</p>
      </div>

      {queue.length === 0 ? (
        <div className="intel-card p-10 text-center text-sm text-slate-500">
          Nothing waiting. Analyzed files you already accepted live in Documents.
        </div>
      ) : queue.map(doc => (
        <div key={doc.id} className="intel-card p-5 space-y-3">
          <div className="flex justify-between gap-3">
            <div>
              <p className="font-bold text-slate-900">{doc.name}</p>
              <p className="text-xs text-slate-500">{DOC_TYPE_META[doc.type].label} · recommended: {doc.review?.recommendedAction}</p>
            </div>
            <div className="text-right">
              <p className="text-lg font-black text-slate-900">{doc.review?.riskScore ?? '—'}</p>
              <p className="text-[10px] uppercase tracking-wide text-slate-500">risk</p>
            </div>
          </div>
          <p className="text-sm text-slate-700">{doc.review?.summary}</p>
          {doc.review?.missingFields.length ? (
            <p className="text-xs text-amber-700">Missing: {doc.review.missingFields.join(', ')}</p>
          ) : null}
          <ul className="space-y-1">
            {(doc.review?.findings || []).map(f => (
              <li key={f.id} className="text-xs text-slate-600 flex gap-2">
                <ShieldAlert className={`w-3.5 h-3.5 flex-shrink-0 ${f.severity === 'critical' ? 'text-rose-500' : 'text-amber-500'}`} />
                <span><strong>{f.title}.</strong> {f.detail}</span>
              </li>
            ))}
          </ul>
          <textarea
            className="niis-input text-sm"
            rows={2}
            placeholder="Optional reviewer note"
            value={note[doc.id] || ''}
            onChange={e => setNote(n => ({ ...n, [doc.id]: e.target.value }))}
          />
          <div className="flex flex-wrap gap-2">
            <button onClick={() => decide(doc.id, 'accept')} className="btn-primary flex items-center gap-1 text-sm">
              <Check className="w-4 h-4" /> Accept
            </button>
            <button onClick={() => decide(doc.id, 'request_reupload')} className="btn-ghost flex items-center gap-1 text-sm">
              <RefreshCw className="w-4 h-4" /> Request re-upload
            </button>
            <button onClick={() => decide(doc.id, 'reject')} className="btn-ghost text-rose-600 flex items-center gap-1 text-sm">
              <X className="w-4 h-4" /> Reject
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};

export default ReviewInbox;
