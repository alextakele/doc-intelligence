import React, { useCallback, useEffect, useState } from 'react';
import { User, CaseSummary, CaseTemplate } from '../types';
import { platformApi, describeError } from '../services/platformApi';
import { CaseStatusPill, ErrorBanner, Spinner, formatDate, navigate } from '../components/ui';
import { Plus, Search } from 'lucide-react';

interface CasesProps { user: User; }

const Cases: React.FC<CasesProps> = ({ user }) => {
  void user;
  const [cases, setCases] = useState<CaseSummary[] | null>(null);
  const [templates, setTemplates] = useState<CaseTemplate[]>([]);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [subject, setSubject] = useState('');
  const [templateKey, setTemplateKey] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      const [nextCases, nextTemplates] = await Promise.all([
        platformApi.listCases(), platformApi.listTemplates(),
      ]);
      setCases(nextCases);
      setTemplates(nextTemplates);
      setTemplateKey(current => current || nextTemplates[0]?.key || '');
      setError('');
    } catch (e) {
      setError(describeError(e));
      setCases([]);
    }
  }, []);

  useEffect(() => {
    void load();
    const onSearch = (e: Event) => {
      const q = (e as CustomEvent).detail?.query;
      if (typeof q === 'string') setQuery(q);
    };
    window.addEventListener('filewise:refresh', load);
    window.addEventListener('filewise:search', onSearch);
    return () => {
      window.removeEventListener('filewise:refresh', load);
      window.removeEventListener('filewise:search', onSearch);
    };
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setError('');
    try {
      const created = await platformApi.createCase(subject.trim() || null, templateKey);
      setSubject('');
      navigate('case', created.id);
    } catch (err) {
      setError(describeError(err));
    } finally {
      setCreating(false);
    }
  };

  const filtered = (cases || []).filter(c => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return `${c.reference} ${c.subject_name || ''}`.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-5 slide-up">
      <div>
        <h1 className="text-2xl font-black text-slate-900">Cases</h1>
        <p className="text-sm text-slate-500">Create a document review case from an available workflow template.</p>
      </div>

      {error && <ErrorBanner message={error} onClose={() => setError('')} />}

      <form onSubmit={create} className="intel-card p-4 flex flex-wrap gap-2 items-end">
        <label className="flex-1 min-w-[220px]">
          <span className="text-xs font-bold text-slate-700">Reference name (optional)</span>
          <input
            className="niis-input mt-1"
            value={subject}
            onChange={e => setSubject(e.target.value)}
            placeholder="Person, company, or file reference"
            maxLength={255}
          />
        </label>
        <label className="min-w-[220px]">
          <span className="text-xs font-bold text-slate-700">Workflow template</span>
          <select className="niis-input mt-1" value={templateKey} onChange={e => setTemplateKey(e.target.value)} required>
            {templates.map(t => <option key={t.key} value={t.key}>{t.name} · v{t.version}</option>)}
          </select>
        </label>
        <button type="submit" disabled={creating || templates.length === 0} className="btn-primary flex items-center gap-2 disabled:opacity-60">
          <Plus className="w-4 h-4" /> {creating ? 'Creating…' : 'New case'}
        </button>
      </form>

      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
        <input
          className="niis-input pl-9"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Filter by reference or name"
        />
      </div>

      {cases === null ? (
        <Spinner label="Loading cases…" />
      ) : filtered.length === 0 ? (
        <div className="intel-card p-8 text-center text-sm text-slate-500">
          {cases.length === 0 ? 'No cases yet. Create one above.' : 'No case matches that filter.'}
        </div>
      ) : (
        <div className="intel-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="text-left px-4 py-2 font-semibold">Case</th>
                <th className="text-left px-4 py-2 font-semibold hidden md:table-cell">Created</th>
                <th className="text-right px-4 py-2 font-semibold">Docs</th>
                <th className="text-right px-4 py-2 font-semibold">Open</th>
                <th className="text-right px-4 py-2 font-semibold">High</th>
                <th className="text-left px-4 py-2 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map(c => (
                <tr key={c.id} className="hover:bg-slate-50 cursor-pointer" onClick={() => navigate('case', c.id)}>
                  <td className="px-4 py-2.5">
                    <p className="font-semibold text-slate-900">{c.reference}</p>
                    <p className="text-xs text-slate-500">{c.subject_name || 'No name recorded'}</p>
                    <p className="text-[11px] text-slate-400">{c.template_key || 'No template selected'}</p>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500 hidden md:table-cell">{formatDate(c.created_at)}</td>
                  <td className="px-4 py-2.5 text-right">{c.document_count ?? 0}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-amber-700">{c.open_findings ?? 0}</td>
                  <td className="px-4 py-2.5 text-right font-semibold text-rose-700">{c.high_open_findings ?? 0}</td>
                  <td className="px-4 py-2.5"><CaseStatusPill status={c.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default Cases;
