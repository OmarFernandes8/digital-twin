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
npm test           # server tests (permissions, simulation, WebSocket, datasets, health, alerts, assistant, reports, controls, users, audit)
npm run build      # production build of web and server
```

Development demo staff accounts (password `demo1234`, development only):
`operator@demo.local`, `engineer@demo.local`, `supervisor@demo.local`, `admin@demo.local`.
The demo operator may request controls for MT-001, CV-001, PM-001, CP-001 and GB-001 only, to show machine-level access.
In production, set `ADMIN_EMAIL` and `ADMIN_PASSWORD` to create a first administrator; demo accounts exist only while
`DEMO_STAFF_PASSWORD` is set (see `.env.example`).

## Development phases

| Phase | Scope | Status |
|-------|-------|--------|
| 1 | Interface, navigation, auth foundation, 3D site, 12 animated machines | **Done** |
| 2 | Simulation engine, WebSocket stream, live KPI cards, charts, threshold checks, bearing test rig | **Done** |
| 3 | CSV import, wind turbine + PRONOSTIA replay, historical playback, health scores, heatmap, anomaly detection | **Done** |
| 4 | Agentic AI assistant, alerts, reports (PDF), comparison, maintenance tasks | **Done** |
| 5 | Simulated controls, approval workflow, database-backed users and roles, audit log | **Done** |
| 6 | Testing, performance, public deployment | Planned |

## Phase 5 notes

**Simulated machine control.** Operators, supervisors and administrators can request Start, Stop, Pause or Restart from a machine's
*Machine Controls* tab or the *Machine Control* page. A confirmation dialog asks for a reason. Nothing changes until a supervisor or
administrator **other than the requester** approves (four-eyes rule). Approval changes only the simulated machine state, so the 3D
view, dashboards and readings follow it. **No command is ever sent to physical equipment or a PLC.** Restart stops the simulated machine,
then runs it again after a few seconds (`SIM_RESTART_DELAY_MS`, default 8000).

- **Statuses:**
  - Pending.
  - Approved (while a restart is being applied).
  - Completed.
  - Rejected (a reason is required).
  - Cancelled.
  - Not applied (`failed`): the machine's state changed before approval, so the action no longer made sense.
- **Valid actions:**
  - Start from stopped or paused.
  - Stop from running or paused.
  - Pause from running.
  - Restart from running, paused or stopped.
  - An offline machine accepts nothing.
- **One open request per machine** at a time.
- Approvers see a pending count on the *Machine Control* menu item and in the notification panel. Pages update through a change
  signal on the WebSocket; the requests themselves are fetched from permission-checked REST routes.
- The AI assistant can recommend a stop but has no tool that creates or approves control requests.
- Every page with controls shows an **emergency response information** panel stating that the website is not an emergency stop. No
  button on the site is presented as one.
- Machine operating states are held in server memory, like the rest of the simulation, and return to their initial values when the
  server restarts. Requests and decisions stay in the database. A restart that was in progress when the server stopped is marked "not applied".

**Users and roles in the database.** Staff accounts are in the `users` table with bcrypt password hashes.

- **Demo accounts:**
  - Created when `DEMO_STAFF_PASSWORD` is set (always in development).
  - Deactivated automatically when it is not set, so a production deployment never keeps a known password.
- **First administrator:** `ADMIN_EMAIL` and `ADMIN_PASSWORD` create one, if that email does not exist yet.
- **What administrators can do** (*Staff Management*):
  - Create accounts.
  - Change roles.
  - Deactivate or reactivate accounts.
  - Restrict an operator to particular machines.
  - Reset passwords.
- **What is protected:**
  - Nobody can change their own role or deactivate themselves.
  - The last active administrator cannot be removed.
- **Session revocation:** changing a role, deactivating an account or changing a password signs the user out everywhere. The token carries
  an account version that the server checks on every request.
- **Lockout:** sign-in locks for 15 minutes after 5 failed attempts for an email.
- **Own password:** staff can change it on their *Profile*.
- **Enforcement:** permissions are always checked by the API; the web client only hides what a role cannot use.

| Role | Can do in Phase 5 |
|---|---|
| Operator | Request controls for permitted machines, see own requests, report problems |
| Maintenance Engineer | Run demonstration scenarios (no control requests) |
| Supervisor | Request, approve and reject controls, run scenarios, read the audit history and staff activity |
| Administrator | Everything above, plus users, roles, machine access and system settings |

**Audit history.** The `audit_events` table is append-only. It records:
- sign-ins and failed sign-ins;
- password changes;
- user and settings changes;
- every control request, decision and result;
- alert acknowledgements, assignments and resolutions;
- task creation and status changes;
- data imports and deletions;
- reports;
- scenario starts and stops.

*Audit & Activity* (supervisors and administrators) filters by action group, machine, person or text. It also shows each person's last
sign-in, last action and number of actions in the past 7 days.

**Scenario selector.** Engineers, supervisors and administrators can inject one of nine simulated conditions, including the five
listed in the project brief:
- rising motor winding temperature (MT-001);
- elevated turbine vibration (WT-001);
- falling pump discharge pressure (PM-001);
- increasing compressor vibration (CP-001);
- excessive conveyor motor current (CV-001).

A run develops over 90 s, holds for 10 minutes and recovers over 90 s. It can be stopped early, and recovery then starts. A manual
run takes precedence over the automatic cycle. Turbine vibration RMS is computed from shaft speed, so the scenario scales that computed
value instead of replacing it. These are demonstration conditions, labelled as simulated wherever they appear.

**System settings** (administrators):
- Turn the automatic fault cycle on or off.
- Choose the AI mode: language model when configured, or rule-based only.

**Database tables added:** `users`, `control_requests`, `approval_decisions`, `audit_events`, `settings`. The project keeps SQLite
(`node:sqlite`) rather than PostgreSQL or Supabase: one file, no external service to run, and enough for a demonstration site. The
data access code is plain SQL, so it can be moved to PostgreSQL later.

## Phase 4 notes

- **Simulated fault scenarios.** A healthy simulation never crosses a limit, so the site injects one
  labelled demonstration fault at a time: gearbox bearing wear (GB-001), pump cavitation (PM-001),
  loss of compressor cooling (CP-001) and motor lubrication fault (MT-001). Each develops over 4 min,
  holds 4 min and recovers over 3 min, with a 3 min gap; the first starts a minute after the server
  starts. The machine shows a "Simulated fault" chip and the assistant names the injected fault in
  its limitations. Turn them off with `SIM_FAULTS=off`; `SIM_FAULT_START_SEC` sets the first start.
- **Alerts** (`server/src/alerts`) are raised from live anomaly findings after 3 consecutive flagged
  readings (2 if critical) or a health score below 60. One alert per machine and sensor; it escalates
  to critical, counts occurrences, records the peak and is marked "condition cleared" after 30 quiet
  readings, but stays open until a person resolves it. Operators can report problems. Engineers and
  supervisors acknowledge, add notes, assign, create tasks and resolve. The notification bell shows
  counts to everyone (pushed over the WebSocket) and details to staff.
- **Maintenance Center** (`/maintenance`): priorities, alerts, tasks (open / in progress / completed /
  cancelled, assignee, due date, notes), inspection history and reports, with a workload view for
  supervisors. Completing a task requires findings and resolves its alert. Everything is stored in
  SQLite (migration 2).
- **Priority score** (0–100, `server/src/maintenance/priority.ts`): (100 − live health) × 0.6 up to 60;
  unresolved alerts 30 per critical / 12 per warning (half once cleared), up to 40; recorded data
  0.3 × recent anomaly rate in %, up to 20, plus 10 if the record ends below health 60; 5 if the
  previous analysis said "Review first". Urgent 60+, high 35+, medium 15+. It ranks attention; it is
  not a failure prediction.
- **Agentic AI assistant** (`/ai`, and each machine's Agentic AI Analysis tab). Eight read-only tools
  (`server/src/ai/tools.ts`): machine list, status, trends, anomaly history, recorded-data evidence,
  priorities, maintenance history and the cause/action rule base. Two modes:
  - *Rule-based* (default, labelled "RULE-BASED"): identifies the machine, calls the tools, builds
    symptoms from flags, out-of-range values, trends and recorded data, looks up possible causes and
    actions, and sets the priority. If a question assumes a symptom the data does not show, it says so.
  - *Language model* (when `ANTHROPIC_API_KEY` is set on the server; `AI_MODEL` defaults to
    `claude-opus-5-5`; `AI_PROVIDER=rules` forces rule-based). The model calls the same tools through
    the Messages API and submits a structured answer. The key never reaches the browser. If the
    model is unavailable or declines, the rule-based answer is returned with a notice.
  In both modes the evidence list is built on the server from tool results, never from model text;
  causes are shown as "not confirmed"; the required limitations (simulated data, injected faults,
  unconfirmed causes) are always added; and the assistant cannot control machines. Visitors see three
  rule-based example answers. Staff are limited to 20 questions per 5 minutes.
- **Reports** on live data (from the assistant's answer) or on recorded data up to the replay
  position: machine, data source and period, health and its breakdown, KPIs, anomalies, evidence,
  possible causes, priority, actions and limitations. Stored with history and downloadable as PDF.
- **Comparison** (`/compare`, default WT-001 vs WT-002): health, priority, alerts, recommendations,
  latest readings (only same sensor and unit are compared; others are explained), live and recorded
  trend charts (recorded data on a "position in the record" axis, since the files have no calendar
  dates), recorded-data statistics and the previously reported analysis, with the machine needing
  earlier attention highlighted.

## Phase 3 notes

- **Storage.** SQLite through Node's built-in `node:sqlite` (`server/.data/twin.db`, or `DB_FILE`).
  On start the server loads the project datasets from `data/` once and analyses them; a dataset is
  re-analysed only when the analysis version changes. Reads never modify a dataset.
- **Project datasets.** Wind turbine Machine 1 → WT-001 (2,982 readings), Machine 2 → WT-002 (3,005),
  PRONOSTIA Bearing1_1 → BR-001 (1,652 recordings, 10 s apart, with the 7 AI incident reports from
  the source file, shown as unreviewed). Elapsed time and recording numbers are never turned into
  calendar dates.
- **Anomaly detection** (rule-based and statistical, `shared/src/analysis.ts`): configured thresholds;
  deviation from a baseline (4σ warning, 6σ critical); vibration relative to speed for the turbines
  (residual from a fitted line, 3.5σ / 5σ); a sustained trend (30-reading mean ≥ 1.5σ from baseline
  *and* ≥ 15% change); and an optional flag column from an external model (e.g. Isolation Forest).
  The baseline is the first 25% of a dataset, or the catalogue values for the live simulation.
  A flag marks an unusual reading. It is not a confirmed fault.
- **Health score (0–100).** Sensor excursions → weighted penalties (0 → 15 at warning → 35 at critical),
  largest + 25% of the rest (max 60), plus 0.8 × recent anomaly rate in % (max 30). 80+ healthy,
  60–79 degraded, under 60 poor, grey when there is no data. The weights are project choices, not
  fitted to failures; the score is not a validated failure prediction. The breakdown is shown with
  every score.
- **Results on the project data.** Rule-based flags: WT-001 1.6% overall / 1.8% in the last 15%;
  WT-002 1.9% / 2.4%; BR-001 38.9% / 96% (late-run RMS_H +32%, kurtosis +18%). All 14 readings the
  PRONOSTIA file marks as elevated are also flagged. The earlier Isolation Forest results (12.37%,
  14.95%) are shown separately as "reported by the previous analysis"; they come from a different
  method and contamination setting and are not expected to match.
- **Historical replay** (`/data/:id` and each machine's Historical Data tab) runs in the viewer's
  browser: play, pause, step, jump to flags, 1–200 readings/s. KPI tiles, the 3D model, the health
  card and all charts follow one cursor, under a "Historical replay mode" banner.
- **CSV import** (engineers and administrators; enforced by the API): preview, machine and column
  mapping, unit conversion (e.g. °F → °C, in/s → mm/s, psi → bar), timestamp / elapsed / recording
  time, missing values (skip, leave empty, interpolate), invalid and duplicate times dropped and
  reported, plausibility warnings. Limits: 8 MB, 100,000 rows.
- **Site view.** Live health score per machine (computed on the server each tick and streamed),
  health heatmap toggle, and filters by type, health, area and state.

## Phase 2 notes

- The server simulates every machine every 2 s (`SIM_TICK_MS`) and streams readings over
  WebSocket `/ws`; the 3D view and dashboards use the same message, so they cannot disagree.
- Each sensor drifts around its nominal value and stays inside its normal band while running
  (tested: no false alarms over 1,500 steps). Turbine RMS follows RPM through lines fitted from
  the dataset. Stopped machines coast down, cool toward 25 °C and report kurtosis as empty.
- Low limits (e.g. low pressure) apply only while a machine runs; high limits always apply.
- Live reading history is kept in memory (last 15 min); datasets are stored in SQLite (Phase 3).

## Phase 1 notes

- Machine animations read the server's authoritative state: a machine animates only while
  `running`, at a speed proportional to its rpm, and eases to a stop. HP-001 starts stopped.
- Sensor thresholds are configured demonstration limits, not manufacturer limits.
- Users are seeded in memory for now; Phase 5 moves them to the database.
