# Nursery and transport architecture

```mermaid
flowchart LR
  E[EventBridge every 15 min] --> I[Go Ingest Lambda]
  I --> Q[SQS town jobs]
  Q --> P[Go Processor Lambda]
  Q -. failures .-> L[Dead letter queue]
  P --> M[Open-Meteo]
  P --> D[(DynamoDB)]
  F[React on Amplify] --> G[HTTP API Gateway]
  G --> A[Go API Lambda]
  A --> D
  F -->|Other towns or unavailable cache| M
  F --> B[Browser batch records]
  B --> C[Cedar draft checks]
```

## Weather path

Scheduler fires at minutes 02, 17, 32 and 47 UTC. The ingest function publishes one job per fixed town ID. Only the five allowlisted locations can be requested by the worker. Their coordinates match the local India directory. Each job uses a bounded HTTPS request for current air temperature and visibility and 96 hourly points of temperature, visibility and weather code. The processor checks timestamp, offset, arrays, units and size. It conditionally replaces FARM#town / LATEST only for a newer sample or a later check of the same sample.

GET /nursery/weather/{placeId} returns data.placeId, data.checked in epoch milliseconds and data.forecast with original Unix seconds. The API rejects cache entries over 30 minutes old. The browser validates weather again before use. Each view refreshes while visible, retries missing data and refreshes on returning to the tab. No customer inventory or driver information is used by the scheduled job.

## Release

The existing frostwatch-demo CloudFormation stack and Amplify main branch run in ap-southeast-2. The Go deployment reuses the original queue, table, API and roles. Earlier experimental endpoints remain for compatibility. The public web bundle has no operator login or unrelated dashboard.

1. Check plan status, budget, region, artifact bucket and stack parameters. Keep the scheduler end date within the active plan. The current cutoff is 14 June 2027 at 00:00 UTC. Stop sooner if the pilot ends.
2. Run scripts/Package.ps1. Upload backend/dist/cloud.zip under cloud-<first 12 uppercase SHA256 hex digits>.zip in the private artifact bucket. Grant the deployment role read access to that object only. Keep the previous artifact available for rollback.
3. Use the SAM CLI Python runtime with scripts/RenderTemplate.py, the artifact S3 URI and an output JSON path. Review a change set against the existing stack using the previous protected OperatorTokenHash and the exact HTTPS WebOrigin. Confirm Lambda updates, schedule target and end date. Inspect the queue, worker logs and all five weather endpoints.
4. Build frontend with VITE_API_BASE_URL set to the public API endpoint. Zip only the contents of dist at the archive root. Create an Amplify manual deployment, upload the archive to the temporary signed URL and start deployment. Check job status, loaded bundle, scheduled timestamp, route and mobile workflow in a fresh browser. Never record the signed URL or private credentials.
5. To pause automatic work, disable IngestTimer through the stack. Monitor SQS, Lambda, DynamoDB, API Gateway and Amplify usage. The browser can still request forecasts directly when the cache ages out.

## Record boundaries

A night ends at 08:00 IST. Pickup dates advance at 16:00. A matching inspection requires the same town, batch, night, crop and tray quantity. The shift brief is a summary. The separate pickup sheet uses local Cedar rules. A local fog hold overrides forecasts for that town and collection day. See [the dispatch model](AGRI_TRANSPORT.md).
