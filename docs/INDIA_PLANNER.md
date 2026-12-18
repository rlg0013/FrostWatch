# FrostWatch India planner

## A dispatcher's decision

A dispatcher needs three consecutive hours to send crews to two sites. Choose both cities, select Field work and Business hours, set the duration and enter the team's operating limits. Compare the first fit in each city and the earliest shared start. Schedule each city separately. If a job changes to Needs review, check the reason, choose another time and copy a revised dispatch update. Re-export the calendar event after rescheduling.

The planner checks 24 possible starts beginning with the next whole hour in India. It checks every hour of each job, including hours beyond the 24th start. Jobs must fit inside the selected shift. Any time allows crossing midnight. Display times use IST. Calendar exports use UTC.

## Reading the forecast

- [Open-Meteo](https://open-meteo.com/en/docs) provides model estimates at a 15-minute time step and hourly forecasts for the selected point. Current weather shows the estimate time. Checked shows the fetch time. A refresh may return the same model run.
- Precipitation probability and peak gusts describe the preceding hour, so the planner reads them from the interval's end. It checks both edges for visibility, feels-like temperatures and thunderstorm codes. For a multi-hour job, peak probability is the highest hourly value. It does not give the probability of rain over the entire job.
- Missing hours cannot qualify. Stale or invalid weather and failed requests are flagged. The planner never substitutes the winter examples. Forecasts refresh approximately every 15 minutes while visible, with a two-minute retry after failure. Active jobs retain their individual limits. There is no monitoring when the planner is closed.
- Limits are editable examples. A forecast match is not a safety determination. A city point cannot describe a whole route or local site conditions. Consult [IMD warnings](https://mausam.imd.gov.in/), local observations and applicable operating procedures.

## Coverage and privacy

The directory has 7,411 places across all 36 states and union territories plus 6,304 alternate spellings in regional scripts. It includes populated places with reported population or administrative-seat status and known state codes. Historical, abandoned and destroyed settlements are excluded. Coordinates are rounded to four decimal places. Some towns and spellings may be missing.

The directory is adapted from the [GeoNames India extract](https://download.geonames.org/export/dump/IN.zip) retrieved 18 December 2026. To refresh it, download the extract outside the repository and run `python scripts/build_india_directory.py path/to/IN.zip`. Verify counts, update the date and run frontend tests. [GeoNames](https://www.geonames.org/export/) and [Open-Meteo](https://open-meteo.com/en/licence) data are attributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). FrostWatch calculates the displayed ranges and comparisons.

Queries of at least three characters with fewer than six local matches go to [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api) after a short pause. Results are restricted to Indian populated places. Forecast requests send coordinates and weather parameters. No device location permission is needed. Job names and desk credentials stay out of these requests.

Preferences, locations, jobs, booked forecasts and outcomes are saved in browser storage under `frostwatch.planner.v1`. Clearing site data removes them. Use job codes on shared devices. Clipboard content and exported files can contain job names. Exports do not sync and the app sends no messages.

## Before charging customers

1. **Validate the buyer.** Start with dispatchers managing outdoor service crews across branches. Learn how delays cause repeat visits, idle hours or refunds. Compare existing records with logged jobs during a licensed pilot. Track delay minutes per completed job, cancellations per planned job, outcome reporting coverage and time spent rescheduling. Compare similar sites, job types and weather. A forecast match alone cannot demonstrate savings.
2. **License the data.** The [free API terms](https://open-meteo.com/en/terms) restrict use to noncommercial projects. Obtain appropriate rights for forecasts and geocoding before commercial use. Review [provider plans](https://open-meteo.com/en/pricing). Keep commercial keys server-side, cache by location and time, enforce quotas and test provider outages.
3. **Support teams.** Build authenticated organizations, access controls, shared job storage, retention controls and audit history. Add opt-in background notifications with retry and deduplication. The Delhi backend does not store planner jobs. Test tenant isolation, privacy, accessibility, monitoring and restoration before onboarding customers.
4. **Measure willingness to pay.** Test a monthly per-branch subscription with a fixed number of active sites. Compare provider, messaging, hosting and support costs per branch with actual subscription revenue. Use renewals and measured results to decide whether to expand.
