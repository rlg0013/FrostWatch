# FrostWatch build log

## 2026-12-17 14:32 UTC - opening gate

- Checked UTC with PowerShell.
- `.git/frostwatch-checkin` present.
- Origin verified as the expected private FrostWatch repository.
- Build window open; no application work was done before check-in.

## D1 - foundation and scoring

Scope: `backend/go.mod`, `backend/internal/domain/`, `.gitignore`, `docs/BUILD_LOG.md`.

Implemented:

- Lower-camelCase Go records for thresholds, observations, evaluations, incidents, timeline entries and zones.
- Three illustrative demo zones: North Gate, Lake Road and Main Depot, with default thresholds 500/1000/3/40 and rules version `v1`.
- Strict observation validation: raw JSON presence separate from numeric zero, unknown-field rejection, finite-number checks, negative visibility/wind rejection, canonical UTC RFC3339 seconds, known zone/source/scope checks and event ID verification.
- Stable event ID as SHA256 hex of `scope|zoneId|observedAt`.
- Pure `Evaluate` with injected time, strict boundary comparisons, visibility/temperature/wind factor order, 0-100 clamp and LOW/MODERATE/HIGH/CRITICAL cutoffs.
- Table-driven tests for exact and just-across boundaries, severity cutoffs, a zone threshold override, invalid inputs and the three replay scores.

Verified:

```powershell
Push-Location backend; go test ./...; Pop-Location
```

Result: `ok frostwatch/internal/domain 1.635s`.

## D2 - state and scenario

Scope: `backend/internal/workflow/` only.

Implemented:

- Pure `ApplyEvaluation` with explicit outcomes: no-op, zone updated, incident opened, incident updated and conflict.
- Duplicate event and non-newer observation no-ops, so older readings never replace newer zone state.
- Incident opening at score 50 or above, same-incident evidence updates, acknowledgement preservation, timeline append and revision increments.
- Pure `TransitionIncident` requiring expected revision; OPEN to ACKNOWLEDGED and ACKNOWLEDGED to RESOLVED only; stale revision and invalid transition outcomes.
- Fog replay generation for steps 1-3 with the three fixed scenario timestamps and stable scope-based event IDs.
- Deterministic plain-text briefing from evaluated factors, including score, severity, observed time, source and rules version.

Verified:

```powershell
Push-Location backend; go test ./...; Pop-Location
```

Result: `ok frostwatch/internal/domain 1.639s` and `ok frostwatch/internal/workflow 1.503s`.

Next step: C1 review of D1-D2 and local API/worker wiring. D3 can be prepared separately while C1 proceeds.

## 2026-12-17 C1 complete locally | resume D3-D6

Reviewed D1/D2 and ran baseline go test ./... successfully. Corrected zone IDs to north, lake, depot per brief and refreshed the hash fixture. Preserved empty factors arrays through workflow copies. Rejected unsafe scope characters and cross-scope latest/evidence with regression coverage.

### Frozen integration contract

- D3/D4 use backend/internal/domain/records.go and internal/app/http.go with the shared brief. Run from backend in PowerShell with $env:FROSTWATCH_TOKEN = [guid]::NewGuid().ToString('N') then go run ./cmd/local. Enter the same token privately at runtime. Base http://127.0.0.1:8080 with Vite origins localhost or 127.0.0.1 on port 5173. All POST/PATCH require Authorization Bearer. Memory resets on restart.
- GET /health returns {"data":{"ok":true}}. GET /zones, /zones/{id}, /observations/{zoneId}, /incidents and /incidents/{id} use data envelopes. Omit scope for provider or pass ?scope=run- followed by 32 lowercase hex digits. Same query for PATCH /incidents/{id} with status and revision. Lists are arrays. Errors use error.code and error.message. Refresh on 409.
- POST /scenarios/fog/replay with {"step":1} starts. Use returned data.scope in JSON body for repeats and subsequent steps. 202 data.accepted counts queued observations only. Poll all three latest.observedAt every 2s up to 20s before advancing or retrying. Existing scope needs at least one persisted reading for step 1 retry. Single FIFO worker with 32 batch slots. Full queue returns 503.
- D5 implement Fetch(ctx context.Context, zone domain.Zone) (domain.Observation, error) on injected weather client. Use provider scope/source and stable ID. Label all provider data as estimates in UI. POST /ingestion/run returns 503 until C2 wires D5.
- D6 implement app.Store in backend/internal/app/store.go. Use scope#zone partitions, STATE revision and active pointer, OBS#timestamp#eventId and INC#incidentId. Guard Apply and Transition atomically per brief. Retry contention after reread. Return app.ErrMissing or app.ErrConflict as appropriate. Keep history, return newest 20 observations and up to 20 incidents active first then updatedAt descending with incidentId descending ties. No cloud calls.

### Evidence and limits

- From backend go test -count=2 ./... passed including httptest queue drain, asynchronous worker, protected writes, saturation, step gating, 50 / ACK / 85 same case / 0 recovery / resolve, duplicate before ACK and after resolution, stale and illegal PATCH, separate provider and second run. Final go test ./... and go vet ./... passed. go test -race ./internal/app blocked by installed 32-bit MinGW lacking 64-bit support.
- From root powershell -NoProfile -ExecutionPolicy Bypass -File scripts/Package.ps1 passed. tar -tvf backend/dist/smoke.zip showed one executable bootstrap mode 0755 Linux amd64 build. sam validate -t infrastructure/template.yaml --profile frostwatch --region ap-southeast-2 --lint passed. Smoke is direct Lambda health only with one-day log retention. No invocation or deployment.
- AWS profile region matched Sydney and STS get-caller-identity exited 0 with output suppressed. Permissions for deployment and budget unverified. No cloud changes, commits or pushes. Private planning and artifacts excluded. C2 follows D4-D6 review and separate authorization for deployment.

## D3 - frontend foundation and visual dashboard

Scope: `frontend/` only.

Implemented:

- React + TypeScript Vite dashboard replacing the starter screen with a responsive operations desk in plain CSS/system fonts.
- Typed client records and `ApiAdapter`: live API default `http://127.0.0.1:8080` (override with `VITE_API_BASE_URL`), data-envelope unwrapping, `ApiError` with status/code/isConflict, protected writes using a trimmed runtime token, scope query only for non-provider scopes, and abort support.
- Dev-only fixture adapter gated behind `import.meta.env.DEV && VITE_USE_FIXTURES === 'true'` with dynamic import; production API creation uses only the live adapter.
- Overview showing ranked stops (risk score, severity, visibility, temperature/wind, freshness/source, active cases, latest observation), a top priority banner, active-first incident feed, and explicit loading/empty/error/stale states.
- Simulation controls for start, all three fog steps, repeat, new run and back to provider; provider refresh and refresh controls; 2s polling up to 20s with abort/sequence guards and explicit 409 refresh handling.
- Accessible drawers for stop detail (thresholds, newest-20 observation history) and incident cases (briefing, triggering evidence vs current conditions, timeline, revision-guarded actions), with Escape/backdrop close, focus trap, focus restore and in-memory token input.
- IST (`Asia/Kolkata`, UTC+05:30) formatting with explicit IST labels, scenario clock separated from provider wall-clock freshness, stale marking after 30 minutes, and mobile/compact layouts.

Verified:

```powershell
npm.cmd run typecheck
npm.cmd run lint
npm.cmd run build
```

Result: typecheck passed; lint passed with one non-fatal `react(set-state-in-effect)` warning at `src/App.tsx:521`; build succeeded (22 modules, `dist/index.html` 0.62 kB, CSS 20.62 kB, JS 259.63 kB). Temporary Playwright/headless Chrome inspection at 1280px and 390px confirmed no horizontal overflow at 390px and readable layouts after adjusting stop-row/metrics wrapping and compact control spacing.

## D4 - frontend end-to-end verification

Method: headless Chrome driven by a temporary Playwright check against local `cmd/local` (memory store, fresh random runtime token) and Vite dev server, using only the live adapter. Production build checked to ensure no fixture chunk or fixture adapter code is emitted; only the defensive fixture-banner copy remains.

Verified:

- Provider mode starts with three ranked stops, no readings, empty incident feed and no fixture banner. Missing-token action focuses the token input and explains the error. Provider refresh returns 503 with explicit no-fixture-substitution feedback.
- Fog replay step 1 reaches North Gate HIGH 50 / 100, Lake Road MODERATE 30, Main Depot LOW 0 with 420/800/1,500 m, correct temperature/wind values, 07:00:00 IST labels and one OPEN North Gate case.
- Stop detail drawer shows thresholds, newest history, focus trap, Escape close and focus restore. Incident drawer shows briefing, evidence/current comparison, timeline; ACK moves OPEN to ACKNOWLEDGED revision 2 and focus returns to the feed button.
- Step 2 reaches North Gate CRITICAL 85 / 100 at 180 m, preserves ACKNOWLEDGED, updates evidence/timeline and feed to rev 3; 390px viewport has no horizontal overflow. Resolve moves to RESOLVED revision 4, moves focus to the resolved notice, and feed shows 0 active.
- Step 3 clears North Gate to LOW 0 / 100 at 1,400 m; resolved case remains and no new case opens. Repeat step 3 is idempotent. New fog run creates a different canonical scope and different OPEN case ID with one clean incident; a direct API PATCH racing the stale drawer action produces 409 feedback that refreshes to ACKNOWLEDGED revision 2 and correct next action. Back to provider clears run state and returns to empty provider mode.
- No uncaught page errors or unexpected console errors; expected 503 and 409 resource-load messages were the only console errors. No token was printed or persisted.
- Final checks: `npm.cmd ci` passed (0 vulnerabilities), typecheck passed, lint passed with the same non-fatal warning, build passed, Go `go test ./...` and `go vet ./...` passed.

Next step: D5 live weather adapter, then D6 DynamoDB store, followed by C2 handoff.

## D5 - provider adapter

Scope: `backend/internal/weather/` only plus this log entry; replay path unchanged.

Implemented:

- `weather.Client.Fetch(ctx, zone)` with injected `HTTPDoer` and `Now`, one zone per GET to Open-Meteo `/v1/forecast` explicitly requesting `current` and `hourly` fields `temperature_2m,visibility,wind_speed_10m`, `temperature_unit=celsius`, `wind_speed_unit=kmh`, `timeformat=iso8601`, `timezone=UTC`, `forecast_days=2`, `past_days=1`.
- Bounded request timeout (default 8s, configurable) via request context, 64 KiB response cap, non-200 rejection, malformed/trailing JSON rejection, explicit sentinel errors (`ErrUpstreamRequest`, `ErrUpstreamStatus`, `ErrResponseTooLarge`, `ErrMalformedResponse`, `ErrUnexpectedTimezone`, `ErrWrongUnits`, `ErrMalformedTime`, `ErrMissingValue`, `ErrInvalidValue`, `ErrInvalidZone`, `ErrInvalidConfig`).
- Strict response validation: non-zero/missing `utc_offset_seconds` rejected, exact units verified for current and present hourly blocks, nullable pointers preserve numeric zero, negative visibility/wind rejected, timestamps parsed as UTC and canonicalized to RFC3339 seconds, returned observation validated with `domain.ValidateObservation`, provider scope/source and stable event ID generated.
- Hourly fallback when the current reading is unavailable: selects the latest complete hourly row at or before injected now (skipping incomplete or future rows), uses all three values and the valid time from that same row, no mixing with current, never guesses when no eligible row exists.
- Documentation in `backend/internal/weather/README.md` covering Open-Meteo attribution (CC BY 4.0, free non-commercial limits), model-estimate limitation, request/response contract, UTC behavior, fallback rules, live-access status, and limitations. Sanitized sample shape added at `backend/internal/weather/testdata/sample_response.json`.

Verified:

- Open-Meteo docs and terms accessed 2026-12-17. Live access tested manually with one public read-only request on 2026-12-17: HTTP 200, expected fields/units observed; live API normalized `timezone=UTC` to `timezone=GMT` with `utc_offset_seconds=0` and timestamps without a zone suffix. Deployed ingestion remains unverified until C2.
- `gofmt -w internal/weather`, `go test ./... -count=1` passed (weather suite covers request contract, sample shape, zero values, hourly fallback latest/incomplete/future, missing values, malformed current/hourly times, wrong/missing units, non-zero/missing offset, negative values, timeout/deadline, 429/500/503, oversized/malformed/trailing JSON, nil client, invalid zone) and `go vet ./...` passed.

Next step: D6 DynamoDB store draft, then C2 handoff.

## 2026-12-17 D6 verified locally during C2

At review the adapter and fake were present but no runnable D6 tests or D6 log entry existed. Added internal/dynamostore/concurrency_test.go. Two consumers synchronize before first commit. Verified one case and observation, guarded writes, stale PATCH during an evidence update, retry after transaction conflict, pagination, consistent queries, ACK, recovery, resolution and duplicate delivery after resolution. Fake tests cannot prove real DynamoDB semantics.

## 2026-12-17 C2 local integration complete | D7 next | cloud proof pending approval

- Local launch remains as in C1. POST /ingestion/run now fetches three Open-Meteo estimates concurrently with a shared deadline. Invalid or failed site prevents publishing. Future current times fall back to past hourly data. Duplicate valid times remain no-ops. Live browser refresh returned 202 and three provider readings locally.
- Fixed stale feedback blocking Resolve at 390px, scope reset and polling timing, case feed consistency after reading zones, provider attribution and misleading refresh copy. Restricted remote API URLs to HTTPS, rejected redirects, bounded requests. Token remains runtime-only.
- backend/cmd/cloud uses one Linux ZIP with three modes. HTTP API v2 routes to API Lambda. Manual refresh and disabled 30-minute Scheduler ingestion share app.Ingest. Both producers publish individual readings in SQS batches. Processor validates one delivery per invocation and returns failures for retry. Partial batch send yields 503 and successful entries may still arrive. Dead letters after three receives. DynamoDB on demand, per-role table/queue/log permissions, three-day logs. infrastructure/cloud.yaml is the integration template. template.yaml remains smoke only.
- Hosted inputs are a single HTTPS WebOrigin and NoEcho OperatorTokenHash (lowercase SHA256 of a randomly generated high entropy token). Never supply the raw token to SAM or Vite. Profile frostwatch, Sydney ap-southeast-2. Read-only identity and global Budgets checks succeeded. One budget, one notification and reported actual spend within limit. Delivery, future costs and deployment permissions unverified.
- Verified backend go test -count=1 ./... and go vet ./... including synthetic API Gateway, hash auth, CORS, provider failure, SQS partial failure, malformed and repeated messages. C1 race-detector compiler limitation remains. Frontend npm.cmd run lint clean and npm.cmd run build passed. Temporary headless Chrome on production build plus loopback API verified replay, repeat, ACK, escalation, recovery before resolve, provider return and fresh second run at 1280 and 390px. No real credentials used in browser tests.
- Windows powershell -NoProfile -ExecutionPolicy Bypass -File scripts/Package.ps1 built smoke.zip and cloud.zip. tar -tvf backend/dist/cloud.zip showed executable bootstrap. sam validate -t infrastructure/cloud.yaml --lint --region ap-southeast-2 --profile frostwatch passed.
- No deployment, cloud writes, commits or pushes. After explicit approval only, verify the change set, IAM, gateway throttling, real transactions, DLQ, logs, hosted browser and cleanup. Keep Scheduler disabled until separate approval. D7 can run locally now with FROSTWATCH_TOKEN supplied through the process environment. Leave C3 and D8 pending.

## 2026-12-17 D7 local smoke test

Scope: `scripts/Smoke.ps1` only, plus this log entry. No app code changed.

Implemented:

- Windows PowerShell-compatible loopback smoke script using `Invoke-RestMethod`, default explicit base `http://127.0.0.1:8080`, runtime `FROSTWATCH_TOKEN` from the process environment, and new server-generated simulation scopes. Rejects non-loopback or credential-bearing base URLs and never prints the token.
- Bounded 20-second polling for all three zones at each fog step. Assertions include three zone IDs, North gate HIGH 50 at step 1, duplicate step leaving one OPEN incident at revision 1, ACK moving to revision 2, CRITICAL 85 on the same incident ID with ACK preserved at revision 3, stale revision returning 409 without state change, recovery to LOW 0 leaving the incident ACKNOWLEDGED at revision 3 with triggering evidence retained, explicit resolve to RESOLVED revision 4, and a second new run isolated by scope, incident ID, history and a 404 lookup of the first incident.
- Failure output includes expected and actual values without credentials; failed assertions exit nonzero.

Verified:

- Built `backend/cmd/local` to a temporary executable, supplied a fresh random runtime token through the process environment, and ran `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\Smoke.ps1` twice against loopback. Both runs passed; second scopes were `run-9bc84c77b2a2d85bc2eb3303d3ead8c8` and `run-f7c59659ebab44027be227cfbcfd49a8`.
- `go test ./...` passed for `cmd/cloud`, `internal/app`, `internal/domain`, `internal/dynamostore`, `internal/weather`, and `internal/workflow`.
- No cloud or external writes, no commits or pushes. Next: C3 release checks, then D8.

## 2026-12-17 C3 local release checks passed | D8 next

- Reviewed scripts/Smoke.ps1. Replaced the 750 ms duplicate delay with a fresh marker scope. The single local FIFO worker must finish the retry before processing the marker. This check is local only and assumes no SQS ordering. Added stale delivery after resolution, scope and source checks, redirect blocking, token redaction and PowerShell 7 timestamp and error handling.
- Built backend/bin/local.exe from cmd/local and ran it on loopback with a temporary token. From repository root, powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts/Smoke.ps1 passed twice consecutively against the same server with distinct runs. pwsh.exe passed once more. The marker adds one extra simulation scope per rehearsal.
- Backend go test -count=1 ./... passed. Go vet emitted no diagnostics. Frontend npm.cmd ci --no-audit, npm.cmd run lint, npm.cmd run typecheck and npm.cmd run build succeeded. Even with VITE_USE_FIXTURES=true the production output had one JS bundle, no fixture adapter markers and no fixture chunk. Chrome against that build on 127.0.0.1:5173 rejected a wrong token (401), completed replay, repeat, ACK, escalation, recovery, resolution, provider return and fresh run. Reviewed 1280x900 and 390x844 screenshots. No horizontal overflow at 390. After API shutdown and reload no demo readings appeared.
- No credentials found by a limited common-pattern scan of Git-visible untracked files. No commits yet. Repeat a full secret review before any publication. No deployment or cloud changes. C1 race detector limitation remains.
- D8 may draft local documentation and shot list. No AWS runtime evidence yet. Missing shots include the actual worker log and DynamoDB item for one matching event, duplicate redelivery with unchanged revision, and hosted HTTP behavior. Until approved and verified, show the local worker and history explicitly labelled local. Describe AWS as packaged and linted. Do not claim cloud execution, DLQ delivery, scheduled ingestion, hosted availability or AI-generated briefings. Capture provider freshness, simulation steps, ACK timeline, LOW current vs CRITICAL evidence, manual resolve and retained history. Hide credentials and account details. Final recording, public links, submission and cleanup remain pending.

## 2026-12-17 D8 submission draft prepared | AWS evidence still pending

Scope: `README.md`, `docs/ARCHITECTURE.md`, `docs/SUBMISSION.md`, `docs/RECORDING_STORYBOARD.md`, one stale documentation line in `backend/internal/weather/README.md`, and this log entry. No application code changed.

Implemented:

- `README.md`: audience, winter decision, local Windows setup, verified commands/results, verified-versus-pending table, packaged AWS path, simulator/provider labels, Open-Meteo attribution, limitations, cleanup and AI tool disclosure.
- `docs/ARCHITECTURE.md`: component diagram, local versus cloud wiring, HTTP surface, scopes, auth/CORS/limits, scoring table, replay steps, incident lifecycle, retry/idempotency flow, DynamoDB key layout, frontend structure and evidence boundary.
- `docs/SUBMISSION.md`: short first-person submission draft, limitations and AI disclosures (DeepSeek via OpenCode and OpenAI Codex), plus owner inputs still required before publication/submission.
- `docs/RECORDING_STORYBOARD.md`: 160-second shot list with local-only evidence labels, missing AWS shots called out explicitly, and conditional replacement rules if a later approved deployment is verified.
- Clearly separated local verification from packaged/linted AWS work. No public repository, video, hosted URL, deployment, real AWS runtime evidence, DLQ proof, schedule execution or static hosting claim was invented.

Verified during D8:

- Opening gate passed at `2026-12-17 16:12:57 UTC`; check-in present; origin matched. No commits existed; repo remains untracked.
- `backend`: `go build -o bin/local.exe ./cmd/local`, `go test -count=1 ./...` and `go vet ./...` passed.
- Local loopback: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\Smoke.ps1` passed twice consecutively against the same local server with a fresh random runtime token supplied in the process environment.
- `frontend`: `npm.cmd ci --no-audit`, `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` passed.
- Root: `powershell.exe -NoProfile -ExecutionPolicy Bypass -File scripts\Package.ps1` passed; `tar -tf` confirmed `bootstrap` in both `smoke.zip` and `cloud.zip`.
- All relative Markdown links in the four new documents exist. Public Open-Meteo links (`/`, `/en/licence`, `/en/terms`) returned HTTP 200 on HEAD.
- No cloud/external writes, deployments, commits, pushes or publishing. No token was printed. Next: owner review and any separately approved AWS verification; recording, public links, submission and cleanup remain owner actions.

## 2026-12-18 D8 review and pre-deployment checks

Corrected the demo order to OPEN 1, ACK 2, escalation 3, recovery 3, resolution 4. Match the second event to the UPDATED timeline entry, distinguish a repeated request from SQS redelivery, and return to provider only after showing resolved history. Updated masked local token entry, the frontend README, public read and protected write boundaries, AWS parameter mapping, provider fallback, costs and cleanup guidance.

Checked local Markdown links and anchors, six continuous shots totaling 160 seconds, both executable Linux ZIPs, and Sydney profile authentication. Rebuilt with scripts/Package.ps1 and passed sam validate -t infrastructure/cloud.yaml --lint --profile frostwatch --region ap-southeast-2. No cloud changes, deployment, publishing, commit or push.

Before deployment confirm operator approval and cost scope, HTTPS WebOrigin and hosting plan, private token hash, artifact storage and IAM permissions. Review the proposed change set before execution. Keep Scheduler disabled. Cloud runtime, hosted browser, AWS evidence, final recording and submission remain pending.

## 2026-12-18 Pre-deployment preparation only

Selected local production preview for the first rehearsal. The SAM WebOrigin parameter accepts one exact origin, including the dedicated loopback preview option. Remote API traffic remains HTTPS. Made per-function ZIP paths explicit. Schedule remains disabled. Added scripts/Preflight.ps1 for local operator setup and archive checks. SAM lint and Windows PowerShell preflight passed. Read-only checks covered account plan, budget, stack and bucket availability and a Sydney-context IAM simulation. No uploads, change sets, deployments or account changes. IAM simulation cannot establish live deployment success.

## 2026-12-18 Day 2 AWS deployment and live verification

- Owner approved Free plan deployment and a dedicated CloudFormation service role. Used ap-southeast-2. No plan change. Created a private S3 artifact bucket with all public access blocks enabled. Verified both parts and the completed encrypted ZIP against the local file before execution.
- The server-side transform rejected the forwarded session. Rendered SAM offline with the Windows SAM CLI Python runtime and scripts/RenderTemplate.py. Verified identical rendering and reviewed 20 additions. The first execution rolled back due to session errors. Verified cleanup and removed the empty helper preview. Retried with a stack-scoped service role. Corrected tagging access for the generated API and permissions for the exact schedule name. CloudFormation reported UPDATE_COMPLETE with all 20 resources created.
- Live HTTPS tests passed health, allowed preflight, blocked origin 403, unauthorized POST 401, queued replay, HIGH 50, duplicate at revision 1, ACK revision 2, CRITICAL 85 on the same incident at revision 3, stale resolution 409, recovery LOW 0 with evidence retained, resolution revision 4, late duplicate, three history rows and new run isolation. Manual provider ingestion returned 202 and populated all three provider zones.
- Chrome used a locally served production build against the Sydney API. Replay, ACK, escalation, recovery, resolve and provider return passed across 1280 and 390 px. Verified the local preview launcher separately. No public dashboard hosting.
- CloudWatch processor logs matched event prefix 7617c9513c with incident_updated then noop. DynamoDB consistent read matched its full ID and score 85. This proves duplicate submission handling. No forced SQS redelivery, DLQ failure or scheduled invocation. Scheduler inspected DISABLED. Approximate visible DLQ count was zero. No final cost claim because billing can lag.
- Keep the deployment role until stack teardown. The separate encrypted artifact bucket and role require separate cleanup. Remaining work includes a redacted recording, review of public files and links, submission and eventual authorized cleanup. No commits, pushes or publication.

## 2026-12-18 Dashboard features

Added interactive stop charts and chronological CSV, local what-if scoring with per-zone thresholds, shift handover with notes and text export, and same-tab replay resume. Only the run ID is cached for resume. No extra background polling or deployment changes. Live evaluation remains server-side.

Frontend npm.cmd test (4 tests), npm.cmd run lint and npm.cmd run build passed. Chrome against the local Go API exercised a new replay, acknowledgement, reload and resume, recovery and resolution, switching stops, mobile timestamps, report and CSV downloads, and isolation after returning to provider. The copy action used a clipboard stub. Refreshed the private production preview retaining its HTTPS API endpoint. No live AWS writes or hosted frontend deployment for this change.

## 2026-12-18 Weather overview and shuttle desk clarity

Added a token-free weather overview, six Indian city choices, four shared example trips, an illustrated road, metric comparisons and a playable timeline. City forecast independently fetches public Open-Meteo hourly estimates for the selected city. It sends no credentials. Illustrative trips stay outside the operator workflow. The Delhi desk now compares all three scores against the case threshold and distinguishes an improved reading from the active case.

Passed frontend lint, seven Node tests and production builds. Chrome checked 320 through 1280 px widths, real forecasts for Shimla and Delhi, a forced provider outage without example substitution, all six city choices, and the updated private preview with read-only AWS desk access. A separate local Go run via browser test routing passed acknowledgement, replay resume, recovery, resolution, trends and both downloads. No new deployment or AWS writes.

## 2026-12-18 India outdoor work planner

The default page now plans deliveries, field jobs and outdoor events using Open-Meteo current estimates and hourly forecasts. It searches the adapted GeoNames directory of 7,411 places and 6,304 regional variants, with India-filtered online search. It checks configurable limits across each whole job, compares four cities and finds shared starts. Saved jobs recheck while the planner is visible. Dispatch text, calendar exports, reported delays and booking-versus-outcome CSV are local. The original operator desk and winter examples remain separate.

Frontend lint, production builds and all 16 Node tests passed. Chrome verified current forecasts and a four-location comparison for Whitefield, Shimla, Chennai and Hyderabad, three regional-script searches, saving and rescheduling, calendar and clipboard exports, reload, forced outage, changed-forecast review and recovery, outcome logging and CSV export. Browser tests used an isolated temporary job for the changed forecast and ended-job checks. Checked horizontal fit at widths from 320 to 1366 pixels.

Updated the local production preview on port 5173 with the existing desk endpoint. No AWS changes, public deployment or paid purchases. Commercial data rights, shared accounts, server-side persistence and background alerts remain future work. See [the planner notes](INDIA_PLANNER.md).

## 2026-12-19 Vegetable nursery night watch

Replaced the default entry point with an overnight inspection and shelter workflow for young vegetable transplants. Research, sourcing, assumptions and pilot plan are in [NURSERY_PILOT.md](NURSERY_PILOT.md). The work planner remains at `/?view=planner`. No changes to the Delhi service, AWS resources or credentials.

Frontend lint, production builds and 26 Node tests passed. Ten nursery tests cover IST rollover, threshold semantics, invalid weather, partial shelter allocations, site isolation, multilingual messages, calendar output and reporting. Chrome verified real forecasts for Ludhiana and Indore, locally entered test inventory of 110 trays against 75 spaces, a low thermometer reading taking priority, 35-space shortfall, three languages with a clipboard stub, calendar and CSV downloads, reload, town isolation, archive, return to the work planner and recovery after forced network failure. Tested widths from 320 to 1366 pixels. A backdated test record in isolated browser storage exercised morning outcomes, including range checks and a zero count. Calendar file structure was checked, not delivery by a particular phone. Updated the local preview on 127.0.0.1:5173 retaining the configured desk endpoint. No public release.

## 2026-12-19 Agricultural transport and nursery handoff

Added a homepage switch and a direct pickup action from the nursery and its check log. The pickup desk matches the active batch to the morning inspection, subtracts held trays and tests vehicle capacity. It compares the expected visibility and fog code at pickup, an optional checkpoint and drop-off. A driver-reported local hold overrides favourable forecasts. The open-source Cedar engine evaluates whether the dispatcher may prepare a pickup sheet in the browser. See [workflow and evidence](AGRI_TRANSPORT.md). The Delhi stack is separate.

Frontend lint, production builds and 34 Node tests passed. The eight new tests include the actual Node Cedar engine. Chrome verified a live Ludhiana to Jalandhar forecast, clipboard output with a test clipboard and both industry switches. Controlled browser tests on the development server and local production preview exercised a night check, 08:00 inspection, 110 trays with 15 held and a 90-tray vehicle, 5 trays remaining, a foggy intermediate stop, over-capacity and all-held rejection, zero holds, a local hold surviving reload, forecast outage and 320–1366 pixel widths. The nursery handoff, CSV, calendar, switching towns and archiving were regression checked. Test inventory and altered weather were confined to isolated browser contexts.

Refreshed the local preview at 127.0.0.1:5173 while retaining the existing desk endpoint. No AWS resource changes, public publication or spending. The pickup rule is a local policy for a draft. No road safety guarantee, transactional reservation or multi-user authorization is provided.

## 2026-12-19 FrostWatch homepage and shared navigation

Added an overview at `/` with a three-step explanation of how a cold night at a nursery affects the morning pickup. Nursery, Transport and Check log share a location selector, browser history and the existing local records. The homepage shows the overnight low and estimated current visibility from the same Open-Meteo request. If visibility is missing or invalid the temperature forecast remains usable. The returning visitor summary distinguishes missing checks, pending inspections and confirmed trays.

The nursery and pickup scene is an AI-generated illustration made with OpenAI ImageGen and encoded as WebP. It does not depict the selected town or current weather. The process diagrams and logo are SVG. DM Sans and Newsreader are self-hosted with their SIL Open Font License files.

Frontend lint, TypeScript, production builds and all 35 Node tests passed. In Chrome the local production preview loaded live Ludhiana estimates. Checked homepage layout at widths from 320 to 2560 pixels, navigation, deep links, keyboard access, the town picker, weather failure and recovery. An isolated browser with a controlled clock and forecast recorded 55 trays, held 5 after inspection, verified 50 on the pickup sheet and blocked release after a local fog report. The preview on 127.0.0.1:5173 retains the separate desk configuration. No public release or AWS changes.

## 2026-12-19 Hosted operations dashboard

The root route now opens the Delhi incident workflow. Agriculture remains at /?view=agri alongside the planner and examples. Added severity distribution, ranked readings, time-based trends, incident filtering, scenario guidance and processing status. The backend contract is unchanged.

Published the production Vite assets to [Amplify Hosting](https://main.d3oypb9i069hxa.amplifyapp.com/) in Sydney. CloudFormation reused the existing template and protected operator parameter, changing WebOrigin to the Amplify origin. UPDATE_COMPLETE. API, Ingest and Processor Lambda configurations were active, DynamoDB on demand was active, SQS mapping enabled, both queues empty at inspection and the scheduler disabled. The Free account plan remained active.

Go tests and vet, 35 frontend tests, lint and production compilation passed. Chrome against the public URL verified provider ingestion, isolated replay, duplicate step, acknowledgement at 50, escalation to 85, recovery at 0 and manual resolution. Verified a separate recorded simulation in read-only mode, search, filters, history, all navigation tabs at 320–1440 px, agriculture, tool drawers and retry after an intercepted 503. See docs/screens.

Local development now needs the local Go API. No Bedrock integration, ingestion timestamp, worker-health endpoint, scheduled-run test, automatic redelivery test or DLQ fault injection. The recorded run is read-only in this UI. API writes still require operator authentication.

## 2026-12-19 Nursery-first public release

Replaced the two public experiences with a single daily plan, nursery, inspection and transport workflow. The browser build excludes the shuttle UI. Existing backend contracts remain for compatibility. The nursery image is illustrative. [Silver Fern](https://silverfern.com/solutions/liners/) and [PAT Horticulture](https://pat-horticulture.com/software/young-plants/) informed the single batch-to-dispatch record. Added an inspection ledger on the daily plan, persisted pickup hour, route visibility and a copyable rules-based shift brief.

The AWS Free plan was active with about USD 160 remaining. Bedrock reported NOT_AUTHORIZED for the Amazon Nova models tested and denied direct and regional inference. No plan upgrade or model subscription. Two CloudFormation updates rolled back, first for missing S3 read permission on the new package and then for the required fractional seconds in EndDate. Granted the existing deployment role read access to that specific artifact and corrected the timestamp. The final stack update completed. The existing timer now queues five nursery town forecasts each quarter hour through 14 June 2027 UTC.

Verified an automatic cycle at 20:47 IST through scheduler, worker logs and all five API responses with 96 hourly points per location. Amplify release 3 succeeded. The hosted daily plan displayed the scheduled timestamp, Shimla loaded directly and the selected pickup hour persisted into Transport. Chrome checked all tabs at 320–1440 pixels. With a controlled clock and weather in an isolated browser, 55 trays with five held produced a 50-tray draft. Pending inspection and local fog both blocked release. Shift brief copy used a test clipboard. Go tests and vet, frontend lint, production build and 36 Node tests passed. No cross-device inventory sync or background notifications.
