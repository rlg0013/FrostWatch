# FrostWatch weather provider adapter

This package turns an Open-Meteo forecast response into a `domain.Observation` for one FrostWatch demo zone. It is independent of the fog replay simulator and does not write to any store.

## Attribution and terms

- Weather data source: [Open-Meteo.com](https://open-meteo.com/). Free API data is provided under the [CC BY 4.0 licence](https://open-meteo.com/en/licence) for non-commercial use.
- Terms checked 2026-12-17 at [open-meteo.com/en/terms](https://open-meteo.com/en/terms): free API is limited to less than 10,000 calls/day, 5,000/hour and 600/minute, and may not be used commercially without a subscription. Keep attribution visible in the product and keep the ingestion schedule disabled or low-frequency in demos.
- Open-Meteo forecasts are model output, not measurements from a physical station. Every provider reading, including a current reading, is a model estimate and is labelled `Provider estimate` in the dashboard.

## Request contract

- One zone per `Fetch` call: `GET /v1/forecast` with the zone's demo coordinates.
- Explicitly requested fields: `current=temperature_2m,visibility,wind_speed_10m` and the same three fields in `hourly`.
- Explicit units and time mode: `temperature_unit=celsius`, `wind_speed_unit=kmh`, `timeformat=iso8601`, `timezone=UTC`, `forecast_days=2`, `past_days=1`.
- An injected `HTTPDoer` performs the request. Timeout defaults to 8 seconds (including response body read) and the response is capped at 64 KiB; both are configurable on `Client` for tests or callers.
- Only HTTP 200 is accepted. Redirects are whatever the injected client does; the adapter neither adds credentials nor retries.

## Response verification and mapping

- Required response units are verified exactly before mapping: `temperature_2m` = `°C`, `visibility` = `m`, `wind_speed_10m` = `km/h`.
- `utc_offset_seconds` must be present and zero. The live API normalizes `timezone=UTC` to `timezone: "GMT"` with offset `0` and emits timestamps such as `2026-12-17T15:15` without a `Z` suffix; the adapter treats those timestamps as UTC, converts them to canonical RFC3339 seconds (`2026-12-17T15:15:00Z`) and uses that canonical time for the stable event ID.
- Numeric zero is preserved: temperature, visibility and wind values are decoded as nullable pointers, so `0` is a real reading while `null` or a missing field is unavailable.
- If the current timestamp is in the future or any current value is unavailable (`current` absent, or any of the three fields null/missing), the adapter selects one complete hourly row at or before the injected `Now` time, preferring the latest such hour. All three values come from that same hour, its valid time becomes `observedAt`, and no future hour is used. If no complete hourly row at or before now exists, `Fetch` fails rather than inventing a reading.
- Every returned observation uses `source: "provider"` and `scope: "provider"`. The returned observation is validated with `domain.ValidateObservation` before leaving `Fetch`.
- Negative visibility or wind, malformed timestamps, wrong/missing units, malformed JSON, response overflow, upstream errors and non-200 responses return an error with an empty observation. Sentinel errors are exported for callers.

## Live access status

- Documentation and terms were accessed 2026-12-17.
- A single public read-only live request to `api.open-meteo.com` on 2026-12-17 returned HTTP 200 and the expected `current`, `current_units`, `hourly`, `hourly_units`, `utc_offset_seconds` field shape. Field names and units above follow that observed response and the current API docs.
- Local provider ingestion was wired through the loopback API and verified during local integration. Deployed AWS/Lambda ingestion remains unverified.

## Sanitized sample

`testdata/sample_response.json` is a sanitized shape excerpt based on the live response with rounded illustrative values. It is not a raw production capture. The adapter requires only the relevant fields and ignores additional top-level fields such as `generationtime_ms` and `elevation`.

## Limitations

- No caching, persistence of last-success data, retry, or backoff is implemented here; callers own scheduling, retries, and preserving last-known state.
- No unit conversion is performed. If upstream units differ, the adapter rejects the response rather than guessing.
- Hourly fallback can be older than one hour if recent hourly rows are unavailable; the UI marks old provider readings as stale after 30 minutes using wall-clock time.
- The module weather model coverage/resolution and API availability are not guaranteed by Open-Meteo. Demo coordinates and thresholds are illustrative and are not operational safety advice.
- This package does not send secrets or accept API keys; the free non-commercial endpoint is used without authentication.
