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
    <span className="grid h-4 min-w-4 place-items-center bg-warn px-1 font-mono text-[10px] font-bold text-ink-950"
      title={`${n} control request${n > 1 ? 's' : ''} waiting for approval`}>{n}</span>
  );
}

function Logo() {
  return (
    <NavLink to="/" className="flex shrink-0 items-center bg-accent py-3 pl-5 pr-10 font-display text-[19px] font-extrabold uppercase leading-none tracking-[0.04em] text-ink-900 [clip-path:polygon(0_0,100%_0,86%_100%,0_100%)]"
      title="Digital Twin · Predictive Maintenance">
      Digital&nbsp;Twin<span className="ml-1 hidden font-semibold opacity-70 sm:inline">/ PdM</span>
    </NavLink>
  );
}

function MainNav() {
  const role = useRole();
  return (
    <nav className="flex shrink-0 items-stretch gap-6 overflow-x-auto border-b border-ink-600 bg-ink-900 px-6" aria-label="Main">
      {NAV.map(({ to, label, icon: Icon, permissions, end }) => {
        const locked = permissions ? !permissions.some((p) => can(role, p)) : false;
        return (
          <NavLink
            key={to}
            to={to}
            end={end}
            title={locked ? `${label} (staff sign-in required)` : label}
            className={({ isActive }) =>
              `relative flex shrink-0 items-center gap-2 whitespace-nowrap py-2.5 font-display text-[15px] font-semibold uppercase tracking-[0.08em] transition ${
                isActive ? 'text-white shadow-[inset_0_-3px_0_var(--color-accent)]' : 'text-slate-400 hover:text-white'
              }`
            }
          >
            <Icon size={15} className="shrink-0 opacity-70" />
            {label}
            {locked && <Lock size={11} className="text-slate-600" />}
            {to === '/control' && <PendingBadge />}
          </NavLink>
        );
      })}
    </nav>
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
    <header className="relative z-30 flex h-12 shrink-0 items-stretch gap-4 border-b border-ink-600 bg-ink-950 pr-4">
      <Logo />
      <div className="flex min-w-0 flex-1 items-center">
        <div className="truncate font-mono text-[11px] uppercase tracking-wider text-slate-400">{name || 'Industrial Digital Twin'}</div>
      </div>
      <div className="flex items-center"><DataModeBadge mode="SIMULATION" long /></div>
      <div
        className={`hidden items-center gap-1.5 font-mono text-[11px] uppercase sm:flex ${connection === 'online' ? 'text-ok' : connection === 'offline' ? 'text-crit' : 'text-slate-400'}`}
        title={`Last state sync: ${timeAgo(lastSync)}`}
      >
        {connection === 'offline' ? <WifiOff size={14} /> : <Wifi size={14} />}
        {connection === 'online' ? 'Live feed connected' : connection === 'offline' ? 'Reconnecting…' : 'Connecting…'}
      </div>
      <div className="flex items-center"><AlertBell /></div>
      <div className="flex items-center"><Clock /></div>
      <div className="my-3 w-px bg-ink-600" />
      {user ? (
        <div className="flex items-center gap-2">
          <NavLink to="/profile" className="flex items-center gap-2 px-2 py-1 hover:bg-ink-800">
            <UserCircle2 size={20} className="text-accent" />
            <div className="hidden text-left leading-tight md:block">
              <div className="text-xs font-medium text-white">{user.name}</div>
              <div className="text-[10px] text-slate-500">{ROLE_LABELS[role]}</div>
            </div>
          </NavLink>
          <button className="btn-ghost px-2.5 py-1" onClick={() => { signOut(); navigate('/'); }} title="Sign out">
            <LogOut size={15} />
          </button>
        </div>
      ) : (
        <NavLink to="/login" className="btn-ghost my-auto py-1">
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
    <div className="flex items-center gap-2 border-b border-ink-600 bg-ink-950 px-6 py-1.5 font-mono text-[10.5px] text-slate-400">
      <Info size={13} className="shrink-0 text-warn" />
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
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar />
        <MainNav />
        <DemoBanner />
        <main className={`relative min-h-0 flex-1 ${fullBleed ? 'overflow-hidden' : 'overflow-y-auto p-4 lg:px-7 lg:py-6'}`}>
          <Suspense fallback={<PageLoading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    </div>
  );
}
