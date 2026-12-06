import { DETECTOR_LABELS, getMachine, type Alert, type AlertSeverity, type DetectorId, type LiveHealth, type MachineReading, type PublicUser } from '@dt/shared';
import { rulesFor } from '../ai/knowledge';
import { newId } from '../maintenance/ids';
import { alertCounts, getAlert, insertAlert, listAlerts, updateAlert } from './repository';

/** Consecutive flagged readings before a warning alert is raised (6 s at 2 s per reading). */
export const RAISE_AFTER = 3;
/** A critical finding raises an alert after this many consecutive readings. */
export const RAISE_AFTER_CRITICAL = 2;
/** Consecutive clean readings before the condition is marked as cleared (1 min). */
export const CLEAR_AFTER = 30;
/** Health below this, sustained, raises a 'Low health score' alert. */
export const HEALTH_ALERT_BELOW = 60;

const DETECTOR_ORDER: DetectorId[] = ['threshold', 'baseline_deviation', 'rpm_relative', 'sustained_trend', 'external_model'];

type Finding = LiveHealth['findings'][number];

function headline(detector: string, high: boolean, severity: AlertSeverity): string {
  switch (detector) {
    case 'threshold':
      return `${high ? 'above' : 'below'} ${severity} limit`;
    case 'baseline_deviation':
      return `far ${high ? 'above' : 'below'} its normal level`;
    case 'sustained_trend':
      return `${high ? 'rising' : 'falling'} trend`;
    case 'rpm_relative':
      return 'high for the current speed';
    default:
      return 'flagged by an external model';
  }
}

type ChangeListener = (counts: { open: number; critical: number }) => void;

/**
 * Turns the live anomaly findings into alerts. A condition must persist for a few
 * readings before an alert is raised; while it persists the same alert is updated
 * (one alert per machine and sensor until staff resolve it). When the condition
 * stops, the alert is marked as cleared but stays open until someone resolves it.
 */
export class AlertEngine {
  private streak = new Map<string, number>();
  private quiet = new Map<string, number>();
  private openByKey = new Map<string, string>();
  private listeners = new Set<ChangeListener>();

  /** Re-attaches to unresolved alerts stored by an earlier run. */
  load(): void {
    this.openByKey.clear();
    for (const a of listAlerts({ status: 'unresolved', limit: 1000 })) {
      if (a.source === 'simulation') this.openByKey.set(`${a.machineId}|${a.sensorKey}`, a.id);
    }
  }

  onChange(l: ChangeListener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  notify(): void {
    const c = alertCounts();
    for (const l of this.listeners) l(c);
  }

  process(readings: MachineReading[], health: (id: string) => LiveHealth | undefined): void {
    let changed = false;
    for (const r of readings) {
      const h = health(r.machineId);
      const machine = getMachine(r.machineId);
      if (!h || !machine) continue;
      const bySensor = new Map<string, Finding>();
      for (const f of h.findings) {
        const cur = bySensor.get(f.sensorKey);
        const better = !cur || (f.severity === 'critical' && cur.severity !== 'critical') ||
          (f.severity === cur.severity && DETECTOR_ORDER.indexOf(f.detector as DetectorId) < DETECTOR_ORDER.indexOf(cur.detector as DetectorId));
        if (better) bySensor.set(f.sensorKey, f);
      }
      const seen = new Set<string>();
      for (const [sensorKey, f] of bySensor) {
        const key = `${r.machineId}|${sensorKey}`;
        seen.add(key);
        const n = (this.streak.get(key) ?? 0) + 1;
        this.streak.set(key, n);
        this.quiet.set(key, 0);
        const openId = this.openByKey.get(key);
        if (openId) changed = this.update(openId, f, r.ts) || changed;
        else if (n >= (f.severity === 'critical' ? RAISE_AFTER_CRITICAL : RAISE_AFTER)) {
          this.raise(key, machine.id, f, r.ts);
          changed = true;
        }
      }
      // Low health score as its own alert
      const hk = `${r.machineId}|*health`;
      if (h.score !== null && h.score < HEALTH_ALERT_BELOW) {
        seen.add(hk);
        const n = (this.streak.get(hk) ?? 0) + 1;
        this.streak.set(hk, n);
        this.quiet.set(hk, 0);
        const openId = this.openByKey.get(hk);
        const f: Finding = { detector: 'health', sensorKey: '*health', severity: h.score < 40 ? 'critical' : 'warning', value: h.score, reference: HEALTH_ALERT_BELOW,
          message: `Health score ${h.score}/100 is below ${HEALTH_ALERT_BELOW}. Largest factor: ${h.components[0]?.label ?? 'n/a'} (${h.components[0]?.reason ?? ''}).` };
        if (openId) changed = this.update(openId, f, r.ts) || changed;
        else if (n >= RAISE_AFTER) {
          this.raise(hk, machine.id, f, r.ts);
          changed = true;
        }
      }
      // Conditions no longer present
      for (const [key, id] of this.openByKey) {
        if (!key.startsWith(`${r.machineId}|`) || seen.has(key)) continue;
        this.streak.set(key, 0);
        const q = (this.quiet.get(key) ?? 0) + 1;
        this.quiet.set(key, q);
        if (q === CLEAR_AFTER) {
          updateAlert(id, { active: false, clearedAt: r.ts });
          changed = true;
        }
      }
      for (const key of [...this.streak.keys()]) if (key.startsWith(`${r.machineId}|`) && !seen.has(key) && !this.openByKey.has(key)) this.streak.set(key, 0);
    }
    if (changed) this.notify();
  }

  private raise(key: string, machineId: string, f: Finding, ts: string): void {
    const machine = getMachine(machineId)!;
    const sensor = machine.sensors.find((s) => s.key === f.sensorKey);
    const high = f.value >= f.reference;
    const isHealth = f.sensorKey === '*health';
    const rule = sensor ? rulesFor(machine, sensor, high ? 'high' : 'low') : null;
    const unit = isHealth ? '/100' : sensor?.unit ?? '';
    const alert: Alert = {
      id: newId('ALT'),
      machineId,
      sensorKey: f.sensorKey,
      category: isHealth ? 'Low health score' : DETECTOR_LABELS[f.detector as DetectorId] ?? f.detector,
      severity: f.severity,
      title: isHealth ? `Health score below ${HEALTH_ALERT_BELOW}` : `${sensor?.label ?? f.sensorKey} ${headline(f.detector, high, f.severity)}`,
      message: f.message,
      source: 'simulation',
      status: 'open',
      active: true,
      createdAt: ts,
      lastSeenAt: ts,
      clearedAt: null,
      occurrences: 1,
      value: f.value,
      peakValue: f.value,
      unit,
      evidence: isHealth
        ? `Documented health score; alert below ${HEALTH_ALERT_BELOW}`
        : `${DETECTOR_LABELS[f.detector as DetectorId] ?? f.detector}: compared with ${f.reference.toFixed(2)}${unit ? ` ${unit}` : ''}`,
      suggestedAction: isHealth
        ? 'Open the machine dashboard and review the sensors that lower the health score.'
        : rule!.actions[0].action,
      acknowledgedBy: null, acknowledgedAt: null, assignedTo: null, resolvedBy: null, resolvedAt: null, resolution: null, taskId: null,
      createdBy: null,
    };
    insertAlert(alert);
    this.openByKey.set(key, alert.id);
  }

  /** Records another occurrence. Returns true when the severity rose or the condition came back. */
  private update(id: string, f: Finding, ts: string): boolean {
    const cur = getAlert(id);
    if (!cur) return false;
    const high = f.value >= f.reference;
    const peak = cur.peakValue === null ? f.value : high ? Math.max(cur.peakValue, f.value) : Math.min(cur.peakValue, f.value);
    const escalate = f.severity === 'critical' && cur.severity !== 'critical';
    updateAlert(id, {
      lastSeenAt: ts,
      occurrences: cur.occurrences + 1,
      value: f.value,
      peakValue: peak,
      active: true,
      clearedAt: null,
      ...(escalate ? { severity: 'critical' as const, message: f.message } : {}),
    });
    return escalate || !cur.active;
  }

  /** Staff resolved an alert: a recurrence will raise a new one. */
  forget(alertId: string): void {
    for (const [k, v] of this.openByKey) if (v === alertId) this.openByKey.delete(k);
  }

  createOperatorReport(machineId: string, description: string, severity: AlertSeverity, user: PublicUser): Alert {
    const now = new Date().toISOString();
    const alert: Alert = {
      id: newId('ALT'), machineId, sensorKey: '*report', category: 'Operator report', severity,
      title: 'Problem reported by operator', message: description, source: 'operator', status: 'open', active: true,
      createdAt: now, lastSeenAt: now, clearedAt: null, occurrences: 1, value: null, peakValue: null, unit: '',
      evidence: `Reported by ${user.name} (${user.role})`, suggestedAction: 'Inspect the machine and confirm the reported problem.',
      acknowledgedBy: null, acknowledgedAt: null, assignedTo: null, resolvedBy: null, resolvedAt: null, resolution: null, taskId: null,
      createdBy: user.id,
    };
    insertAlert(alert);
    this.notify();
    return alert;
  }
}

export const alertEngine = new AlertEngine();
