import { useState } from 'react';
import { FileText } from 'lucide-react';
import { can, type MaintenanceReport } from '@dt/shared';
import { useRole } from '../../store/auth';
import { errorText, mx } from '../../lib/maintenance';
import { ErrorLine, Modal } from '../maintenance/Bits';
import { ReportView } from '../reports/ReportView';

/** Writes a maintenance report on the recorded data up to the replay position. */
export function ReplayReportButton({ machineId, datasetId, cursor }: { machineId: string; datasetId: string; cursor: number }) {
  const role = useRole();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<MaintenanceReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!can(role, 'ai:use')) return null;
  return (
    <>
      <button className="btn-ghost px-2.5 text-xs" disabled={busy} title="Report on the recorded data from the start up to this reading"
        onClick={async () => {
          setBusy(true);
          setError(null);
          try { setReport(await mx.createReport({ machineId, source: 'historical', datasetId, cursor })); } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
        }}>
        <FileText size={14} /> {busy ? 'Writing…' : 'Report up to here'}
      </button>
      {error && <div className="w-full"><ErrorLine error={error} /></div>}
      {report && <Modal title="Maintenance report (recorded data)" onClose={() => setReport(null)} wide><ReportView report={report} /></Modal>}
    </>
  );
}
