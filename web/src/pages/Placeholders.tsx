import { Link } from 'react-router-dom';
import { PhasePanel } from '../components/ui/PhasePanel';
import { RequirePermission } from '../components/ui/RequirePermission';

function Page({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-white">{title}</h1>
        <p className="text-sm text-slate-400">{intro}</p>
      </div>
      {children}
    </div>
  );
}

export function Control() {
  return (
    <RequirePermission permission="control:request">
      <Page title="Machine Control" intro="Simulated operating controls with approval workflow.">
        <PhasePanel phase={5} title="Simulated control and approvals" items={[
          'Operators request Start / Stop / Pause / Restart',
          'Supervisors approve or reject; statuses Pending → Completed',
          'Approved actions change the authoritative simulated state and the 3D animation',
          'Full audit trail; never connected to physical equipment',
        ]} />
        <div className="panel border-crit/30 p-4 text-sm text-slate-300">
          <div className="panel-title text-crit/80">Emergency response information</div>
          <p className="mt-2">This website is not an emergency stop. In a real facility, use the physical emergency-stop devices and follow site safety procedures.</p>
        </div>
      </Page>
    </RequirePermission>
  );
}

export function NotFound() {
  return (
    <div className="grid min-h-[50vh] place-items-center text-center">
      <div>
        <div className="font-mono text-4xl text-accent">404</div>
        <p className="mt-2 text-slate-400">This page does not exist.</p>
        <Link to="/" className="btn-primary mt-4">Back to the site</Link>
      </div>
    </div>
  );
}
