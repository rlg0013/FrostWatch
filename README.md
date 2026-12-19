# FrostWatch

FrostWatch connects two decisions on a winter shift in India. A nursery supervisor checks seedlings overnight and records how many trays to hold in the morning. A transport dispatcher uses that count and checks forecast visibility at the expected time of each stop before drafting a pickup sheet.

The [overview](http://127.0.0.1:5173/) shows the selected town’s overnight low and current visibility. Select either estimate for its time, source and related workspace. Returning visitors with saved batches see the pickup count for that town.

### Try the [nursery night watch](http://127.0.0.1:5173/?view=nursery)

1. Select the nearest town. The first visit opens Ludhiana, Punjab, using real outdoor air estimates. You can explore without adding any inventory.
2. Choose a crop and enter your batch name and tray count. Set the covered capacity and preparation time under **Shelter & timing**.
3. Compare three nights, inspect the queue and verify conditions at tray height. Record actual sheltered trays and a thermometer reading. Copy a crew handoff or download reminders for the selected night.
4. After 08:00 IST, open **Check log** to record dispatch holds and export checks. Data remains in this browser.
5. Choose **Plan pickup** beside the matching batch, or switch to **Transport** in the navigation. Both views share the pickup town and the same inspection record.

See [research, operating instructions and commercial pilot plan](docs/NURSERY_PILOT.md). The review temperatures are prompts for inspecting young transplants. FrostWatch cannot diagnose frost damage. The current free weather service is limited to noncommercial use.

Run `npm.cmd ci` and `npm.cmd run dev` from `frontend` for a local frontend. Internet access is needed for the weather feed. No operator token or AWS account is required for the nursery.

### Try the [seedling pickup desk](http://127.0.0.1:5173/?view=transport)

Choose a drop-off town and the expected travel time. Optionally add a checkpoint with its own arrival offset. Select an hourly pickup and compare the forecast at each town. A driver-reported fog hold overrides a favourable forecast until rechecked for that collection day.

Enter the vehicle's tray capacity. FrostWatch excludes held trays and shows how many will need another load. If collecting from an external supplier, use their actual confirmed count and reference. The **AWS Cedar** panel explains whether the dispatcher can draft a pickup sheet. The policy engine runs locally. No cloud login or paid resources are needed for these two workflows.

See [transport research, handoff rules and demo notes](docs/AGRI_TRANSPORT.md). Each sheet is a planning snapshot. It does not book a vehicle, reserve inventory or authorize travel.

### Other tools · [India work planner](http://127.0.0.1:5173/?view=planner)

1. Search by city or town, choose an activity, set the duration and working hours, and adjust the example limits to your own rules.
2. Inspect the first matching time or pick another start on the chart. **Add city** compares up to four places for a common window. Results cover city points and cannot assess a whole route.
3. Save a named job to **Schedule**. Keep the planner visible for forecast rechecks, copy a dispatch update or export a calendar event. Each job tracks its own location and original limits.
4. After a job ends, log its outcome and export a CSV to compare reported delays with the conditions forecast when you scheduled it.

The planner runs in the browser without the Go service. It needs internet access for weather. Jobs and settings are local to this browser and origin. Read [data coverage, privacy and the commercial launch checklist](docs/INDIA_PLANNER.md) before using it with a team. The free provider service is for noncommercial use.

### Try the [winter examples](http://127.0.0.1:5173/?view=examples)

1. Choose Delhi, Shimla, Chandigarh, Srinagar, Jaipur or Manali. Try fog, a cold snap, strong wind or clear weather. The examples use shared fictional weather patterns, independent of real city conditions.
2. Select a measurement or time, or play the timeline. The illustration changes with the readings.
3. Choose **City forecast** to load seven hourly estimates starting with the current UTC hour, shown in IST. This is a public Open-Meteo request for the chosen city's coordinates. It uses no operator token or device location. A failed forecast shows an error.
4. Open **Shuttle desk** for the separate Delhi operation. It compares three stops and tracks cases through acknowledgement and resolution. Direct link on the local preview: [Delhi desk](http://127.0.0.1:5173/?view=desk).

On 18 December 2026 the Go backend was deployed to AWS Sydney and verified from a locally served production dashboard. The scheduler remained disabled. The dashboard has no public hosting. See [verification evidence](docs/BUILD_LOG.md).

## The separate Delhi shuttle desk

Winter fog can reduce visibility around a campus shuttle route while wind and temperature change the risk picture. A coordinator needs one answer first: which stop should someone verify before dispatch, what changed, and has someone taken responsibility?

The shuttle desk supports that decision. Its three stops, coordinates, thresholds, and weather scenario are illustrative around Delhi; they are not a real shuttle operator's sites. The risk score is a demo heuristic, not a safety prediction, disruption forecast, or substitute for operational judgement.

## Shuttle desk features

- Three stops: **North Gate** (`north`), **Lake Road** (`lake`), and **Main Depot** (`depot`).
- Two isolated data modes: **provider** estimates and server-generated **simulation** runs (`run-` plus 32 lowercase hex digits).
- A ranked operations screen with risk score, severity, measured visibility/temperature/wind, source and freshness, active cases, loading/empty/error/stale states, and incident feed.
- Stop and incident drawers with thresholds, newest-20 observation history, current conditions versus triggering evidence, factors, deterministic briefing, timeline, and focus-managed keyboard behaviour.
- Protected writes using a bearer token entered at runtime and kept in memory only. The browser only needs the HTTP API and receives no AWS credentials.
- Bounded polling (every 2 seconds, maximum 20 seconds) after accepted replays; a `202` response means queued only.
- Revision-guarded incident actions: `OPEN -> ACKNOWLEDGED -> RESOLVED`, stale or illegal transitions return `409`, and a conflict causes the UI to refetch rather than guess.

### Desk tools

- **Stop trends** plots up to 20 readings for a stop. Choose a metric and select a point or use Earlier and Later to compare consecutive readings. Points are spaced by observation order. The CSV download lists all four metrics oldest first.
- **What-if lab** previews the selected stop's thresholds using sliders and example weather. Scores are calculated in the browser. Changing them never sends a reading or modifies a real case.
- **Shift handover** prepares a text snapshot of the displayed stops, active cases, triggering evidence and recent resolutions. Optional notes clear on close. Review the text before copying or downloading it.
- **Resume last run** is available in provider mode after starting a replay with the live adapter. The tab remembers the latest run ID in session storage. Resume reads the state from the API. Reloading clears the bearer token, so enter it again before writing. Closing the tab or resetting the local API can make the run unavailable.

### Fog replay scenario

All times are fixed simulated UTC times on `2026-12-17`. The revision numbers below assume the operator acknowledges the OPEN case after step 1, moving it to revision 2 before step 2. Without that action, step 2 leaves it OPEN at revision 2. The UI displays times in IST and labels the scenario clock separately from provider freshness.

| Step | Scenario time | North Gate reading | North score | Lake Road | Main Depot | Incident effect |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | `01:30:00Z` | 420 m, 5 C, 12 km/h | 50 HIGH | 30 MODERATE | 0 LOW | Opens one OPEN case at revision 1 |
| 2 | `01:35:00Z` | 180 m, 1 C, 45 km/h | 85 CRITICAL | 30 MODERATE | 0 LOW | Updates the same case to revision 3; ACKNOWLEDGED is preserved |
| 3 | `01:40:00Z` | 1400 m, 6 C, 10 km/h | 0 LOW | 30 MODERATE | 0 LOW | Recovery updates the zone only; the case stays ACKNOWLEDGED at revision 3 |

The trigger for opening a case is a score of 50 or above. Lower readings update the zone but do not close or resolve a case. Acknowledgement and resolution are explicit operator actions. A duplicate event ID is a no-op even after resolution; older observations never replace newer state; a later newer qualifying reading may open a new case after resolution.

Scoring uses illustrative thresholds per stop: visibility adds 50 below the severe threshold or 30 below the reduced threshold, temperature adds 20 below the cold threshold, and wind adds 15 above the strong threshold, clamped to 0-100. Reasons are returned in visibility, temperature, wind order. The default thresholds are 500 m, 1000 m, 3 C, and 40 km/h, rules version `v1`.

## Repository map

- `backend/` - one Go module using standard `net/http` locally and AWS SDK v2 for the cloud adapters.
  - `internal/domain/` - records, validation, scoring, stable event ID, zones.
  - `internal/workflow/` - pure apply/transition state rules, fog scenario, deterministic briefing.
  - `internal/app/` - HTTP API, memory store, queue worker, provider ingestion.
  - `internal/weather/` - Open-Meteo adapter and tests.
  - `internal/dynamostore/` - DynamoDB transaction adapter and fake-client tests.
  - `cmd/local/` - loopback API and FIFO worker.
  - `cmd/cloud/` - API, ingest, and processor Lambda entrypoints.
  - `cmd/package/` and `cmd/smoke/` - Linux bootstrap packaging and smoke function.
- `frontend/` - React + TypeScript + Vite dashboard, typed API client, dev-only fixture adapter, plain CSS.
- `infrastructure/` - `cloud.yaml` integration template and smoke-only `template.yaml`.
- `scripts/` - `Smoke.ps1` local acceptance test and `Package.ps1` Linux zip packaging.
- `docs/` - [architecture](docs/ARCHITECTURE.md), [submission draft](docs/SUBMISSION.md), [recording storyboard](docs/RECORDING_STORYBOARD.md), and [build log](docs/BUILD_LOG.md).

## Local setup from a clean clone on Windows

Prerequisites verified during the build:

- Windows PowerShell 5.1 or newer (`powershell.exe`); PowerShell 7 (`pwsh.exe`) was also checked for the smoke script.
- Go 1.25 or newer (verified with Go 1.26.0 on Windows).
- Node.js and npm (verified with Node 24.16.0 and npm 11.13.0). Use `npm.cmd`.
- Optional for template work: AWS SAM CLI 1.175.0. AWS CLI/profile access is not needed for the local setup below.

Run the backend and frontend in separate PowerShell terminals from the repository root. Generate or choose a private local runtime token; do not save it in a file or commit it.

### Terminal 1 - local API

```powershell
Push-Location backend
go build -o bin/local.exe ./cmd/local
$env:FROSTWATCH_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Private local token' -AsSecureString)).Password
.\bin\local.exe
```

The local API binds only `127.0.0.1:8080`, uses an in-memory store, and resets all reads, incidents, and history when the process stops. Keep the terminal open while using the UI or smoke test.

### Terminal 2 - dashboard

```powershell
Push-Location frontend
npm.cmd ci --no-audit
npm.cmd run dev
```

Open `http://127.0.0.1:5173` and select **Delhi shuttle desk**, then enter the same runtime token in the dashboard's Operator token field. The live client defaults to `http://127.0.0.1:8080`; the local server permits Vite origins `http://localhost:5173` and `http://127.0.0.1:5173`. Use the simulation controls to start a fog run, advance steps, repeat a step, acknowledge, and resolve. Provider mode calls Open-Meteo; if the upstream request fails, the UI shows an explicit unavailable state rather than substituting fixtures.

### Local smoke test

With the local API running, set the same token in another terminal and run:

```powershell
$env:FROSTWATCH_TOKEN = [System.Net.NetworkCredential]::new('', (Read-Host 'Same local token' -AsSecureString)).Password
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Smoke.ps1
```

Run it twice. The script uses `Invoke-RestMethod` against loopback only, creates fresh simulation scopes, polls boundedly, prints expected/actual diagnostics without the token, and exits nonzero on failure. It also creates extra marker scopes to wait for the local FIFO worker; that local ordering assumption is not a claim about SQS ordering.

## Verified checks

The following commands were run from the repository root on 2026-12-17 during final local documentation verification and passed:

```powershell
Push-Location backend
go test -count=1 ./...
go vet ./...
Pop-Location

Push-Location frontend
npm.cmd ci --no-audit
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
Pop-Location

powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\Package.ps1
```

- `go test -count=1 ./...` passed for `cmd/cloud`, `internal/app`, `internal/domain`, `internal/dynamostore`, `internal/weather`, and `internal/workflow`; `go vet ./...` emitted no diagnostics.
- Frontend install, lint, typecheck, and production build passed. The local release check also verified with `VITE_USE_FIXTURES=true` that the production output had one JS bundle with no fixture adapter markers or fixture chunk.
- `scripts/Smoke.ps1` passed twice consecutively against the loopback API built from `cmd/local`, using a fresh runtime token in the process environment.
- `scripts/Package.ps1` built `backend/dist/smoke.zip` and `backend/dist/cloud.zip`; both contain one executable `bootstrap` Linux amd64 file.
- The local release check recorded Chrome checks against the production build at 1280x900 and 390x844: wrong-token rejection, replay, repeat, ACK, escalation, recovery, resolution, provider return, fresh run, no horizontal overflow at 390 px, and no demo readings after API shutdown and reload. These are local checks, not hosted checks.
- SAM lint passed. The Windows SAM translator rendered the template locally for the reviewed CloudFormation deployment. See [build log](docs/BUILD_LOG.md) for the retry path.

Known limits in the verification record:

- `go test -race` could not run with the available 32-bit MinGW toolchain (no 64-bit C compiler support). This is a local verification gap.
- Fake DynamoDB tests prove adapter request and conflict behaviour, not real DynamoDB semantics.
- No screenshot or recording is part of this repository; the recording plan is in [docs/RECORDING_STORYBOARD.md](docs/RECORDING_STORYBOARD.md).

## Verified vs pending

| Area | Status | Evidence |
| --- | --- | --- |
| Local API, memory store, FIFO worker, provider adapter | Verified locally | Go tests, `scripts/Smoke.ps1` twice, local browser checks in the build log |
| Local React dashboard and protected writes | Verified locally | Lint, typecheck, production build, local Chrome checks |
| AWS packaging and deployment | Verified | Windows packaging, locally rendered SAM, CloudFormation UPDATE_COMPLETE |
| Live API and browser | Verified | Local production UI against the Sydney HTTPS API at desktop and mobile widths |
| Processor and storage | Verified | Matching CloudWatch event and DynamoDB evaluation, score 85 |
| Repeated submission | Verified | Same event processed as a no-op. Autonomous SQS redelivery remains untested. |
| DLQ and schedule | Configured | Zero visible DLQ messages at inspection. Scheduler disabled. Neither exercised. |

The repository and recording still need verified public links before submission.

## AWS deployment preparation

`infrastructure/cloud.yaml` describes one integration path in Sydney (`ap-southeast-2`):

- HTTP API v2 with default throttling (burst 10, rate 5) and a stricter manual-refresh route (burst 1, rate 0.01).
- API Lambda (`MODE=api`) behind `GET`, `PATCH`, replay, and manual `POST /ingestion/run` routes, with `ORIGIN`, `TOKEN_HASH`, `TABLE`, and `QUEUE_URL` configuration. Manual provider refresh uses the shared `app.Ingest` logic.
- Ingest Lambda (`MODE=ingest`) for the 30-minute Scheduler rule, which is **disabled**; it shares `app.Ingest` with the manual path.
- SQS `Readings` queue with a dead-letter queue, `maxReceiveCount: 3`, `VisibilityTimeout: 90`, and server-side encryption.
- Processor Lambda (`MODE=processor`) with batch size 1 and maximum concurrency 3.
- DynamoDB on-demand single table with the `PK`/`SK` design described in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
- Per-function IAM roles limited to logs, queue send/receive/delete, and DynamoDB read/write actions; three-day log retention.
- `OperatorTokenHash` is a `NoEcho` SHA-256 hex parameter. The raw bearer token is never supplied to SAM or Vite. Use an HTTPS `WebOrigin` for a hosted dashboard. The only permitted HTTP choice is the loopback preview at `http://127.0.0.1:5173`.
- `infrastructure/template.yaml` is a separate smoke-only direct Lambda stack with one-day logs; it is not the product API.

Frontend hosting is separate. The verified dashboard ran at `http://127.0.0.1:5173` against the HTTPS API.

### Before creating resources

1. Confirm the deployment account privately, Sydney region, stack name, artifact bucket, IAM permissions and spending limit. Review the generated change set before execution. Include any SAM-managed resources in the approval.
2. For a private rehearsal, use `http://127.0.0.1:5173` as `WebOrigin` and serve the production build locally with `npm.cmd run preview`. This avoids a public frontend. Keep the remote API on HTTPS. For a hosted dashboard, replace the loopback origin with its exact HTTPS origin without a trailing slash. Only one origin is allowed at a time.
3. Generate a fresh random operator token with at least 32 random bytes. Keep the token in a password manager. Pass only its lowercase SHA-256 hex digest as `OperatorTokenHash`. The browser takes the original token at runtime. Reads are public, so use demo data only.
4. Use `infrastructure/cloud.yaml` for integration. Keep the schedule disabled. After an approved deployment, set the public `VITE_API_BASE_URL` to the HTTPS API endpoint before building the dashboard. Verify authorized and unauthorized requests and replay through the configured origin.

Monitor HTTP requests, Lambda invocations and duration, queue traffic, DynamoDB transactions and storage, logs, build artifacts and any separate hosting. Check budget notifications before testing. Budget alerts do not stop spending. Avoid assuming the demo will be free.

## Data labels, attribution, and limits

- **Fictional stops and illustrative points:** North Gate, Lake Road, and Main Depot are demo sites with illustrative coordinates around Delhi, not claims about a real operator.
- **Demo heuristics:** scoring thresholds and rules version `v1` are illustrative. Risk is computed by deterministic code; no machine-learning model is used.
- **Deterministic briefing:** incident briefings are generated from measured factors. There is no Bedrock or other AI-generated briefing in the current build.
- **Provider estimates:** Open-Meteo data is model output, not a physical station measurement, and is labelled as a provider estimate. Attribution: [Open-Meteo.com](https://open-meteo.com/), data under [CC BY 4.0](https://open-meteo.com/en/licence). This demo uses the free non-commercial API. Terms checked 2026-12-17 at [open-meteo.com/en/terms](https://open-meteo.com/en/terms). See [the weather adapter README](backend/internal/weather/README.md) for request, validation, fallback, and live-access details.
- **No safety claims:** FrostWatch does not predict physical safety, guarantee route availability, or replace a coordinator's judgement. It has not been adopted by a real operator.
- The in-memory store resets on restart. The cloud deployment persisted the verified observations and incident history in DynamoDB.
- No scheduled invocation, forced DLQ test, public frontend or race detector run was demonstrated.

## Cleanup

### Local

Stop the local API terminal with `Ctrl+C`, stop Vite with `Ctrl+C`, and clear the runtime token from the shell:

```powershell
Remove-Item Env:FROSTWATCH_TOKEN -ErrorAction SilentlyContinue
```

Restarting the local API clears in-memory state. Optional generated outputs are ignored by Git and can be removed if desired: `backend/bin/`, `backend/dist/`, `frontend/dist/`, and `frontend/node_modules/`.

### Cloud

After review, preserve required evidence before deleting the stack. Stack deletion removes the table and its data. Verify removal of functions, API, queues, schedules, log groups and runtime roles. Separately remove the private artifact and bucket, and remove the dedicated deployment role last. Recheck billing for residual usage.

## AI tool disclosure

I used DeepSeek through OpenCode and OpenAI Codex for implementation, review, tests and documentation. Codex also performed the approved AWS deployment and live verification. Incident briefings use deterministic rules.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Submission draft](docs/SUBMISSION.md)
- [2m40s recording storyboard](docs/RECORDING_STORYBOARD.md)
- [Build log and verification evidence](docs/BUILD_LOG.md)
- [Weather provider adapter and attribution](backend/internal/weather/README.md)
