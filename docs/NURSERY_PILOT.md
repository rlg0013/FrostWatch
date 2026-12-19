# FrostWatch nursery pilot

## The customer and the decision

Start with a commercial vegetable transplant nursery around Ludhiana, Punjab. The buyer is the nursery owner. A supervisor plans an evening shift, a worker verifies conditions near the trays and the morning dispatcher inspects the batch before release. The immediate decision is which beds to inspect first when the nursery has limited covered space and orders due the next morning.

The location, handoff process and shortage of space are hypotheses to validate with growers. The temperature problem is documented. No interviews, customer results, crop losses or revenue are claimed.

## What the research supports

| Problem considered | Evidence | Product decision |
|---|---|---|
| Seedling exposure on cold nights | [ICAR researchers in Bikaner](https://epubs.icar.org.in/index.php/IndHort/article/view/142819) report that temperature extremes make timely seedling production difficult. [Punjab Agricultural University](https://pau.edu/index.php?DO=viewEventDetail&_act=manageEvent&intID=7196) describes frost susceptibility in local vegetable crops. The [18 December 2026 IMD bulletin, page 9](https://internal.imd.gov.in/press_release/20261218_pr_5627.pdf#page=9) also addresses protecting vegetable nurseries in particular regions. | A supervisor can inspect tonight, count real trays, plan limited space, and record an outcome the next morning. The regional bulletin is background evidence only. |
| Winter highway fog | [NHAI's winter measures](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2204143&lang=1&reg=1) address poor visibility along highways. | One town forecast cannot assess an entire route. A dispatch tool would need road-specific reports and operating procedures. |
| Apple chilling in Himachal Pradesh | The [state horticulture department's 2026–27 scheme](https://eudyan.hp.gov.in/cms/media/02zlepu5/rwbcis_2026-27_hort-_himachal-pradesh.pdf) includes chilling requirements for apple. | A useful orchard product would require seasonal accumulation, site history and cultivar context. A short overnight window does not answer that question. |

## Operating plan

1. **Before the shift**, select the nearest town and add each active batch once. The same site and batches remain on the device until changed. Archive batches when they leave the nursery. Use a consistent tray size, or convert capacities to a common unit outside the app.
2. **Set capacity and preparation time.** Enter total covered tray spaces available to these batches, including any already occupied by them. Blank means unknown and zero means none. The initial 60-minute lead is an editable scheduling choice. The software does not prescribe a protection technique.
3. **Check the next three nights.** Each runs from 18:00 through 08:00 IST. After midnight the current shift retains its original date until 08:00. During an active shift only the current estimate and remaining hourly samples count. A check is due one preparation interval before the first sample strictly below the batch's review point. If that time has passed, check now.
4. **Assign the crew.** The queue prioritizes a recorded low reading for this night, then the earliest forecast dip, higher target and batch name. Recorded sheltered trays consume space first. The remaining spaces are suggested in order, including partial allocations. Confirm backup space for the gap. This is a transparent rule to test with supervisors, not an optimized loss model.
5. **Verify at tray height.** Record the sheltered count and optional thermometer reading. A low local observation keeps the batch flagged even if the town forecast is warmer. An update replaces that batch's previous check for this night. Archived batches release their space and retain historical records.
6. **Hand over.** Preview the English, Hindi or Punjabi message before copying it. Check the translation with staff during the pilot. For the selected night, import future checks and the applicable morning inspection into a calendar. Confirm alarms in the receiving app. Check for changes again before the shift. Downloaded files and copied messages do not update themselves.
7. **After 08:00**, log the number of trays held after inspection. Enter zero if none were held. Unreported outcomes are excluded from the completed totals. A hold is not proof of cold damage. Export the CSV regularly.

## Why these review temperatures

[Rani Lakshmi Bai Central Agricultural University, Jhansi, nursery manual, table 4.3](https://rlbcau.ac.in/pdf/compendium.pdf#page=93) gives night growing ranges during the growing-on stage. FrostWatch uses the bottom of each range to prompt inspection. Tomato and brinjal start at 10°C. Capsicum uses sweet pepper's 12°C value and cucumber uses the cucurbit group's 12°C value. Do not apply these to seed germination, field crops or mature plants.

The manual describes chilling after prolonged cold exposure. One low hour cannot establish injury. [Open-Meteo](https://open-meteo.com/en/docs) supplies outdoor air estimates at two metres. A tray, covered tunnel and nearby weather grid can have different temperatures. A [Haryana Agricultural University study](https://epubs.icar.org.in/index.php/AAZ/article/view/64849/27197) also distinguishes grass minima from air measurements in assessing frost. This tool does not diagnose ground frost or guarantee protection. Follow [local IMD agrometeorological advice](https://agromet.imd.gov.in/) and the nursery's agronomist.

## Technical limits and privacy

The app requests the current and four days of hourly air temperatures to cover three full nights. It verifies units, time zone and recent estimate time. Missing or repeated hourly points invalidate the affected night. When the forecast is unavailable, real checks can still be recorded. Refresh runs while visible, normally every 15 minutes with faster retries on failure. There is no background monitoring after closing the page.

The [India directory and supplemental search](INDIA_PLANNER.md) are shared. Forecast requests expose the selected town coordinates. Batch labels, observations and outcomes stay in this browser under `frostwatch.nurseries.v1`. Use a single browser and tab for the pilot. Clearing site data removes these records. Avoid customer names and other personal data in labels, exports and messages. Scheduled forecasts use public town identifiers. No batch records go to AWS.

## Testing the business

- Interview the owner, night worker and dispatcher separately. Ask for a recent dispatch that was held, which beds were checked first, how shelter is counted, and what an unnecessary call-out cost. Verify that the buyers can actually shift protection or staff between batches. If they cannot, this workflow has little value.
- Obtain commercial weather and geocoding rights **before** commercial trials. The [free API terms](https://open-meteo.com/en/terms) restrict use to noncommercial projects. Keep paid credentials behind a service. Plan shared access controls, durable records, data retention and monitored alerts before relying on this with a team.
- First compare the watch against actual thermometer readings and the normal shift plan. Record missed cold readings as well as unnecessary checks. Never withhold established protection for an experiment. Use matching times and instrument heights when evaluating forecast accuracy. The remaining forecast low in the CSV is a different quantity from the spot reading.
- Track inspection coverage, dispatch holds per 100 trays with recorded outcomes, and missed orders from the nursery's order book. Compare similar weather, crop stages and order sizes. The app only sees logged batches, so include unlogged work from the shift register to check for bias.
- Test a seasonal per-site subscription. Compare actual willingness to renew with weather licensing, support, hosting and alert costs. Proceed only if managers demonstrate recurring operational value and the proposed site fee covers service costs. No price or return is assumed.
