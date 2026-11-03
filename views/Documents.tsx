import React, { useEffect, useRef, useState } from 'react';
import {
  User, Document, DocumentType, DocumentStatus, DOC_TYPE_META, PACK_LABELS,
} from '../types';
import { documentReviewService } from '../services/documentReviewService';
import {
  Upload, CheckCircle, X, Trash2, Loader, AlertCircle, Eye, ShieldAlert,
} from 'lucide-react';

interface DocumentsProps { user: User; }

const statusConfig: Record<DocumentStatus, { label: string; color: string }> = {
  [DocumentStatus.UPLOADING]: { label: 'Uploading', color: 'bg-blue-50 text-blue-700' },
  [DocumentStatus.PROCESSING]: { label: 'AI processing', color: 'bg-violet-50 text-violet-700' },
  [DocumentStatus.ANALYZED]: { label: 'Analyzed', color: 'bg-emerald-50 text-emerald-700' },
  [DocumentStatus.VERIFIED]: { label: 'Verified', color: 'bg-emerald-50 text-emerald-800' },
  [DocumentStatus.PENDING_REVIEW]: { label: 'Needs review', color: 'bg-amber-50 text-amber-700' },
  [DocumentStatus.REJECTED]: { label: 'Rejected', color: 'bg-red-50 text-red-700' },
};

const Documents: React.FC<DocumentsProps> = ({ user }) => {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [selectedType, setSelectedType] = useState<DocumentType>(DocumentType.PASSPORT);
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<Document | null>(null);
  const [query, setQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const reload = () => setDocuments(documentReviewService.listDocuments(user));

  useEffect(() => {
    reload();
    const onWs = () => reload();
    const onSearch = (e: Event) => {
      const q = (e as CustomEvent).detail?.query;
      if (typeof q === 'string') setQuery(q);
    };
    window.addEventListener('filewise:workspace', onWs);
    window.addEventListener('filewise:search', onSearch);
    return () => {
      window.removeEventListener('filewise:workspace', onWs);
      window.removeEventListener('filewise:search', onSearch);
    };
  }, [user.id]);

  const ingest = async (files: FileList | File[]) => {
    setError('');
    setUploading(true);
    try {
      for (const file of Array.from(files)) {
        await documentReviewService.uploadDocument(user, file, selectedType);
      }
      reload();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const filtered = documents.filter(d => {
    if (!query.trim()) return true;
    const hay = `${d.name} ${d.type} ${JSON.stringify(d.review?.extractedFields || {})}`.toLowerCase();
    return hay.includes(query.toLowerCase());
  });

  return (
    <div className="space-y-5 slide-up">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Documents</h1>
        <p className="text-sm text-slate-500">Upload a file, pick its type, and Filewise extracts + reviews it.</p>
      </div>

      {error && (
        <div className="alert alert-error flex gap-2">
          <AlertCircle className="w-4 h-4 mt-0.5" /> {error}
          <button className="ml-auto" onClick={() => setError('')}><X className="w-4 h-4" /></button>
        </div>
      )}

      <div className="intel-card p-5 space-y-3">
        <div className="flex flex-wrap gap-2">
          {Object.values(DocumentType).map(type => (
            <button
              key={type}
              onClick={() => setSelectedType(type)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border ${
                selectedType === type ? 'bg-cyan-600 text-white border-cyan-600' : 'bg-white text-slate-600 border-slate-200'
              }`}
            >
              {DOC_TYPE_META[type].label}
            </button>
          ))}
        </div>
        <div
          onDragOver={e => { e.preventDefault(); setDragOver(true); }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => { e.preventDefault(); setDragOver(false); if (e.dataTransfer.files.length) void ingest(e.dataTransfer.files); }}
          onClick={() => fileInputRef.current?.click()}
          className={`cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition ${
            dragOver ? 'border-cyan-500 bg-cyan-50' : 'border-slate-200 bg-slate-50'
          }`}
        >
          <Upload className="w-8 h-8 text-cyan-600 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-800">
            {uploading ? 'Uploading…' : `Drop ${DOC_TYPE_META[selectedType].label.toLowerCase()} here`}
          </p>
          <p className="text-xs text-slate-500 mt-1">JPG, PNG, WebP, or PDF · max 12MB · tagged as {PACK_LABELS[DOC_TYPE_META[selectedType].pack]}</p>
          <input ref={fileInputRef} type="file" accept="image/*,application/pdf" className="hidden" multiple onChange={e => e.target.files && ingest(e.target.files)} />
        </div>
      </div>

      <div className="space-y-2">
        {filtered.length === 0 ? (
          <div className="intel-card p-8 text-center text-sm text-slate-500">No documents in this workspace yet.</div>
        ) : filtered.map(doc => {
          const cfg = statusConfig[doc.status];
          return (
            <div key={doc.id} className="intel-card p-4 flex gap-4 items-start">
              <div className="w-16 h-16 rounded-lg bg-slate-100 overflow-hidden flex-shrink-0">
                {doc.base64 && doc.mimeType?.startsWith('image/') ? (
                  <img src={`data:${doc.mimeType};base64,${doc.base64}`} alt="" className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[10px] text-slate-400">FILE</div>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-slate-900 truncate">{doc.name}</p>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cfg.color}`}>{cfg.label}</span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {DOC_TYPE_META[doc.type].label} · {PACK_LABELS[doc.pack]}
                  {doc.review ? ` · risk ${doc.review.riskScore}` : ''}
                </p>
                {doc.review && <p className="text-xs text-slate-600 mt-1 line-clamp-2">{doc.review.summary}</p>}
                {doc.status === DocumentStatus.PROCESSING && (
                  <p className="text-xs text-violet-600 mt-1 flex items-center gap-1"><Loader className="w-3 h-3 animate-spin" /> Extracting fields and scanning for issues…</p>
                )}
              </div>
              <div className="flex gap-1">
                <button className="btn-ghost p-2" onClick={() => setPreview(doc)} title="Preview"><Eye className="w-4 h-4" /></button>
                <button className="btn-ghost p-2 text-rose-500" onClick={() => { documentReviewService.deleteDocument(user, doc.id); reload(); }} title="Delete"><Trash2 className="w-4 h-4" /></button>
              </div>
            </div>
          );
        })}
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start mb-3">
              <div>
                <h3 className="font-bold text-slate-900">{preview.name}</h3>
                <p className="text-xs text-slate-500">{DOC_TYPE_META[preview.type].label}</p>
              </div>
              <button onClick={() => setPreview(null)}><X className="w-5 h-5" /></button>
            </div>
            {preview.base64 && preview.mimeType?.startsWith('image/') && (
              <img src={`data:${preview.mimeType};base64,${preview.base64}`} alt="" className="w-full rounded-lg border mb-4 max-h-64 object-contain bg-slate-50" />
            )}
            {preview.review && (
              <>
                <p className="text-sm text-slate-700 mb-3">{preview.review.summary}</p>
                <div className="grid grid-cols-2 gap-2 mb-3">
                  {Object.entries(preview.review.extractedFields).map(([k, v]) => (
                    <div key={k} className="bg-slate-50 rounded-lg px-2 py-1.5">
                      <p className="text-[10px] uppercase text-slate-500 font-bold">{k}</p>
                      <p className="text-xs font-medium text-slate-800 truncate">{String(v)}</p>
                    </div>
                  ))}
                </div>
                {preview.review.findings.map(f => (
                  <div key={f.id} className="flex gap-2 text-xs mb-1">
                    {f.severity === 'critical' ? <ShieldAlert className="w-3.5 h-3.5 text-rose-500" /> :
                      f.severity === 'warning' ? <AlertCircle className="w-3.5 h-3.5 text-amber-500" /> :
                      <CheckCircle className="w-3.5 h-3.5 text-slate-400" />}
                    <span><strong>{f.title}.</strong> {f.detail}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default Documents;
