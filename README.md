# FrostWatch

[Open the daily plan](https://main.d3oypb9i069hxa.amplifyapp.com/) · [Three-minute walkthrough](docs/RECORDING_STORYBOARD.md) · [How the system works](docs/ARCHITECTURE.md)

FrostWatch helps vegetable nurseries in India decide which seedling trays to check before a cold night and how many to send with the morning truck. A carrier can compare fog and visibility along the route before drafting a pickup sheet.

![Daily nursery forecast and pickup times](docs/screens/daily.png)

## Follow a batch

1. Choose a town. The daily plan shows the first cold check, overnight low and visibility by pickup hour. Choose a drop-off to include the forecast at arrival.
2. Add a real batch under **Nursery**. Set the crop, number of trays, available shelter and preparation time. Check conditions at tray height and record actual shelter. The crew handoff supports English, Hindi and Punjabi.
3. After 08:00 IST, record the number held under **Inspections**. For example, holding five of 55 trays releases 50. A missing inspection leaves the batch unconfirmed.
4. In **Transport**, choose the same batch, set the vehicle capacity and compare departure times. The saved destination and hour carry through from the daily plan. Cedar checks the draft against the release count, capacity, missing estimates, fog codes, low visibility and local holds.
5. Copy the shift brief for the team. Separately, a pickup sheet requires the dispatch checks to pass. No messages are sent automatically.

[See the nursery](docs/screens/nursery.png) · [See transport](docs/screens/transport.png) · [Nursery research](docs/NURSERY_PILOT.md) · [Pickup research](docs/AGRI_TRANSPORT.md)

## Weather and data

EventBridge Scheduler runs every 15 minutes for Ludhiana, Jalandhar, Phagwara, Chandigarh and Amritsar. A Go Lambda queues five fixed town jobs. Workers fetch four days of Open-Meteo estimates and replace a single DynamoDB snapshot per town. API Gateway serves the latest snapshots. The site refreshes while visible and switches to direct weather requests for other towns or when scheduled data is unavailable. Missing forecasts are shown explicitly.

The shift brief uses recorded inputs and deterministic checks. Amazon Bedrock denied inference on the current account. No AI service generates the brief. Weather estimates and crop thresholds support review only. Verify actual conditions and local advisories before acting.

Batches, inspections and saved route settings are local to the browser and origin. Use one browser and tab for the handoff. Clearing site data removes the records. There is no cross-device sync, transactional stock reservation or background notification delivery.

## Local development

Use Node 24 or later with npm. From the repository root in PowerShell run

```powershell
Set-Location frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1 --port 5173
```

Open [the local site](http://127.0.0.1:5173/). Leave VITE_API_BASE_URL unset to use direct weather. Internet access is required. The hosted API accepts the Amplify origin. Run npm.cmd test, npm.cmd run lint and npm.cmd run build. For the AWS worker use Go 1.25 and run go test ./... and go vet ./... from backend.

## Release and limits

See [architecture and release notes](docs/ARCHITECTURE.md) and [verification log](docs/BUILD_LOG.md). The active schedule has an end date before the current Free plan expires. Check the account and remaining credit before extending it.

Weather by [Open-Meteo](https://open-meteo.com/) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). This pilot uses the [noncommercial API](https://open-meteo.com/en/pricing). Review terms before commercial use. Place data adapted from [GeoNames](https://www.geonames.org/). DM Sans, Newsreader and Cedar notices ship with the build. The nursery scene is an AI-generated illustration. DeepSeek and OpenAI Codex assisted with software development, review and testing.
