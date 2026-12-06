import {
  catalogContext,
  computeHealth,
  getMachine,
  MACHINES,
  ReadingAnalyzer,
  type AnalysisContext,
  type AnomalyFinding,
  type LiveHealth,
  type MachineReading,
} from '@dt/shared';

/** Readings in the trailing window for the live anomaly rate (5 min at 2 s). */
export const LIVE_RATE_WINDOW = 150;

export interface LiveEvent {
  machineId: string;
  ts: string;
  finding: AnomalyFinding;
}

/**
 * Runs the detectors and health score on every simulated reading as it arrives,
 * using catalogue baselines. One result per machine is kept and streamed.
 */
export class LiveAnalysis {
  private analyzers = new Map<string, ReadingAnalyzer>();
  private contexts = new Map<string, AnalysisContext>();
  private flags = new Map<string, boolean[]>();
  private health = new Map<string, LiveHealth>();
  private events: LiveEvent[] = [];

  constructor() {
    for (const m of MACHINES) {
      const ctx = catalogContext(m);
      this.contexts.set(m.id, ctx);
      this.analyzers.set(m.id, new ReadingAnalyzer(m, ctx));
      this.flags.set(m.id, []);
      this.health.set(m.id, { machineId: m.id, score: null, status: 'unavailable', anomalyRate: 0, components: [], findings: [], ts: null });
    }
  }

  process(readings: MachineReading[]): void {
    for (const r of readings) {
      const m = getMachine(r.machineId);
      const analyzer = this.analyzers.get(r.machineId);
      if (!m || !analyzer) continue;
      const findings = analyzer.analyze(r.values, r.state);
      const flags = this.flags.get(m.id)!;
      flags.push(findings.length > 0);
      if (flags.length > LIVE_RATE_WINDOW) flags.shift();
      const rate = flags.filter(Boolean).length / flags.length;
      const h = computeHealth(m, r.values, r.state, rate, this.contexts.get(m.id)!);
      this.health.set(m.id, { ...h, findings, ts: r.ts });
      for (const f of findings) this.events.push({ machineId: m.id, ts: r.ts, finding: f });
      if (this.events.length > 300) this.events.splice(0, this.events.length - 300);
    }
  }

  all(): LiveHealth[] {
    return [...this.health.values()];
  }

  get(id: string): LiveHealth | undefined {
    return this.health.get(id);
  }

  recentEvents(limit = 100): LiveEvent[] {
    return this.events.slice(-limit).reverse();
  }
}

export const liveAnalysis = new LiveAnalysis();
