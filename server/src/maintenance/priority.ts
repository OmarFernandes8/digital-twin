import { MACHINES, type LiveHealth, type PriorityEntry, type PriorityLevel } from '@dt/shared';
import { listAlerts } from '../alerts/repository';
import { listDatasets } from '../datasets/repository';
import { getDatasetPayload } from '../datasets/analysis';

/**
 * Maintenance priority: a documented score (0–100, higher = inspect sooner) built
 * only from evidence the site holds. It ranks attention; it does not predict failure.
 */
export const PRIORITY_RULES = [
  'Live condition: (100 − live health score) × 0.6, up to 60 points.',
  'Unresolved alerts: 30 for each critical and 12 for each warning whose condition is still present, half that once it has cleared; up to 40 points.',
  'Historical evidence (recorded datasets): 0.3 × the anomaly rate in % over the last 15% of the record, up to 20 points, plus 10 if the health score at the end of the record is below 60.',
  'Previous analysis: 5 points when it reported "Review first".',
  'Levels: urgent 60+, high 35–59, medium 15–34, low below 15.',
];

export function priorityLevel(score: number): PriorityLevel {
  return score >= 60 ? 'urgent' : score >= 35 ? 'high' : score >= 15 ? 'medium' : 'low';
}

const r1 = (v: number) => Math.round(v * 10) / 10;

export function computePriorities(health: (id: string) => LiveHealth | undefined): PriorityEntry[] {
  const alerts = listAlerts({ status: 'unresolved', limit: 1000 });
  const entries = MACHINES.map((m) => {
    const reasons: string[] = [];
    let score = 0;
    const h = health(m.id);
    if (h?.score !== null && h?.score !== undefined) {
      const p = Math.min(60, (100 - h.score) * 0.6);
      score += p;
      if (p > 0) reasons.push(`Live health ${h.score}/100 (+${r1(p)})${h.components[0] ? `: ${h.components[0].label}, ${h.components[0].reason}` : ''}`);
    }
    const mine = alerts.filter((a) => a.machineId === m.id);
    const counts = { warning: 0, critical: 0 };
    let alertPts = 0;
    for (const a of mine) {
      counts[a.severity]++;
      alertPts += (a.severity === 'critical' ? 30 : 12) * (a.active ? 1 : 0.5);
    }
    alertPts = Math.min(40, alertPts);
    if (alertPts > 0) {
      score += alertPts;
      reasons.push(`${mine.length} unresolved alert${mine.length > 1 ? 's' : ''} (${counts.critical} critical, ${counts.warning} warning) (+${r1(alertPts)})`);
    }
    let historical: PriorityEntry['historical'] = null;
    const ds = listDatasets(m.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const payload = ds ? getDatasetPayload(ds.id) : null;
    if (payload) {
      const finalHealth = payload.health[payload.health.length - 1]?.score ?? null;
      historical = { datasetId: ds.id, recentRate: payload.stats.recentRate, finalHealth };
      const p = Math.min(20, payload.stats.recentRate * 100 * 0.3) + (finalHealth !== null && finalHealth < 60 ? 10 : 0);
      if (p > 0) {
        score += p;
        reasons.push(
          `Recorded data (${ds.name}): ${(payload.stats.recentRate * 100).toFixed(1)}% of the last 15% flagged${finalHealth !== null ? `, health ${finalHealth} at the end` : ''} (+${r1(p)})`,
        );
      }
    }
    if (m.priorAnalysis?.maintenancePriority.toLowerCase().includes('review first')) {
      score += 5;
      reasons.push(`Previous analysis: "${m.priorAnalysis.maintenancePriority}" (${m.priorAnalysis.recentAnomalyPercent}% recent anomalies, reported) (+5)`);
    }
    score = Math.min(100, Math.round(score));
    if (!reasons.length) reasons.push('No evidence of a problem: healthy live readings and no unresolved alerts');
    return { machineId: m.id, rank: 0, score, level: priorityLevel(score), reasons, healthScore: h?.score ?? null, openAlerts: counts, historical };
  });
  entries.sort((a, b) => b.score - a.score || a.machineId.localeCompare(b.machineId));
  entries.forEach((e, i) => (e.rank = i + 1));
  return entries;
}
