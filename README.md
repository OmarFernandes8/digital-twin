# Agentic AI for Predictive Maintenance Using Digital Twins

Graduation project: Business Informatics, German International University (GIU).
Supervisor: Dr. Tallal.

An industrial Digital Twin web application: an interactive 3D site with 12 machines plus a
PRONOSTIA bearing test rig,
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
| `data`   | Project datasets (wind turbines, PRONOSTIA). See `data/README.md`. |

## Run locally

```bash
npm install
npm run dev        # API on :4000, web on http://localhost:5173
npm test           # server tests (permissions, simulation, thresholds, WebSocket)
npm run build      # production build of web and server
```

Development demo staff accounts (password `demo1234`, development only):
`operator@demo.local`, `engineer@demo.local`, `supervisor@demo.local`, `admin@demo.local`.
In production, staff login stays disabled unless `DEMO_STAFF_PASSWORD` is set (see `.env.example`).

## Development phases

| Phase | Scope | Status |
|-------|-------|--------|
| 1 | Interface, navigation, auth foundation, 3D site, 12 animated machines | **Done** |
| 2 | Simulation engine, WebSocket stream, live KPI cards, charts, threshold checks, bearing test rig | **Done** |
| 3 | CSV import, wind turbine + PRONOSTIA replay, historical playback, health scores, heatmap, anomaly detection | Next |
| 4 | Agentic AI assistant, alerts, reports (PDF), comparison, maintenance tasks | Planned |
| 5 | Simulated controls, approval workflow, database-backed users and roles, audit log | Planned |
| 6 | Testing, performance, public deployment | Planned |

## Phase 2 notes

- The server simulates every machine every 2 s (`SIM_TICK_MS`) and streams readings over
  WebSocket `/ws`; the 3D view and dashboards use the same message, so they cannot disagree.
- Each sensor drifts around its nominal value and stays inside its normal band while running
  (tested: no false alarms over 1,500 steps). Turbine RMS follows RPM through lines fitted from
  the dataset. Stopped machines coast down, cool toward 25 °C and report kurtosis as empty.
- Low limits (e.g. low pressure) apply only while a machine runs; high limits always apply.
- Reading history is kept in memory (last 15 min). Database storage arrives with Phase 3/5.

## Phase 1 notes

- Machine animations read the server's authoritative state: a machine animates only while
  `running`, at a speed proportional to its rpm, and eases to a stop. HP-001 starts stopped.
- Sensor thresholds are configured demonstration limits, not manufacturer limits.
- Users are seeded in memory for now; Phase 5 moves them to the database.
