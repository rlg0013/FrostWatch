# FrostWatch architecture

## Nursery and transport

The homepage has two linked browser workflows. The [nursery](NURSERY_PILOT.md) stores batches, overnight checks and inspection outcomes locally. The [transport desk](AGRI_TRANSPORT.md) reads the matching inspection, calls Open-Meteo for the selected locations and evaluates pickup-sheet requests locally with the open-source AWS Cedar engine. The customer data and policies in these views are separate from the deployed shuttle API.

## Delhi shuttle service

On 18 December 2026 the Go backend was deployed to AWS Sydney and verified from a locally served production dashboard. The scheduler remained disabled. On 19 December the [Amplify dashboard](https://main.d3oypb9i069hxa.amplifyapp.com/) passed hosted replay and operator verification.

## Design boundaries

- One coordinator, one campus shuttle desk, three fictional stops (`north`, `lake`, `depot`) with illustrative coordinates around Delhi.
- Two data modes that never mix: `provider` and simulation scopes matching `run-[a-f0-9]{32}`. Scope is part of every state key and every incident lookup.
- Times are stored and returned as UTC RFC3339 seconds and displayed in IST with an explicit zone label. The simulation clock is separate from provider wall-clock freshness.
- Risk scoring is a transparent demo heuristic, version `v1`, not a safety model. Incident briefings are deterministic text built from measured factors; there is no AI or Bedrock briefing in this build.
- Local runtime is loopback only. The cloud HTTP API exposes public reads and bearer-protected writes. Its browser origin check is separate from authentication. The dashboard needs no AWS credentials.

## Component flow

```mermaid
flowchart LR
    UI["React + TypeScript dashboard"] -->|"HTTP JSON; Bearer on POST/PATCH"| API["Go HTTP API"]
    Smoke["scripts/Smoke.ps1"] -->|"loopback Invoke-RestMethod"| API
    API -->|"reads; guarded PATCH"| Store[("Store")]
    API -->|"fog replay"| Queue["Local channel or SQS"]
    API -->|"manual refresh"| Ingest["Shared ingestion"]
    Timer["AWS Scheduler (disabled)"] -->|"ingest Lambda"| Ingest
    Weather["Open-Meteo provider"] -->|"provider estimate"| Ingest
    Ingest -->|"validated observations"| Queue
    Queue -->|"batch or single message"| Worker["Worker / Processor"]
    Worker --> Eval["domain.Evaluate"]
    Eval --> Rules["workflow.ApplyEvaluation"]
    Rules --> Store
```

### Runtime wiring

| Concern | Local runtime | Deployed backend |
| --- | --- | --- |
| Entrypoint | `backend/cmd/local` | `backend/cmd/cloud` with `MODE=api`, `ingest`, or `processor` |
| API bind / ingress | `127.0.0.1:8080` | Lambda behind HTTP API v2 (`httpadapter`) |
| Protected writes | Raw `FROSTWATCH_TOKEN` in process environment, constant-time compare | `TOKEN_HASH` SHA-256 hex from `OperatorTokenHash` `NoEcho` parameter, constant-time compare |
| Store | `app.Memory`, mutex-protected snapshots | `dynamostore.Store`, DynamoDB transactions |
| Queue | Go channel, capacity 32 batches, one FIFO goroutine | SQS `Readings` queue; batch size 1 at processor; DLQ after 3 receives |
| Provider | Open-Meteo request through `weather.Client` | Same adapter inside Ingest Lambda |
| Frontend data | Live adapter to loopback by default; fixtures require dev + explicit flag | No static hosting resource is defined in the current template; no hosted browser has been verified |

Inspection entrypoints: `backend/cmd/local/main.go`, `backend/cmd/cloud/main.go`, `backend/internal/app/http.go`, `backend/internal/app/worker.go`, `backend/internal/app/ingest.go`, and `backend/internal/app/store.go`.

## HTTP surface

Application responses use JSON except for the empty OPTIONS response. Success reads return `{"data": ...}`; errors return `{"error":{"code","message"}}`. Lists are arrays. Reads default to the `provider` scope when `?scope=` is absent; simulation reads and PATCH pass `?scope=run-...`.

| Method and path | Purpose | Notes |
| --- | --- | --- |
| `GET /health` | Liveness | `{"data":{"ok":true}}` |
| `GET /zones`, `GET /zones/{id}` | Three ranked zone rows or one zone | Includes latest evaluated observation or `null` |
| `GET /observations/{zoneId}` | Newest 20 evaluations | Newest first |
| `GET /incidents`, `GET /incidents/{id}` | Active-first incident feed or one case, up to 20 | Active first, then resolved, newest `updatedAt`, tie-break `incidentId` |
| `PATCH /incidents/{id}` | `{status,revision}` transition | Requires bearer; stale or illegal transition returns `409` |
| `POST /ingestion/run` | Fetch and queue three provider estimates | Requires bearer; `202` with `{scope:"provider",accepted:3}` means queued only |
| `POST /scenarios/fog/replay` | Start or advance simulation | Requires bearer; `{step:1}` starts a new `run-` scope; later steps send `{step,scope}` |

GET reads are public. POST and PATCH require `Authorization: Bearer ...`. Browser preflight OPTIONS requires no token. Replay and PATCH decode up to 4 KiB of JSON and reject unknown fields. A `202` response never means the observation has already been persisted; clients poll all three zone latest timestamps every 2 seconds for up to 20 seconds.

### Scopes and validation

- `provider` is the only non-run scope. Simulation scopes are server-generated as `run-` plus 16 random bytes in lowercase hexadecimal.
- A step 1 start creates a new scope. Supplying an existing scope to step 1 is allowed only after at least one reading exists in that scope, which supports a retry without inventing a new run.
- Steps 2 and 3 require all three zones to have a latest reading at or after the previous scenario time; otherwise the replay returns `409`.
- Repeating a step reuses the same stable event IDs. That makes redelivery a no-op rather than double-counting history or incidents.

### CORS, auth, and limits

- Local mode accepts browser origins `http://localhost:5173` and `http://127.0.0.1:5173`; the cloud API accepts only the configured `WebOrigin`. Choose either a hosted HTTPS origin or the single local preview origin `http://127.0.0.1:5173`. Other origins receive `403`. `OPTIONS` returns `204` with the allowed headers and methods.
- Compare bearer values with constant-time comparison. The raw token is never supplied to SAM or Vite; hosted configuration contains only `OperatorTokenHash`.
- Local HTTP server timeouts are 5 s read and 16 s write. Provider ingestion uses a shared 11 s deadline across the three sites; the weather request has an 8 s timeout and a 64 KiB response cap.
- Frontend remote API URLs are restricted to HTTPS, redirects are rejected, and the runtime token exists only in memory. The local API is loopback HTTP for development.

## Data model and scoring

`backend/internal/domain/records.go` defines the JSON records. `Zone` contains `zoneId`, `name`, `latitude`, `longitude`, `thresholds`, and `latest` (nullable). `Observation` contains `eventId`, `zoneId`, `observedAt`, `visibilityMeters`, `temperatureCelsius`, `windSpeedKmh`, `source`, and `scope`. Evaluation adds `riskScore`, `severity`, `factors`, `evaluatedAt`, and `rulesVersion`.

Validation rejects missing fields, non-finite numbers, negative wind or visibility, unknown zones, invalid timestamps, invalid scope/source combinations, and event IDs that do not match the stable hash. Numeric zero is preserved with nullable pointers.

Stable event ID:

```text
eventId = SHA256(scope + "|" + zoneId + "|" + observedAt)
```

The hash is lowercase hexadecimal. Only one reading per timestamp per zone is accepted.

### Risk rules

| Factor | Condition | Points | Default threshold |
| --- | --- | --- | --- |
| Visibility | Strictly below severe | +50 | 500 m |
| Visibility | Below reduced but not severe | +30 | 1000 m |
| Temperature | Strictly below cold | +20 | 3 C |
| Wind | Strictly above strong | +15 | 40 km/h |

Points are clamped to 0-100. Factors are emitted in visibility, temperature, wind order with measured value, threshold, unit, and points. Severity cutoffs: `LOW` 0-24, `MODERATE` 25-49, `HIGH` 50-74, `CRITICAL` 75+.

### Fog replay

`backend/internal/workflow/scenario.go` generates three observations per step at fixed simulated times. All three zones share the step:

| Step | Scenario time | North Gate | Score/severity | Lake Road | Main Depot |
| --- | --- | --- | --- | --- | --- |
| 1 | `2026-12-17T01:30:00Z` | 420 m, 5 C, 12 km/h | 50 HIGH | 800 m, 6 C, 10 km/h -> 30 MODERATE | 1500 m, 6 C, 10 km/h -> 0 LOW |
| 2 | `2026-12-17T01:35:00Z` | 180 m, 1 C, 45 km/h | 85 CRITICAL | unchanged | unchanged |
| 3 | `2026-12-17T01:40:00Z` | 1400 m, 6 C, 10 km/h | 0 LOW | unchanged | unchanged |

### Incident state rules

The pure workflow functions are `ApplyEvaluation` and `TransitionIncident` in `backend/internal/workflow/workflow.go`.

- Score below 50 updates zone state only. A score of 50 or above opens an `OPEN` incident if no active incident exists; `incidentId` is the opening event ID.
- A newer qualifying reading on an active incident updates evidence, briefing, timeline, and revision while preserving `ACKNOWLEDGED`.
- A duplicate event ID is a no-op, including after resolution. A not-newer observation is also a no-op.
- Lower readings update zone state only; they do not close or resolve a case. The case retains the triggering evidence while the zone's current conditions may differ.
- Manual transitions are `OPEN -> ACKNOWLEDGED` and `ACKNOWLEDGED -> RESOLVED` only, requiring the expected revision. Invalid or stale transitions return `409`.
- Resolution clears the active pointer. A later newer qualifying reading can open a new case with a new incident ID; the old case is retained in history and is never reopened.
- Briefings are plain deterministic text from the triggering evaluation; there are no automated recommendations and no AI generation.

## Retry, idempotency, and concurrency

The pipeline is designed so redelivery is safe and state updates do not overwrite newer work:

1. **Producer validation:** provider ingestion fetches all three sites concurrently inside one deadline, validates every observation, and publishes only if all three succeed. A failure returns `503` and publishes nothing.
2. **Queue acceptance:** a `202` only confirms the batch was accepted for processing. Local `Queue.Enqueue` fails fast with `503` when its 32-slot buffer is full. Cloud `publisher.Enqueue` uses SQS `SendMessageBatch`; any failed entry returns `ErrBusy` and the API reports `503`, while successful entries from the same batch may still arrive later.
3. **Processor idempotency:** the processor validates each observation and calls `app.Process`. `workflow.ApplyEvaluation` treats an identical event ID or a not-newer timestamp as a no-op. Cloud processing uses one message per invocation, returning an error for invalid or failed persistence so SQS retries; after three receives the message moves to the DLQ.
4. **Atomic persistence:** the local store guards `Apply` and `Transition` with a mutex. The DynamoDB adapter reads scope/zone state, computes the pure workflow result, and writes a transaction that is conditional on the state and incident versions it read. On a retryable transaction conflict it rereads and retries within a bounded attempt budget. Queries use consistent reads and pagination where needed. Duplicate delivery and simultaneous updates therefore converge to one observation and one active case, according to adapter tests.
5. **Manual actions:** `PATCH` carries the expected revision. The memory store holds a mutex while checking the active case and incident revision. DynamoDB conditions its transaction on both state and incident revisions. A stale action returns `409` and the frontend refetches.

### Cloud template wiring

`infrastructure/cloud.yaml` defines the integration stack with Sydney as the workload region:

- HTTP API v2 default throttling (burst 10, rate 5) and a stricter refresh route (burst 1, rate 0.01).
- API Lambda with reads, protected PATCH, replay, and manual provider refresh through `app.Ingest`; it sends to SQS for queued work.
- Ingest Lambda for a 30-minute Scheduler rule. The Scheduler rule is `State: DISABLED` and was not enabled; Ingest Lambda shares `app.Ingest` with the manual refresh path.
- SQS `Readings` queue with `VisibilityTimeout: 90`, server-side encryption, and redrive to `DeadLetters` at `maxReceiveCount: 3`.
- Processor Lambda with SQS batch size 1 and maximum concurrency 3, reading the table and enforcing the same workflow.
- DynamoDB on-demand table, resource-scoped IAM policies pending live verification, and log groups retained for three days.
- `WebOrigin` (HTTPS or exact loopback preview) and `OperatorTokenHash` (`NoEcho`, 64 lowercase hex characters) parameters.

`infrastructure/template.yaml` is a separate smoke-only direct Lambda stack for packaging checks. It is not the product API.

## Storage layout

The local `app.Memory` store keys state by `(scope, zone)` and cases by `(scope, incidentId)`, retains history and returns the newest 20 observations per zone, and sorts incident feeds active-first. It is intentionally ephemeral and resets on restart.

The DynamoDB adapter in `backend/internal/dynamostore/store.go` uses one table:

| Item | Partition key `PK` | Sort key `SK` |
| --- | --- | --- |
| Zone state | `scope#zone` | `STATE` |
| Evaluation history | `scope#zone` | `OBS#timestamp#eventId` |
| Incident | `scope#zone` | `INC#incidentId` |

`STATE` tracks revision, latest evaluation, and active incident pointer. Reads merge three zone partitions; history queries are newest-first and capped at 20; incident queries merge and sort active-first, then recent resolved. The adapter does not scan and does not call real AWS in tests.

## Frontend architecture

The default overview illustrates trips with a browser-only timeline. The city selector chooses a preset coordinate and the example selector chooses an independent weather pattern. Only City forecast fetches public estimates. The client validates UTC timestamps, units, hourly continuity and numeric inputs before showing the current hour and six future hours. Switching modes clears the previous source. The guide never sends observations to the queue. The separate shuttle desk remains scoped to the three Delhi demo stops.

`frontend/` is React + TypeScript + Vite with plain CSS and system fonts. `src/api.ts` unwraps `{data}` envelopes, maps errors to a typed `ApiError` with 401/409 context, adds scope only for non-provider scopes, uses an abort signal/sequence guard to ignore stale responses, and sends bearer tokens only on writes. `src/fixtures.ts` is dynamically imported only when `import.meta.env.DEV && VITE_USE_FIXTURES === 'true'`; production creation uses only the live adapter. The release check confirmed the production build did not emit fixture adapter markers or a fixture chunk even with the environment flag set.

`src/App.tsx` owns scope, replay step, token-memory state, 2-second polling (up to 20 seconds), conflict refresh, and focus feedback. `src/components/Drawer.tsx`, `ZoneDrawer.tsx`, and `IncidentDrawer.tsx` implement traps, Escape/backdrop close, focus restore, thresholds/history, evidence versus current conditions, timeline, and actions. IST formatting is explicit; stale wall-clock age is marked separately from the simulated scenario time.

## Security and privacy

- No credentials, tokens, account identifiers, or browser sessions are committed. The local token is supplied through the process environment and entered at runtime; the hosted path stores only its SHA-256 hash in a `NoEcho` parameter.
- The frontend calls the HTTP API without AWS credentials. The operator desk uses a single allowed origin in hosted mode. The separate city forecast view requests public hourly data directly from Open-Meteo without credentials or referrer.
- Request validation, body limits, server timeouts, weather response cap, redirect rejection for remote APIs, and bounded queues limit accidental abuse and slow failures.
- Structured logs include `scope`, `eventId`, and outcome; they must not include tokens. The build log records that no token was printed in local checks, and a limited common-pattern scan of Git-visible files found no credentials. Repeat a full secret review before any public release.

## Verified status and evidence boundary

**Verified locally:** Go unit/HTTP/adapter tests, provider validation with sanitized shapes, local browser workflow checks at 1280x900 and 390x844, production build without fixture fallback, `scripts/Smoke.ps1` twice consecutively against loopback, `Package.ps1` Linux zips, and local release checks. Details and exact commands are in [BUILD_LOG.md](BUILD_LOG.md).

**Verified on AWS.** CloudWatch recorded `incident_updated` and then `noop` for event prefix `7617c9513c`. A consistent DynamoDB read matched the full event ID and score 85. The second submission was deliberate. Autonomous SQS redelivery and dead-letter handling remain untested.

Hosted verification on 19 December covered the public dashboard and API. Scheduled invocation remains disabled. See [recording plan](RECORDING_STORYBOARD.md).

## Attribution and limitations

- Open-Meteo data is a model estimate, not a physical station measurement, and is fetched under the free non-commercial API terms checked 2026-12-17 ([Open-Meteo](https://open-meteo.com/), [CC BY 4.0](https://open-meteo.com/en/licence), [terms](https://open-meteo.com/en/terms)). See [the weather adapter README](../backend/internal/weather/README.md).
- The three stops, coordinates, thresholds, and fog scenario are illustrative and fictional. No real operator adoption, safety outcome, or disruption prediction is claimed.
- The local store resets on restart. No caching or retry is implemented inside the weather adapter; callers own scheduling and retry. The race detector could not run with the available 32-bit MinGW toolchain. Fake AWS adapter tests cannot prove real DynamoDB/SQS semantics.
- Incident briefings are deterministic; no optional AI briefing or Bedrock integration is implemented.
