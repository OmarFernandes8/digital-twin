import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  Boxes, Bot, Database, GitCompareArrows, Wrench, Power, Users, LayoutGrid, Lock, LogIn, LogOut, UserCircle2, Info, Wifi, WifiOff, ScrollText,
} from 'lucide-react';
import { can, ROLE_LABELS, type Permission } from '@dt/shared';
import { useAuth, useRole } from '../../store/auth';
import { startSiteSync, useSite } from '../../store/site';
import { DataModeBadge } from '../ui/badges';
import { timeAgo } from '../../lib/format';
import { AlertBell } from '../alerts/AlertBell';
import { useLive } from '../../store/live';
import { cx } from '../../lib/controls';

const NAV: Array<{ to: string; label: string; icon: typeof Boxes; permissions?: Permission[]; end?: boolean }> = [
  { to: '/', label: 'Site Overview', icon: Boxes, end: true },
  { to: '/machines', label: 'Machines', icon: LayoutGrid },
  { to: '/data', label: 'Historical Data', icon: Database },
  { to: '/ai', label: 'Agentic AI Center', icon: Bot, permissions: ['ai:use'] },
  { to: '/compare', label: 'Comparison', icon: GitCompareArrows, permissions: ['machine:view-detail'] },
  { to: '/maintenance', label: 'Maintenance', icon: Wrench, permissions: ['alerts:view'] },
  { to: '/control', label: 'Machine Control', icon: Power, permissions: ['control:request', 'control:approve', 'scenarios:run'] },
  { to: '/audit', label: 'Audit & Activity', icon: ScrollText, permissions: ['audit:view'] },
  { to: '/staff', label: 'Staff Management', icon: Users, permissions: ['users:manage'] },
];

/** Control requests waiting for a decision, for approvers. */
function PendingBadge() {
  const role = useRole();
  const user = useAuth((s) => s.user?.id);
  const changedAt = useLive((s) => s.controlsChangedAt);
  const [n, setN] = useState(0);
  const approver = can(role, 'control:approve');
  useEffect(() => {
    if (!approver) { setN(0); return; }
    cx.summary().then((s) => setN(s.pending - s.mine)).catch(() => setN(0));
  }, [approver, changedAt, user]);
  if (!n) return null;
  return (
    <span className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-warn px-1 font-mono text-[10px] font-bold text-ink-950 lg:static"
      title={`${n} control request${n > 1 ? 's' : ''} waiting for approval`}>{n}</span>
  );
}

function Logo() {
  return (
    <div className="flex items-center gap-3 px-2">
      <div className="relative grid h-9 w-9 place-items-center rounded-xl border border-accent/40 bg-accent/10">
        <div className="h-4 w-4 rounded-full border-2 border-accent shadow-[0_0_12px_#22d3ee]" />
      </div>
      <div className="hidden leading-tight lg:block">
        <div className="text-sm font-bold tracking-wide text-white">Digital Twin</div>
        <div className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Predictive Maintenance</div>
      </div>
    </div>
  );
}

function Sidebar() {
  const role = useRole();
  return (
    <aside className="flex w-16 shrink-0 flex-col border-r border-ink-700 bg-ink-900/90 py-4 lg:w-60">
      <Logo />
      <nav className="mt-8 flex flex-1 flex-col gap-1 px-2" aria-label="Main">
        {NAV.map(({ to, label, icon: Icon, permissions, end }) => {
          const locked = permissions ? !permissions.some((p) => can(role, p)) : false;
          return (
            <NavLink
              key={to}
              to={to}
              end={end}
              title={label}
              className={({ isActive }) =>
                `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                  isActive
                    ? 'bg-accent/10 text-white before:absolute before:left-0 before:top-2 before:bottom-2 before:w-0.5 before:rounded-full before:bg-accent'
                    : 'text-slate-400 hover:bg-ink-800 hover:text-slate-100'
                }`
              }
            >
              <Icon size={18} className="shrink-0" />
              <span className="hidden flex-1 lg:block">{label}</span>
              {locked && <Lock size={12} className="hidden text-slate-600 lg:block" />}
              {to === '/control' && <PendingBadge />}
            </NavLink>
          );
        })}
      </nav>
      <div className="mx-2 hidden rounded-xl border border-ink-600 bg-ink-850 p-3 text-[11px] leading-relaxed text-slate-500 lg:block">
        Graduation project · GIU<br />Agentic AI for Predictive Maintenance Using Digital Twins
      </div>
    </aside>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="font-mono text-xs text-slate-400">{now.toLocaleTimeString([], { hour12: false })}</span>;
}

function TopBar() {
  const { user, signOut } = useAuth();
  const role = useRole();
  const name = useSite((s) => s.name);
  const connection = useSite((s) => s.connection);
  const lastSync = useSite((s) => s.lastSync);
  const navigate = useNavigate();
  const [, force] = useState(0);
  useEffect(() => {
    const t = setInterval(() => force((n) => n + 1), 5000);
    return () => clearInterval(t);
  }, []);

  return (
    <header className="relative z-30 flex h-14 shrink-0 items-center gap-4 border-b border-ink-700 bg-ink-900/70 px-4 backdrop-blur">
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-semibold text-white">{name || 'Industrial Digital Twin'}</div>
      </div>
      <DataModeBadge mode="SIMULATION" long />
      <div
        className={`hidden items-center gap-1.5 text-xs sm:flex ${connection === 'online' ? 'text-ok' : connection === 'offline' ? 'text-crit' : 'text-slate-400'}`}
        title={`Last state sync: ${timeAgo(lastSync)}`}
      >
        {connection === 'offline' ? <WifiOff size={14} /> : <Wifi size={14} />}
        {connection === 'online' ? 'Data stream connected' : connection === 'offline' ? 'Reconnecting…' : 'Connecting…'}
      </div>
      <AlertBell />
      <Clock />
      <div className="h-6 w-px bg-ink-600" />
      {user ? (
        <div className="flex items-center gap-2">
          <NavLink to="/profile" className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-ink-800">
            <UserCircle2 size={20} className="text-accent" />
            <div className="hidden text-left leading-tight md:block">
              <div className="text-xs font-medium text-white">{user.name}</div>
              <div className="text-[10px] text-slate-500">{ROLE_LABELS[role]}</div>
            </div>
          </NavLink>
          <button className="btn-ghost px-2.5 py-1.5" onClick={() => { signOut(); navigate('/'); }} title="Sign out">
            <LogOut size={15} />
          </button>
        </div>
      ) : (
        <NavLink to="/login" className="btn-ghost py-1.5">
          <LogIn size={15} /> <span className="hidden sm:inline">Staff sign in</span>
        </NavLink>
      )}
    </header>
  );
}

function PageLoading() {
  return (
    <div className="grid min-h-[40vh] place-items-center text-sm text-slate-400" role="status">
      <div className="flex items-center gap-3"><span className="h-4 w-4 animate-spin rounded-full border-2 border-accent border-t-transparent" />Loading…</div>
    </div>
  );
}

function DemoBanner() {
  return (
    <div className="flex items-center gap-2 border-b border-warn/20 bg-warn/[0.06] px-4 py-1.5 text-[11px] text-amber-200/80">
      <Info size={13} className="shrink-0" />
      Demonstration facility. Readings are generated by a simulation, not measured by physical sensors, and controls never reach real equipment.
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  useEffect(() => startSiteSync(), []);
  // Refresh the stored profile: role or machine access may have changed since sign-in.
  const token = useAuth((s) => s.token);
  useEffect(() => {
    if (!token) return;
    cx.me().then(({ user }) => useAuth.setState({ user })).catch(() => undefined);
  }, [token]);
  const fullBleed = location.pathname === '/';
  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <DemoBanner />
        <main className={`relative min-h-0 flex-1 ${fullBleed ? 'overflow-hidden' : 'overflow-y-auto p-4 lg:p-6'}`}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
