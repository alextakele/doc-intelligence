import React, { useEffect, useRef, useState } from 'react';
import { User } from '../types';
import { documentReviewService } from '../services/documentReviewService';
import { GoogleGenAI } from '@google/genai';
import { Bot, Send, X } from 'lucide-react';

interface ReviewAssistantProps { user: User; }

interface Msg { role: 'user' | 'assistant'; text: string; }

const apiKey = import.meta.env.VITE_GEMINI_API_KEY || process.env.VITE_GEMINI_API_KEY || '';

const ReviewAssistant: React.FC<ReviewAssistantProps> = ({ user }) => {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([
    { role: 'assistant', text: 'I only answer from files in this workspace: status, missing fields, risk, and what to do next.' },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const openEvt = () => setOpen(true);
    window.addEventListener('filewise:open-assistant', openEvt);
    return () => window.removeEventListener('filewise:open-assistant', openEvt);
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const localAnswer = (q: string) => {
    const ws = documentReviewService.workspace(user);
    const stats = documentReviewService.getStats(user);
    const names = ws.documents.map(d => d.name).join(', ') || 'none';
    const flags = ws.documents.flatMap(d => (d.review?.findings || []).filter(f => f.severity === 'critical').map(f => `${d.name}: ${f.title}`));
    if (/risk|flag|critical/i.test(q)) {
      return flags.length
        ? `Critical flags: ${flags.join('; ')}. Average risk ${stats.avgRisk}.`
        : `No critical flags. Average risk ${stats.avgRisk}. ${stats.pending} file(s) still need a human decision.`;
    }
    if (/missing|next/i.test(q)) {
      const missing = ws.documents.flatMap(d => (d.review?.missingFields || []).map(f => `${d.name}: ${f}`));
      return missing.length ? `Missing fields: ${missing.join('; ')}.` : 'No missing fields recorded on analyzed files.';
    }
    return `Workspace has ${stats.total} file(s): ${names}. ${stats.pending} need review. Face verified: ${stats.faceVerified ? 'yes' : 'no'}.`;
  };

  const send = async () => {
    const q = input.trim();
    if (!q || busy) return;
    setInput('');
    setMessages(m => [...m, { role: 'user', text: q }]);
    setBusy(true);
    try {
      if (!apiKey) {
        setMessages(m => [...m, { role: 'assistant', text: localAnswer(q) }]);
        return;
      }
      const ws = documentReviewService.workspace(user);
      const context = JSON.stringify({
        org: ws.orgName,
        documents: ws.documents.map(d => ({
          name: d.name, type: d.type, status: d.status, review: d.review, decision: d.humanDecision,
        })),
        identity: ws.verification?.status,
      }).slice(0, 12000);
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `You are Filewise, a document-review copilot for a startup workspace. Only use this JSON context. If the answer is not in the files, say so.\n\n${context}\n\nUser: ${q}`,
      });
      setMessages(m => [...m, { role: 'assistant', text: response.text || localAnswer(q) }]);
    } catch {
      setMessages(m => [...m, { role: 'assistant', text: localAnswer(q) }]);
    } finally {
      setBusy(false);
    }
  };

  if (!open) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 w-[min(100%-2rem,380px)] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[70vh]">
      <div className="flex items-center justify-between px-4 py-3 bg-slate-900 text-white">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-cyan-300" />
          <span className="text-sm font-semibold">Filewise assistant</span>
        </div>
        <button onClick={() => setOpen(false)}><X className="w-4 h-4" /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50">
        {messages.map((m, i) => (
          <div key={i} className={`text-sm px-3 py-2 rounded-xl ${m.role === 'user' ? 'bg-cyan-600 text-white ml-8' : 'bg-white border border-slate-200 mr-8'}`}>
            {m.text}
          </div>
        ))}
        <div ref={endRef} />
      </div>
      <form
        className="p-2 border-t flex gap-2"
        onSubmit={e => { e.preventDefault(); void send(); }}
      >
        <input
          className="niis-input flex-1 text-sm"
          value={input}
          onChange={e => setInput(e.target.value)}
          placeholder="Ask about this pack…"
        />
        <button type="submit" disabled={busy} className="btn-primary px-3">
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};

export default ReviewAssistant;
