import React, { useState } from 'react';
import { User } from '../types';
import {
  validateEmail, validateFullName, validatePassword, validateConfirmPassword,
  validateForm, isValid, passwordStrength,
} from '../utils/validation';
import { AuthService } from '../services/authService';
import {
  UserPlus, Mail, Lock, Eye, EyeOff, Building2, ArrowRight,
  Shield, CheckCircle, AlertCircle, User as UserIcon, ScanSearch
} from 'lucide-react';

interface RegisterProps {
  onRegisterSuccess: (user: User, token: string, refreshToken?: string) => void;
  onSwitchToLogin: () => void;
}

const Register: React.FC<RegisterProps> = ({ onRegisterSuccess, onSwitchToLogin }) => {
  const [formData, setFormData] = useState({
    fullName: '', email: '', orgName: '', password: '', confirmPassword: '', agreeTerms: false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);

  const set = (field: string, value: string | boolean) => {
    setFormData(p => ({ ...p, [field]: value }));
    setErrors(p => {
      const n = { ...p };
      delete n[field];
      return n;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const eMap = validateForm(
      {
        fullName: formData.fullName,
        email: formData.email,
        password: formData.password,
        confirmPassword: formData.confirmPassword,
      },
      {
        fullName: validateFullName,
        email: validateEmail,
        password: validatePassword,
        confirmPassword: validateConfirmPassword(formData.password),
      }
    );
    if (!formData.agreeTerms) eMap.agreeTerms = 'Accept the terms to continue';
    setErrors(eMap);
    if (!isValid(eMap)) return;

    setLoading(true);
    const [first, ...rest] = formData.fullName.trim().split(/\s+/);
    const result = await AuthService.register({
      email: formData.email.trim().toLowerCase(),
      password: formData.password,
      first_name: first,
      last_name: rest.join(' ') || first,
      orgName: formData.orgName.trim() || undefined,
    });
    if (result.success && result.user && result.token) {
      onRegisterSuccess(result.user, result.token, result.refreshToken);
    } else {
      setErrors({ general: result.error || 'Could not create workspace.' });
    }
    setLoading(false);
  };

  const pw = passwordStrength(formData.password);

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--navy-950)' }}>
      <div className="hidden lg:flex flex-col justify-between w-2/5 p-12" style={{ background: 'var(--navy-900)', borderRight: '1px solid rgba(34,211,238,0.1)' }}>
        <div>
          <div className="flex items-center gap-3 mb-16">
            <div className="w-10 h-10 bg-gradient-to-br from-cyan-400 to-cyan-600 rounded-xl flex items-center justify-center">
              <ScanSearch className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="font-bold text-white">Filewise</div>
              <div className="text-[10px] text-cyan-400/80 uppercase tracking-wider">Document AI</div>
            </div>
          </div>
          <h2 className="text-3xl font-black text-white mb-4 leading-tight">Check an application file before it is submitted.</h2>
          <p className="text-slate-400 text-sm leading-relaxed mb-8">
            Upload the applicant's documents, run deterministic completeness and consistency checks, and record every reviewer decision with its evidence.
          </p>
          <div className="space-y-4">
            {[
              { title: 'Completeness', desc: 'Required documents and fields for the selected application template.' },
              { title: 'Cross-document consistency', desc: 'Names and dates compared across documents, Amharic and Gregorian aware.' },
              { title: 'Evidence-linked findings', desc: 'Every finding cites the document, page and rule version behind it.' },
              { title: 'Human review', desc: 'A reviewer confirms or dismisses each finding; nothing is decided automatically.' },
            ].map(f => (
              <div key={f.title} className="p-3 rounded-xl" style={{ background: 'rgba(34,211,238,0.05)', border: '1px solid rgba(34,211,238,0.1)' }}>
                <p className="text-sm font-semibold text-white">{f.title}</p>
                <p className="text-xs text-slate-400">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="secure-badge w-fit">
          <Shield className="w-3 h-3" /> Files stay in your workspace
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6">
          <h1 className="text-xl font-black text-slate-900">Create workspace</h1>
          <p className="text-xs text-slate-500 mb-5">You will be the administrator of this workspace and can invite reviewers later.</p>

          <form onSubmit={handleSubmit} className="space-y-4">
            {errors.general && (
              <div className="flex gap-2 p-3 bg-red-50 border border-red-200 rounded-xl text-sm text-red-700">
                <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" /> {errors.general}
              </div>
            )}

            <label className="block">
              <span className="text-xs font-bold text-slate-700">Your name</span>
              <div className="relative mt-1">
                <UserIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input className="niis-input pl-9" value={formData.fullName} onChange={e => set('fullName', e.target.value)} placeholder="Ada Lovelace" />
              </div>
              {errors.fullName && <p className="text-xs text-red-600 mt-1">{errors.fullName}</p>}
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">Work email</span>
              <div className="relative mt-1">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type="email" className="niis-input pl-9" value={formData.email} onChange={e => set('email', e.target.value)} placeholder="you@consultancy.com" />
              </div>
              {errors.email && <p className="text-xs text-red-600 mt-1">{errors.email}</p>}
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">Company</span>
              <div className="relative mt-1">
                <Building2 className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input className="niis-input pl-9" value={formData.orgName} onChange={e => set('orgName', e.target.value)} placeholder="Consultancy name" />
              </div>
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">Password</span>
              <div className="relative mt-1">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input type={showPw ? 'text' : 'password'} className="niis-input pl-9 pr-10" value={formData.password} onChange={e => set('password', e.target.value)} />
                <button type="button" onClick={() => setShowPw(v => !v)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              {formData.password && (
                <div className="mt-1.5 flex gap-1">
                  {[1, 2, 3, 4].map(i => (
                    <div key={i} className={`h-1 flex-1 rounded-full ${pw.score >= i ? pw.color : 'bg-slate-200'}`} />
                  ))}
                </div>
              )}
              {errors.password && <p className="text-xs text-red-600 mt-1">{errors.password}</p>}
            </label>

            <label className="block">
              <span className="text-xs font-bold text-slate-700">Confirm password</span>
              <input type="password" className="niis-input mt-1" value={formData.confirmPassword} onChange={e => set('confirmPassword', e.target.value)} />
              {formData.confirmPassword && formData.password === formData.confirmPassword && (
                <p className="text-xs text-emerald-600 mt-1 flex items-center gap-1"><CheckCircle className="w-3 h-3" />Match</p>
              )}
              {errors.confirmPassword && <p className="text-xs text-red-600 mt-1">{errors.confirmPassword}</p>}
            </label>

            <label className="flex items-start gap-2.5 cursor-pointer">
              <input type="checkbox" checked={formData.agreeTerms} onChange={e => set('agreeTerms', e.target.checked)} className="mt-0.5" />
              <span className="text-xs text-slate-600">I agree to the Terms and Privacy Policy. Filewise flags possible issues for a human reviewer; it does not authenticate documents or give legal advice.</span>
            </label>
            {errors.agreeTerms && <p className="text-xs text-red-600">{errors.agreeTerms}</p>}

            <button type="submit" disabled={loading} className="btn-primary w-full py-3 flex items-center justify-center gap-2">
              {loading ? 'Creating…' : <><UserPlus className="w-4 h-4" /> Create workspace <ArrowRight className="w-4 h-4" /></>}
            </button>
          </form>

          <p className="text-center text-xs text-slate-500 mt-4">
            Already have an account?{' '}
            <button type="button" onClick={onSwitchToLogin} className="text-cyan-600 font-bold">Sign in</button>
          </p>
        </div>
      </div>
    </div>
  );
};

export default Register;
