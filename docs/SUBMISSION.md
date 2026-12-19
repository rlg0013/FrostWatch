# FrostWatch submission draft

Draft for owner review. On 18 December 2026 the Go backend was deployed to AWS Sydney and verified from a locally served production dashboard. The scheduler remained disabled. On 19 December the [Amplify dashboard](https://main.d3oypb9i069hxa.amplifyapp.com/) passed hosted replay and operator verification.

## Short writeup

**Problem.** At 7 AM a campus shuttle coordinator has a short list of stops to check before dispatch. Winter fog can cut visibility quickly, and the coordinator needs one clear answer first: which stop should someone verify, why, and has anyone taken responsibility? FrostWatch is a single-desk tool for that decision, using three fictional stops around Delhi with illustrative thresholds and a fixed fog scenario.

**What I built.** FrostWatch is a React + TypeScript dashboard backed by a Go API. It ranks North Gate, Lake Road, and Main Depot by a transparent risk score, shows visibility, temperature, wind, source, and freshness, and keeps an incident case with a timeline. The simulation runs three controlled fog steps: North Gate opens at HIGH 50, escalates to CRITICAL 85 on the same case while acknowledgement is preserved, then recovers to LOW 0 without closing the case. An operator explicitly acknowledges and resolves the case, and stale revisions are rejected with a 409 so the UI refreshes instead of overwriting newer work. Provider mode uses Open-Meteo forecasts as model estimates; simulation and provider scopes never mix. The dashboard shows current conditions beside the last triggering evidence, which matters when the zone has recovered but the case still needs a human decision.

The local path is verified: Go tests, provider-adapter tests, DynamoDB adapter tests with fakes, a production frontend build with no fixture fallback, and a Windows PowerShell smoke test run twice against the loopback API. The smoke test checks duplicate replay, acknowledgement, escalation, stale revision rejection, recovery without closure, resolution, and isolation of a second run.

**AWS role.** I deployed the Go API behind API Gateway in Sydney. Replay and manual weather ingestion enqueue readings in SQS. A Lambda processor evaluates them and uses conditional DynamoDB transactions to persist observations and update cases. CloudWatch recorded `incident_updated` and then `noop` for event prefix `7617c9513c`. A consistent DynamoDB read matched the full event ID and score 85. The second submission was deliberate. Autonomous SQS redelivery and dead-letter handling remain untested.

**Limitations.** This is an illustrative dispatch aid. Provider readings are model estimates. The hosted UI uses the deployed backend. The scheduled ingest function remains disabled and the local race detector was unavailable.

**AI tool disclosure.** I used DeepSeek through OpenCode and OpenAI Codex for implementation, review, tests and documentation. Codex also performed the approved AWS deployment and live verification. Incident briefings use deterministic rules.

## Owner inputs still needed before submission

- Review the writeup and README for first-person accuracy and any facts not personally verified.
- Record a redacted CloudWatch and DynamoDB comparison. Identify the UI as locally served and the API as deployed.
- Decide whether to enable/verify the schedule; the template leaves it disabled. Do not enable it just for a demo without checking cost, permissions, and provider terms.
- Record and upload the video under three minutes, verify playback signed out, and add the verified video URL only if the event form requires it.
- Publish the repository only after a full secret/history review. Add the public repository URL only after verifying it signed out.
- Submit through the event form, save the confirmation, check the official deadline, and complete post-submission cleanup/billing checks if any cloud resources were created.

## Evidence to keep with the submission

- Local verification commands and results: [BUILD_LOG.md](BUILD_LOG.md).
- Architecture and event/retry flow: [ARCHITECTURE.md](ARCHITECTURE.md).
- Video shot plan and current evidence limits: [RECORDING_STORYBOARD.md](RECORDING_STORYBOARD.md).
- Local setup, attribution, limitations, and cleanup: [../README.md](../README.md).
