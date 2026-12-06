import PDFDocument from 'pdfkit';
import { PRIORITY_META, type MaintenanceReport } from '@dt/shared';

/** The built-in PDF fonts cover WinAnsi only: map other characters to plain equivalents. */
const REPLACE: Record<string, string> = { '≈': '~', '→': '->', '≥': '>=', '≤': '<=', 'σ': 'sd', '−': '-', '×': 'x', '…': '...', '✓': 'v' };
export function pdfText(s: string): string {
  return s
    .replace(/[≈→≥≤σ−×…✓]/g, (c) => REPLACE[c] ?? c)
    .replace(/[^\x09\x0A\x0D\x20-\x7E -ÿ–—‘’“”•€]/g, '?');
}

const INK = '#111827';
const MUTED = '#6b7280';
const ACCENT = '#0e7490';
const STATUS_COLOR: Record<string, string> = { normal: '#15803d', warning: '#b45309', critical: '#b91c1c', unknown: MUTED, unavailable: MUTED };

export function renderReportPdf(r: MaintenanceReport): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50, bufferPages: true, info: { Title: pdfText(r.title), Author: 'Industrial Digital Twin', Subject: 'Maintenance report' } });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width - 100;
    const t = (s: string) => pdfText(s);
    const heading = (s: string) => {
      if (doc.y > doc.page.height - 120) doc.addPage();
      doc.moveDown(0.8).font('Helvetica-Bold').fontSize(12).fillColor(ACCENT).text(t(s));
      doc.moveTo(50, doc.y + 2).lineTo(50 + W, doc.y + 2).strokeColor('#e5e7eb').lineWidth(0.7).stroke();
      doc.moveDown(0.5).font('Helvetica').fontSize(9.5).fillColor(INK);
    };
    const para = (s: string, opts: PDFKit.Mixins.TextOptions = {}) => doc.font('Helvetica').fontSize(9.5).fillColor(INK).text(t(s), { width: W, ...opts }).moveDown(0.35);
    const bullet = (s: string, color = INK) => doc.font('Helvetica').fontSize(9.5).fillColor(color).text(t(`•  ${s}`), { width: W, indent: 0 }).moveDown(0.15);
    const kv = (k: string, v: string) => {
      doc.font('Helvetica-Bold').fontSize(9.5).fillColor(MUTED).text(t(`${k}: `), { continued: true }).font('Helvetica').fillColor(INK).text(t(v), { width: W });
    };

    // Title block
    doc.font('Helvetica-Bold').fontSize(17).fillColor(INK).text(t(r.title), { width: W });
    doc.moveDown(0.3).font('Helvetica').fontSize(9).fillColor(MUTED).text(t(`Report ${r.id} - generated ${r.createdAt.replace('T', ' ').slice(0, 19)} UTC by ${r.createdBy}`));
    const modeLabel = r.mode === 'llm' ? `Language model analysis (${r.model})` : 'Rule-based analysis (no language model)';
    const srcLabel = r.dataSource.mode === 'SIMULATION' ? 'SIMULATION' : 'HISTORICAL REPLAY';
    doc.moveDown(0.5);
    const y0 = doc.y;
    doc.roundedRect(50, y0, W, 30, 4).fillColor('#f3f4f6').fill();
    doc.fillColor(INK).font('Helvetica-Bold').fontSize(9).text(t(`Data source: ${srcLabel}`), 60, y0 + 6, { width: W / 2 - 10 });
    doc.font('Helvetica').text(t(modeLabel), 60, y0 + 17, { width: W / 2 - 10 });
    const pr = PRIORITY_META[r.priority.level].label;
    doc.font('Helvetica-Bold').fillColor(r.priority.level === 'urgent' ? '#b91c1c' : r.priority.level === 'high' ? '#b45309' : INK)
      .text(t(`Priority: ${pr} (${r.priority.score}/100)`), 50 + W / 2, y0 + 6, { width: W / 2 - 10, align: 'right' });
    doc.fillColor(STATUS_COLOR[r.health.status] ?? INK).text(t(`Health: ${r.health.score ?? '-'}/100 (${r.health.status})`), 50 + W / 2, y0 + 17, { width: W / 2 - 10, align: 'right' });
    doc.x = 50;
    doc.y = y0 + 40;

    heading('Machine');
    kv('Machine', `${r.machineId} ${r.machineName}`);
    kv('Type', r.machineType);
    kv('Area', r.area);

    heading('Data source and period');
    para(r.dataSource.description);
    kv('Period', r.dataSource.period);

    if (r.narrative) {
      heading('Summary');
      for (const p of r.narrative.split(/\n\n+/)) para(p);
    }

    heading('Health score');
    para(`Score ${r.health.score ?? '-'}/100, status ${r.health.status}. The score follows the documented formula of this project; it is not a validated measure of remaining life.`);
    for (const c of r.health.components) bullet(`${c.label}: -${c.penalty} (${c.reason})`);

    heading('Key performance indicators');
    const cols = [0.3, 0.2, 0.38, 0.12].map((f) => f * W);
    const row = (cells: string[], bold = false, color?: string) => {
      if (doc.y > doc.page.height - 70) doc.addPage();
      const y = doc.y;
      let x = 50;
      let h = 0;
      cells.forEach((c, i) => {
        doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8.5).fillColor(i === 3 && color ? color : bold ? MUTED : INK);
        h = Math.max(h, doc.heightOfString(t(c), { width: cols[i] - 6 }));
        doc.text(t(c), x, y, { width: cols[i] - 6 });
        x += cols[i];
      });
      doc.x = 50;
      doc.y = y + h + 4;
    };
    row(['Sensor', 'Value', 'Normal range / limits', 'Status'], true);
    for (const k of r.kpis) row([k.label, k.value, k.normal, k.status], false, STATUS_COLOR[k.status]);

    heading('Detected anomalies');
    if (!r.anomalies.length) para('No anomaly flags in the period.');
    for (const a of r.anomalies) bullet(`${a.when} - ${a.sensor} (${a.detector}, ${a.severity}): ${a.message}`);
    para('Anomalies are statistical flags, not confirmed faults.', { oblique: true } as PDFKit.Mixins.TextOptions);

    heading('Evidence');
    if (!r.evidence.length) para('No evidence items beyond the values above.');
    for (const e of r.evidence) bullet(`[${e.source}] ${e.label}: ${e.value}${e.reference ? ` (${e.reference})` : ''}${e.when ? ` - ${e.when}` : ''}`);

    heading('Possible causes (not confirmed)');
    if (!r.possibleCauses.length) para('No symptoms requiring an explanation.');
    for (const c of r.possibleCauses) bullet(`${c.cause} - based on: ${c.basis}`);

    heading('Maintenance priority');
    para(`${pr} (score ${r.priority.score}/100).`);
    for (const reason of r.priority.reasons) bullet(reason);

    heading('Recommended actions');
    for (const a of r.actions) bullet(`[${PRIORITY_META[a.priority].label}, ${a.type}] ${a.action}`);
    para('Actions are recommendations for maintenance staff. The system does not control any machine.');

    heading('Limitations');
    for (const l of r.limitations) bullet(l, MUTED);

    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      doc.page.margins.bottom = 0;
      doc.font('Helvetica').fontSize(7.5).fillColor(MUTED)
        .text(t(`Industrial Digital Twin - thesis demonstration - ${r.id} - page ${i + 1} of ${range.count}`), 50, doc.page.height - 35, { width: W, align: 'center', lineBreak: false });
    }
    doc.end();
  });
}
