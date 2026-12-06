import { randomUUID } from 'node:crypto';
import {
  DETECTOR_LABELS,
  getMachine,
  MACHINES,
  PRIORITY_META,
  type AgentStep,
  type AiAnswer,
  type DetectorId,
  type EvidenceItem,
  type MachineConfig,
  type PriorityEntry,
  type PriorityLevel,
  type SensorDefinition,
  type TaskType,
} from '@dt/shared';
import { liveAnalysis } from '../analysis/live';
import { getState } from '../machines/stateStore';
import { simulator } from '../simulation/engine';
import { listAlerts } from '../alerts/repository';
import { computePriorities } from '../maintenance/priority';
import { actionPriority, combinedPattern, rulesFor, type Direction } from './knowledge';
import {
  anomalyHistoryTool,
  historicalEvidenceTool,
  historicalSummary,
  limitsText,
  machineStatusTool,
  sensorTrendsTool,
  trendStats,
} from './tools';

/**
 * Rule-based assistant. Used when no language model is configured (and as the
 * fallback when one fails). It follows the same steps an agent would: identify the
 * machine, retrieve its data, examine anomalies and trends, explain the evidence,
 * list possible causes, recommend actions and set an inspection priority.
 */

export type Intent = AiAnswer['intent'];
type Severity = 'critical' | 'warning' | 'trend' | 'historical';
const SEVERITY_ORDER: Severity[] = ['critical', 'warning', 'trend', 'historical'];

interface Symptom {
  sensor: SensorDefinition;
  direction: Direction;
  severity: Severity;
  basis: string;
}

export interface MachineAnalysis {
  machine: MachineConfig;
  symptoms: Symptom[];
  evidence: EvidenceItem[];
  causes: Array<{ cause: string; basis: string }>;
  recommendations: AiAnswer['recommendations'];
  headline: string;
  paragraphs: string[];
  priority: PriorityEntry | undefined;
  limitations: string[];
  steps: AgentStep[];
  focusNote: string | null;
}

const fmt = (v: number, d = 2) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(d));
const val = (s: SensorDefinition, v: number) => `${fmt(v, s.decimals)}${s.unit ? ` ${s.unit}` : ''}`;
const clock = (iso: string) => new Date(iso).toISOString().slice(11, 19) + ' UTC';

/* ------------------------------------------------------- question parsing */

const FOCUS: Array<{ re: RegExp; match: (s: SensorDefinition) => boolean; label: string }> = [
  { re: /kurtosis/i, match: (s) => /kurtosis/.test(s.key), label: 'kurtosis' },
  { re: /crest/i, match: (s) => /crest/.test(s.key), label: 'crest factor' },
  { re: /vibrat|\brms\b/i, match: (s) => s.kind === 'vibration', label: 'vibration' },
  { re: /overheat|temperatur|\bhot\b|\bheat/i, match: (s) => s.kind === 'temperature', label: 'temperature' },
  { re: /pressure/i, match: (s) => s.kind === 'pressure', label: 'pressure' },
  { re: /\bflow|airflow/i, match: (s) => s.kind === 'flow', label: 'flow' },
  // "current" as in electrical current, not "the current condition"
  { re: /\bcurrent\b(?!\s+(condition|state|status|health|situation|readings?|values?|data|priority))|\bamps?\b|amperage/i, match: (s) => s.kind === 'current', label: 'current' },
  { re: /\brpm\b|\bspeed\b/i, match: (s) => s.kind === 'speed', label: 'speed' },
];

const NAME_HINTS: Array<{ re: RegExp; ids: string[] }> = [
  { re: /\b(two|both)\s+(wind\s+)?turbines\b|\bwind turbines\b/i, ids: ['WT-001', 'WT-002'] },
  { re: /\b(?:wind\s+)?turbine\s*(?:#|no\.?\s*)?1\b|\bmachine\s*1\b/i, ids: ['WT-001'] },
  { re: /\b(?:wind\s+)?turbine\s*(?:#|no\.?\s*)?2\b|\bmachine\s*2\b/i, ids: ['WT-002'] },
  { re: /bearing|pronostia|test rig/i, ids: ['BR-001'] },
  { re: /gear\s?box/i, ids: ['GB-001'] },
  { re: /conveyor/i, ids: ['CV-001'] },
  { re: /\bcnc\b|spindle/i, ids: ['CNC-001'] },
  { re: /generator/i, ids: ['GN-001'] },
  { re: /compressor/i, ids: ['CP-001'] },
  { re: /\bfan\b/i, ids: ['FN-001'] },
  { re: /hydraulic/i, ids: ['HP-001'] },
  { re: /water pump/i, ids: ['WP-001'] },
  { re: /centrifugal/i, ids: ['PM-001'] },
  { re: /\bpumps?\b/i, ids: ['PM-001', 'WP-001', 'HP-001'] },
  { re: /\bmotor\b/i, ids: ['MT-001'] },
];

export function detectIntent(q: string, machineCount: number): Intent {
  if (/\breport\b/i.test(q)) return 'report';
  if (/compar|versus|\bvs\.?\b|difference between/i.test(q) || machineCount >= 2 && /\bboth\b|\btwo\b/i.test(q)) return 'compare';
  if (/inspect(ed)?\s+first|priorit|most urgent|which machine|first\b.*\binspect|needs? attention|worst/i.test(q)) return 'priority';
  if (/recommend|what (maintenance|should|actions?)|\bactions?\b/i.test(q)) return 'recommend';
  return machineCount ? 'explain' : 'overview';
}

export function resolveMachines(q: string, contextId?: string | null): { ids: string[]; how: string } {
  const ids = new Set<string>();
  for (const m of q.matchAll(/\b([a-z]{2,3})[-\s]?(\d{3})\b/gi)) {
    const id = `${m[1].toUpperCase()}-${m[2]}`;
    if (getMachine(id)) ids.add(id);
  }
  if (ids.size) return { ids: [...ids], how: 'named by ID in the question' };
  for (const h of NAME_HINTS) {
    if (h.re.test(q)) {
      h.ids.forEach((i) => ids.add(i));
      if (h.ids.length === 1 || h.ids[0].startsWith('WT')) break;
      break;
    }
  }
  if (ids.size) return { ids: [...ids], how: `matched from "${(q.match(NAME_HINTS.find((h) => h.re.test(q))!.re) ?? [''])[0]}"` };
  if (contextId && getMachine(contextId)) return { ids: [contextId], how: 'the machine currently selected' };
  return { ids: [], how: 'no machine named' };
}

/* ---------------------------------------------------------- per machine */

function badDirection(s: SensorDefinition): Direction | null {
  if (['vibration', 'statistic', 'temperature', 'current', 'load'].includes(s.kind)) return 'high';
  if (['flow', 'pressure'].includes(s.kind)) return 'low';
  return null;
}

export function analyzeMachine(m: MachineConfig, question = ''): MachineAnalysis {
  const steps: AgentStep[] = [];
  const evidence: EvidenceItem[] = [];
  const st = getState(m.id);
  const r = simulator.latest(m.id);
  const h = liveAnalysis.get(m.id);

  const status = machineStatusTool(m.id);
  evidence.push(...status.evidence);
  steps.push({ step: 'Retrieve sensor data', tool: 'get_machine_status', detail: `${m.sensors.length} live sensor values${r ? ` at ${clock(r.ts)}` : ''} (simulation), health score ${h?.score ?? '—'}` });

  const trends = sensorTrendsTool(m.id, 10);
  evidence.push(...trends.evidence);
  const anomalies = anomalyHistoryTool(m.id);
  evidence.push(...anomalies.evidence);
  const historical = historicalEvidenceTool(m.id);
  evidence.push(...historical.evidence);
  const hist = historicalSummary(m);
  steps.push({
    step: 'Examine anomalies and trends',
    tool: 'get_sensor_trends, get_anomaly_history, get_historical_evidence',
    detail: `${h?.findings.length ?? 0} flags on the latest reading, ${listAlerts({ status: 'unresolved', machineId: m.id }).length} unresolved alerts, 10-minute trends${hist.length ? `, ${hist.length} recorded dataset${hist.length > 1 ? 's' : ''}` : ''}`,
  });

  // Symptoms
  const symptoms: Symptom[] = [];
  const add = (s: Symptom) => {
    const cur = symptoms.find((x) => x.sensor.key === s.sensor.key && x.direction === s.direction);
    if (!cur) symptoms.push(s);
    else if (SEVERITY_ORDER.indexOf(s.severity) < SEVERITY_ORDER.indexOf(cur.severity)) Object.assign(cur, s);
  };
  for (const f of h?.findings ?? []) {
    const s = m.sensors.find((x) => x.key === f.sensorKey);
    if (!s) continue;
    add({
      sensor: s,
      direction: f.value >= f.reference ? 'high' : 'low',
      severity: f.detector === 'sustained_trend' ? 'trend' : f.severity,
      basis: `${f.message} (${DETECTOR_LABELS[f.detector as DetectorId] ?? f.detector}, ${r ? clock(r.ts) : 'latest reading'})`,
    });
  }
  if (r && r.state === 'running') {
    for (const s of m.sensors) {
      const v = r.values[s.key];
      if (typeof v !== 'number' || s.kind === 'environment') continue;
      if (v > s.normalMax) add({ sensor: s, direction: 'high', severity: 'trend', basis: `${s.label} ${val(s, v)} is above its normal range (${limitsText(s)})` });
      else if (v < s.normalMin && badDirection(s) === 'low') add({ sensor: s, direction: 'low', severity: 'trend', basis: `${s.label} ${val(s, v)} is below its normal range (${limitsText(s)})` });
    }
    for (const t of trendStats(m, 10).stats) {
      const s = m.sensors.find((x) => x.key === t.key)!;
      const dir: Direction = t.slopePerMin >= 0 ? 'high' : 'low';
      if (Math.abs(t.changeVsBand) >= 1 && badDirection(s) === dir) {
        add({ sensor: s, direction: dir, severity: 'trend', basis: `${s.label} moved from ${val(s, t.first)} to ${val(s, t.last)} over the last 10 minutes (${t.slopePerMin >= 0 ? '+' : ''}${fmt(t.slopePerMin, 3)} per minute)` });
      }
    }
  }
  for (const d of hist) {
    for (const c of d.changes) {
      const s = m.sensors.find((x) => x.key === c.key)!;
      const dir: Direction = c.changePercent >= 0 ? 'high' : 'low';
      if (Math.abs(c.changePercent) >= 15 && c.recentFlags > 0 && badDirection(s) === dir) {
        add({ sensor: s, direction: dir, severity: 'historical', basis: `In the recorded data (${d.dataset.name}), ${s.label} averaged ${fmt(c.recentMean, 3)} over the last 15% of the record vs ${fmt(c.baselineMean, 3)} at the start (${c.changePercent >= 0 ? '+' : ''}${c.changePercent.toFixed(0)}%), with ${c.recentFlags} flagged readings` });
      }
    }
    // Sensors with more flags late in the record, even without a large mean change
    for (const c of d.changes) {
      const s = m.sensors.find((x) => x.key === c.key)!;
      const dir = badDirection(s);
      if (dir && c.recentFlags >= 3 && !symptoms.some((x) => x.sensor.key === s.key)) {
        add({ sensor: s, direction: dir, severity: 'historical', basis: `In the recorded data (${d.dataset.name}), ${c.recentFlags} readings in the last 15% of the record were flagged on ${s.label}` });
      }
    }
  }
  for (const a of listAlerts({ status: 'unresolved', machineId: m.id })) {
    if (a.source !== 'operator') continue;
    steps.push({ step: 'Operator report', detail: `${a.id}: "${a.message}"` });
  }
  symptoms.sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));

  // Focus of the question
  const focus = FOCUS.find((f) => f.re.test(question));
  let focusNote: string | null = null;
  if (focus) {
    const fsensors = m.sensors.filter(focus.match);
    if (!fsensors.length) {
      focusNote = `${m.id} has no ${focus.label} sensor, so the question cannot be answered from its data.`;
    } else if (!symptoms.some((s) => focus.match(s.sensor))) {
      const now = fsensors.map((s) => (r && typeof r.values[s.key] === 'number' ? `${s.label} ${val(s, r.values[s.key] as number)} (${limitsText(s)})` : `${s.label}: no current value`)).join('; ');
      focusNote = `The data does not show unusual ${focus.label} on ${m.id}: ${now}.`;
    }
  }

  // Causes and actions from the rule base
  const causes: MachineAnalysis['causes'] = [];
  const recs: AiAnswer['recommendations'] = [];
  const pattern = combinedPattern(m, symptoms.filter((s) => s.severity !== 'historical').map((s) => ({ kind: s.sensor.kind, direction: s.direction })));
  for (const s of symptoms) {
    const rule = rulesFor(m, s.sensor, s.direction);
    for (const c of rule.causes) if (!causes.some((x) => x.cause === c)) causes.push({ cause: c, basis: `${s.sensor.label} ${s.direction === 'high' ? 'high' : 'low'}${s.severity === 'historical' ? ' in the recorded data' : ''}` });
    for (const a of rule.actions) {
      if (recs.some((x) => x.action === a.action)) continue;
      const p: PriorityLevel = s.severity === 'historical' ? 'medium' : actionPriority(s.severity === 'trend' ? 'trend' : s.severity);
      recs.push({ machineId: m.id, action: a.action, priority: p, type: a.type });
    }
  }
  if (!recs.length) recs.push({ machineId: m.id, action: 'No corrective action indicated by the current data: continue routine monitoring and scheduled maintenance.', priority: 'low', type: 'inspection' as TaskType });
  steps.push({ step: 'Identify possible causes', tool: 'rule base', detail: causes.length ? `${causes.length} possible causes for ${symptoms.length} symptom${symptoms.length > 1 ? 's' : ''}` : 'No symptoms to explain' });

  const priority = computePriorities((id) => liveAnalysis.get(id)).find((p) => p.machineId === m.id);
  steps.push({ step: 'Set inspection priority', tool: 'get_maintenance_priorities', detail: priority ? `Rank ${priority.rank} of ${MACHINES.length}, ${PRIORITY_META[priority.level].label.toLowerCase()} (score ${priority.score})` : '—' });

  // Text
  const top = symptoms[0];
  let headline: string;
  if (!top) headline = `No sign of a problem on ${m.id} ${m.name} in the available data.`;
  else if (top.severity === 'critical') headline = `${m.id} needs attention now: ${top.sensor.label.toLowerCase()} is at a critical level.`;
  else if (top.severity === 'warning') headline = `${m.id} shows abnormal ${top.sensor.label.toLowerCase()}: inspection recommended.`;
  else if (top.severity === 'trend') headline = `${m.id}: ${top.sensor.label.toLowerCase()} is moving away from normal; watch it closely.`;
  else headline = `${m.id}: live readings are within limits, but the recorded data shows changes late in the record.`;

  const paragraphs: string[] = [];
  paragraphs.push(
    `${m.id} ${m.name} is ${st?.state ?? 'in an unknown state'}${r ? `; latest reading at ${clock(r.ts)} (simulation)` : ''}. Health score ${h?.score ?? '—'}/100${h ? ` (${h.status})` : ''}${h && h.anomalyRate > 0 ? `, ${(h.anomalyRate * 100).toFixed(1)}% of the last 5 minutes of readings flagged` : ''}.`,
  );
  if (focusNote) paragraphs.push(focusNote);
  if (symptoms.length) paragraphs.push(`Evidence: ${symptoms.slice(0, 5).map((s) => s.basis).join('; ')}.`);
  if (pattern) paragraphs.push(pattern);
  for (const d of hist) {
    paragraphs.push(
      `Recorded data (${d.dataset.name}, ${d.readings.toLocaleString()} readings): ${(d.overallRate * 100).toFixed(2)}% of readings flagged overall and ${(d.recentRate * 100).toFixed(2)}% in the last 15% of the record${d.finalHealth !== null ? `; health ${d.finalHealth}/100 at the end of the record` : ''}.`,
    );
  }
  if (m.priorAnalysis) {
    paragraphs.push(
      `The previous analysis reported ${m.priorAnalysis.recentAnomalyPercent}% recent anomalies (${m.priorAnalysis.method}; main evidence: ${m.priorAnalysis.mainEvidence.toLowerCase()}; priority "${m.priorAnalysis.maintenancePriority}"). That figure uses a different method from the rule-based rate above, so the two are not expected to match.`,
    );
  }
  if (priority) paragraphs.push(`Inspection priority: ${PRIORITY_META[priority.level].label} (rank ${priority.rank} of ${MACHINES.length}, score ${priority.score}/100). ${priority.reasons[0]}.`);

  const limitations = [
    'Live values are produced by the site simulation, not measured by physical sensors.',
    'Possible causes come from a general engineering rule base. None is confirmed: confirm by inspection before acting.',
  ];
  if (st?.scenario) limitations.unshift(`A simulated fault ("${st.scenario.title}", ${st.scenario.phase}) is being injected on ${m.id} for demonstration: any abnormal readings on it reflect that injected fault, not a real machine.`);
  if (m.type === 'wind_turbine') limitations.push('The turbine dataset has no calendar dates and does not state the vibration RMS unit or which shaft was measured.');
  if (m.type === 'bearing_rig') limitations.push('PRONOSTIA Bearing1_1 is a laboratory run-to-failure test; the file ends before the end of the test.');

  return { machine: m, symptoms, evidence, causes: causes.slice(0, 6), recommendations: recs.slice(0, 5), headline, paragraphs, priority, limitations, steps, focusNote };
}

/* ---------------------------------------------------------------- answer */

const RULE_NOTICE = 'Rule-based analysis: no language model is connected. The text is generated from documented rules and the site’s data.';

function base(question: string, intent: Intent, ids: string[]): AiAnswer {
  return {
    id: randomUUID(),
    question,
    intent,
    mode: 'rule_based',
    model: null,
    machineIds: ids,
    headline: '',
    summary: [],
    narrative: null,
    evidence: [],
    possibleCauses: [],
    recommendations: [],
    priority: [],
    limitations: [],
    steps: [],
    notice: RULE_NOTICE,
    reportId: null,
    createdAt: new Date().toISOString(),
  };
}

export function ruleBasedAnswer(question: string, contextMachineId?: string | null): AiAnswer {
  const resolved = resolveMachines(question, contextMachineId);
  let ids = resolved.ids;
  let intent = detectIntent(question, ids.length);
  const identify: AgentStep = {
    step: 'Identify the machine',
    detail: ids.length ? `${ids.join(', ')} (${resolved.how})` : 'No machine named: looking at the whole site',
  };

  if (intent === 'priority' || intent === 'overview' || (!ids.length && intent !== 'compare')) {
    const ranking = computePriorities((id) => liveAnalysis.get(id));
    const top = ranking.slice(0, 3).map((p) => analyzeMachine(getMachine(p.machineId)!, question));
    const a = base(question, 'priority', ranking.slice(0, 3).map((p) => p.machineId));
    const first = ranking[0];
    a.headline = first.score >= 15
      ? `Inspect ${first.machineId} ${getMachine(first.machineId)!.name} first (${PRIORITY_META[first.level].label.toLowerCase()} priority, score ${first.score}/100).`
      : `No machine shows strong evidence of a problem. ${first.machineId} ranks first on the available evidence (score ${first.score}/100).`;
    a.summary = [
      `Ranking of all ${MACHINES.length} machines by the documented priority score (live health, unresolved alerts, recorded data and previous analysis):`,
      ...ranking.slice(0, 5).map((p) => `${p.rank}. ${p.machineId} (${PRIORITY_META[p.level].label}, ${p.score}/100): ${p.reasons.join('; ')}.`),
    ];
    a.priority = ranking;
    a.evidence = top.flatMap((t) => t.evidence).slice(0, 14);
    a.possibleCauses = top[0].causes;
    a.recommendations = top.flatMap((t) => t.recommendations.slice(0, 2));
    a.limitations = [...new Set(top.flatMap((t) => t.limitations))];
    a.steps = [identify, { step: 'Rank the site', tool: 'get_maintenance_priorities', detail: `Scored ${MACHINES.length} machines` }, ...top[0].steps.map((s) => ({ ...s, detail: `${top[0].machine.id}: ${s.detail}` }))];
    return a;
  }

  if (intent === 'compare' && ids.length < 2) {
    // "Compare X" with one machine: compare with the most similar other machine
    const m = getMachine(ids[0])!;
    const other = MACHINES.find((x) => x.type === m.type && x.id !== m.id);
    if (other) ids = [m.id, other.id];
    else intent = 'explain';
  }

  if (intent === 'compare') {
    const [ma, mb] = ids.slice(0, 2).map((id) => analyzeMachine(getMachine(id)!, question));
    const a = base(question, 'compare', [ma.machine.id, mb.machine.id]);
    const pa = ma.priority!;
    const pb = mb.priority!;
    const first = pa.score >= pb.score ? ma : mb;
    const firstP = first === ma ? pa : pb;
    const otherP = first === ma ? pb : pa;
    a.headline = firstP.score === otherP.score
      ? `${ma.machine.id} and ${mb.machine.id} have the same priority score (${pa.score}/100) on the available evidence.`
      : `${first.machine.id} needs earlier diagnostic attention (priority score ${firstP.score} vs ${otherP.score}).`;
    const compatible = ma.machine.sensors.filter((s) => mb.machine.sensors.some((t) => t.key === s.key && t.unit === s.unit)).map((s) => s.label);
    a.summary = [
      `${ma.machine.id}: health ${liveAnalysis.get(ma.machine.id)?.score ?? '—'}/100, ${pa.openAlerts.critical + pa.openAlerts.warning} unresolved alerts, priority ${PRIORITY_META[pa.level].label.toLowerCase()} (${pa.score}). ${ma.headline}`,
      `${mb.machine.id}: health ${liveAnalysis.get(mb.machine.id)?.score ?? '—'}/100, ${pb.openAlerts.critical + pb.openAlerts.warning} unresolved alerts, priority ${PRIORITY_META[pb.level].label.toLowerCase()} (${pb.score}). ${mb.headline}`,
      ...[ma, mb].flatMap((x) => x.paragraphs.filter((p) => p.startsWith('Recorded data') || p.startsWith('The previous analysis')).map((p) => `${x.machine.id}: ${p}`)),
      compatible.length
        ? `Directly comparable measurements (same sensor and unit): ${compatible.join(', ')}.`
        : `${ma.machine.id} and ${mb.machine.id} measure different quantities, so their readings are compared through health scores and alerts only.`,
      `Reasons for the ranking: ${first.machine.id}: ${firstP.reasons.join('; ')}.`,
    ];
    a.evidence = [...ma.evidence, ...mb.evidence];
    a.possibleCauses = first.causes;
    a.recommendations = [...ma.recommendations.slice(0, 3), ...mb.recommendations.slice(0, 3)];
    a.priority = [pa, pb].sort((x, y) => y.score - x.score);
    a.limitations = [...new Set([...ma.limitations, ...mb.limitations])];
    a.steps = [identify, ...ma.steps.map((s) => ({ ...s, detail: `${ma.machine.id}: ${s.detail}` })), ...mb.steps.map((s) => ({ ...s, detail: `${mb.machine.id}: ${s.detail}` })), { step: 'Compare', detail: `Priority ${pa.score} vs ${pb.score}` }];
    return a;
  }

  // explain / recommend / report: one machine (the worst one if several were matched)
  const ranked = ids.length > 1 ? computePriorities((id) => liveAnalysis.get(id)).filter((p) => ids.includes(p.machineId)) : null;
  const id = ranked?.[0]?.machineId ?? ids[0];
  if (ranked && ranked.length > 1) identify.detail += `; ${id} chosen as it ranks highest of ${ids.join(', ')}`;
  const x = analyzeMachine(getMachine(id)!, question);
  const a = base(question, intent, [id]);
  a.headline = x.headline;
  a.summary = x.paragraphs;
  a.evidence = x.evidence;
  a.possibleCauses = x.causes;
  a.recommendations = x.recommendations;
  a.priority = x.priority ? [x.priority] : [];
  a.limitations = x.limitations;
  a.steps = [identify, ...x.steps, { step: 'Recommend actions', tool: 'rule base', detail: `${x.recommendations.length} action${x.recommendations.length > 1 ? 's' : ''}` }];
  return a;
}
