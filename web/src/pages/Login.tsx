import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, ShieldCheck } from 'lucide-react';
import { ROLE_LABELS } from '@dt/shared';
import { endpoints, ApiError, type AuthConfig } from '../lib/api';
import { useAuth } from '../store/auth';

const ROLE_HINT: Record<string, string> = {
  operator: 'Request machine controls, report problems',
  engineer: 'AI analysis, maintenance, data import, scenarios',
  supervisor: 'Approve or reject control requests, audit',
  admin: 'Everything, plus users and settings',
};

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [demo, setDemo] = useState<AuthConfig['demoLogins']>(null);
  const setSession = useAuth((s) => s.setSession);
  const navigate = useNavigate();

  useEffect(() => {
    endpoints.authConfig().then((c) => { setEnabled(c.staffLoginEnabled); setDemo(c.demoLogins); }).catch(() => setEnabled(null));
  }, []);

  async function signIn(mail: string, pass: string) {
    setBusy(true);
    setError(null);
    try {
      const { token, user } = await endpoints.login(mail, pass);
      setSession(token, user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server');
    } finally {
      setBusy(false);
    }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); void signIn(email, password); };

  return (
    <div className="grid min-h-full place-items-center p-6">
      <div className="w-full max-w-md">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft size={15} /> Explore the public demonstration
        </Link>
        <div className="panel p-8">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl border border-accent/40 bg-accent/10 text-accent">
              <ShieldCheck size={20} />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-white">Staff sign in</h1>
              <p className="text-xs text-slate-400">Industrial Digital Twin · Predictive Maintenance</p>
            </div>
          </div>
          {enabled === false && (
            <p className="mt-5 rounded-xl border border-warn/30 bg-warn/10 p-3 text-xs text-amber-200">
              Staff login is not configured on this server. The public demonstration remains available.
            </p>
          )}
          <form className="mt-6 space-y-4" onSubmit={submit}>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-400">Email</span>
              <input className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-xs font-medium text-slate-400">Password</span>
              <input className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {error && <p className="text-sm text-crit" role="alert">{error}</p>}
            <button className="btn-primary w-full" disabled={busy || enabled === false}>
              <LogIn size={16} /> {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>
          {demo && (
            <div className="mt-6 border-t border-ink-600 pt-4">
              <div className="panel-title">Try a staff role</div>
              <p className="mt-1 text-xs text-slate-400">
                Shared demonstration accounts (password <span className="font-mono text-slate-200">{demo.password}</span>). Everything they can do
                acts on the simulation only.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {demo.accounts.map((a) => (
                  <button key={a.email} type="button" disabled={busy} onClick={() => { setEmail(a.email); setPassword(demo.password); void signIn(a.email, demo.password); }}
                    className="rounded-xl border border-ink-600 bg-ink-900/50 px-3 py-2 text-left hover:border-accent/60 disabled:opacity-50">
                    <div className="text-sm font-medium text-white">{ROLE_LABELS[a.role]}</div>
                    <div className="text-[11px] text-slate-400">{ROLE_HINT[a.role]}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
