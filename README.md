# FrostWatch

### Know which seedlings need attention tonight. Know what the truck can carry tomorrow.

[Live app](https://main.d3oypb9i069hxa.amplifyapp.com/) · [Demo script](docs/RECORDING_STORYBOARD.md) · [Architecture](docs/ARCHITECTURE.md) · [Submission write-up](docs/SUBMISSION.md)

![Daily nursery and pickup plan](docs/screens/daily.png)

## Why it exists

A cold night can leave a vegetable nursery with fewer healthy trays than its morning pickup order assumes. Fog can also disrupt the planned journey. FrostWatch connects weather, actual nursery inspections and the number of trays the truck can collect.

## From nursery to truck

1. **Prepare.** Choose an Indian town and crop. Review the overnight low, crop review point and suggested check time. Add a batch with its tray count, shelter capacity and preparation time.
2. **Inspect.** Record how many trays are held back after the night. Holding five of 55 leaves 50 available. Uninspected batches remain unconfirmed.
3. **Dispatch.** Choose a destination and pickup hour. Compare visibility at the nursery and arrival, then enter the confirmed count and vehicle capacity. Cedar checks the draft before the pickup sheet becomes available.

The shift brief summarizes the work. Crew handoffs support English, Hindi and Punjabi. Drivers receive a copyable pickup sheet after the checks pass. Nothing is sent automatically.

![Nursery batch planning](docs/screens/nursery.png)

![Transport and pickup checks](docs/screens/transport.png)

| Question | FrostWatch response |
| --- | --- |
| Which trays need attention? | Shows the forecast beside crop review points and preparation time. |
| How many trays are ready? | Uses the recorded inspection count and leaves uninspected batches pending. |
| Can the truck take this load? | Checks supplier release, vehicle capacity and forecast visibility. |
| What does the driver need? | Generates a copyable pickup sheet when checks pass. |

## How AWS fits

```mermaid
flowchart LR
  S[EventBridge Scheduler] --> I[Go ingestion Lambda]
  I --> Q[SQS jobs]
  Q --> W[Go worker Lambda]
  W --> O[Open-Meteo]
  W --> D[(DynamoDB snapshots)]
  D --> A[Go API Lambda and API Gateway]
  A --> F[React on AWS Amplify]
  F --> B[Browser nursery records]
  B --> C[Cedar pickup checks]
```

Five pickup towns receive scheduled weather every 15 minutes, including Ludhiana and Jalandhar. Other Indian locations use direct Open-Meteo requests. The site refreshes while visible and shows missing forecasts explicitly. Read the [architecture notes](docs/ARCHITECTURE.md) for details.

## Try it

Open the [live app](https://main.d3oypb9i069hxa.amplifyapp.com/) and follow the [three-minute demo](docs/RECORDING_STORYBOARD.md). It uses clearly labelled example counts. Requesting 51 trays from a supplier who released only 50 is blocked. Current weather can trigger additional holds.

## Run locally

Node.js 24 or later, npm, Go 1.25 and internet access are needed.

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173
```

Open [localhost:5173](http://127.0.0.1:5173/). Leave `VITE_API_BASE_URL` unset for direct weather requests. Run the checks with:

```powershell
Set-Location frontend
npm.cmd test
npm.cmd run lint
npm.cmd run build
Set-Location ../backend
go test ./...
go vet ./...
```

Research and verification appear in the [nursery pilot](docs/NURSERY_PILOT.md), [transport research](docs/AGRI_TRANSPORT.md) and [build log](docs/BUILD_LOG.md).

## Pilot limits and credits

Nursery records, inspections and saved route settings stay in one browser. Clearing site data removes them. There is no account sync, stock reservation or automatic notification delivery. The shift brief uses deterministic rules because Amazon Bedrock inference was unavailable on this account. This is a noncommercial pilot. Weather estimates and crop thresholds support review. Check actual conditions at tray height and local road advisories before acting.

Weather comes from [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) through its [noncommercial API](https://open-meteo.com/en/pricing). Places are adapted from [GeoNames](https://www.geonames.org/). The build includes DM Sans, Newsreader and Cedar notices. The nursery scene is AI-generated. DeepSeek via OpenCode and OpenAI Codex assisted development, review and testing.
