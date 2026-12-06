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

export function AiCenter() {
  return (
    <RequirePermission permission="ai:use">
      <Page title="Agentic AI Center" intro="Ask questions about machine condition, causes and maintenance priorities.">
        <PhasePanel phase={4} title="AI maintenance assistant" items={[
          'Chat grounded in each machine’s readings and anomalies',
          '“Which machine should be inspected first?”',
          '“Compare the health of the two wind turbines”',
          'Structured maintenance reports with evidence and limitations',
          'LLM credentials kept on the server; rule-based mode clearly labelled',
          'Recommends only: cannot bypass control approvals',
        ]} />
      </Page>
    </RequirePermission>
  );
}

export function Comparison() {
  return (
    <Page title="Machine Comparison" intro="Compare two machines side by side.">
      <PhasePanel phase={4} title="Side-by-side comparison" items={[
        'Pick any two machines; only compatible metrics are compared',
        'WT-001 vs WT-002: RMS, kurtosis, crest factor, RPM trends',
        'Anomaly percentages, health scores and priorities',
        'Highlights which machine needs earlier diagnostic attention',
      ]} />
    </Page>
  );
}

export function Maintenance() {
  return (
    <RequirePermission permission="maintenance:manage">
      <Page title="Maintenance Center" intro="Alerts, inspection priorities, tasks and history.">
        <PhasePanel phase={4} title="Maintenance management" items={[
          'Alert inbox with acknowledge, assign and notes',
          'Maintenance tasks stored in the database',
          'Priority list from anomaly evidence and severity rules',
          'Report and inspection history',
        ]} />
      </Page>
    </RequirePermission>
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
