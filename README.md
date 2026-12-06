# Agentic AI for Predictive Maintenance Using Digital Twins

Graduation project: Business Informatics, German International University (GIU).
Supervisor: Dr. Tallal.

An industrial Digital Twin web application: an interactive 3D site with 12 machines,
machine-specific monitoring, anomaly detection, an Agentic AI maintenance assistant and
simulated, permission-controlled machine operations.

> **Honesty rule.** Every reading is labelled **LIVE**, **HISTORICAL REPLAY** or **SIMULATION**.
> No simulated or replayed value is ever presented as a live physical measurement, and the
> website never sends commands to real equipment.

## Structure

| Folder   | What it is |
|----------|------------|
| `shared` | Types, the machine catalogue (sensors, units, thresholds, site layout) and the role/permission matrix. Single source of truth for server and client. |
| `server` | Node.js + Express API. Holds the authoritative machine state, authentication and permission checks. |
| `web`    | React + TypeScript + Tailwind CSS + React Three Fiber client. |

## Run locally

```bash
npm install
npm run dev        # API on :4000, web on http://localhost:5173
npm test           # server tests (permissions, catalogue, state rules)
npm run build      # production build of web and server
```

Development demo staff accounts (password `demo1234`, development only):
`operator@demo.local`, `engineer@demo.local`, `supervisor@demo.local`, `admin@demo.local`.
In production, staff login stays disabled unless `DEMO_STAFF_PASSWORD` is set (see `.env.example`).

## Development phases

| Phase | Scope | Status |
|-------|-------|--------|
| 1 | Interface, navigation, auth foundation, 3D site, 12 animated machines | **Done** |
| 2 | Machine dashboards with live-updating simulated readings (WebSockets), KPI cards, charts | Next |
| 3 | CSV import, wind turbine + PRONOSTIA datasets, historical playback, health scores, heatmap, anomaly detection | Planned |
| 4 | Agentic AI assistant, alerts, reports (PDF), comparison, maintenance tasks | Planned |
| 5 | Simulated controls, approval workflow, database-backed users and roles, audit log | Planned |
| 6 | Testing, performance, public deployment | Planned |

## Phase 1 notes

- Machine animations read the server's authoritative state: a machine animates only while
  `running`, at a speed proportional to its rpm, and eases to a stop. HP-001 starts stopped.
- Sensor thresholds are configured demonstration limits, not manufacturer limits.
- Wind turbine RMS and RPM units are marked *to confirm* against the dataset during import.
- Users are seeded in memory for now; Phase 5 moves them to the database.
