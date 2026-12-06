import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, LogIn, ShieldCheck } from 'lucide-react';
import { endpoints, ApiError } from '../lib/api';
import { useAuth } from '../store/auth';

const DEMO_ACCOUNTS = ['operator', 'engineer', 'supervisor', 'admin'];

export function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const setSession = useAuth((s) => s.setSession);
  const navigate = useNavigate();

  useEffect(() => {
    endpoints.authConfig().then((c) => setEnabled(c.staffLoginEnabled)).catch(() => setEnabled(null));
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { token, user } = await endpoints.login(email, password);
      setSession(token, user);
      navigate('/');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server');
    } finally {
      setBusy(false);
    }
  }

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
          {import.meta.env.DEV && enabled && (
            <div className="mt-6 border-t border-ink-600 pt-4">
              <div className="panel-title mb-2">Development demo accounts · password demo1234</div>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((r) => (
                  <button key={r} type="button" className="btn-ghost py-1.5 text-xs capitalize"
                    onClick={() => { setEmail(`${r}@demo.local`); setPassword('demo1234'); }}>
                    {r}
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
