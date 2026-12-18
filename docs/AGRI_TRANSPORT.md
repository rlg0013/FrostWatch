# Seedling pickup after a cold night

## Why agricultural transport

A nursery and a carrier share one physical handoff. The supervisor can only confirm how many trays to release after inspection. A dispatcher needs that number before allocating vehicle space, and fog can change the pickup plan between the nursery gate and the receiver.

The [National Horticulture Board's seed and planting material handbook](https://nhb.gov.in/guideline/handbook_of_seed_and_planting_material_testing_manuals.pdf#page=39) describes commercial vegetable seedlings raised in trays. The [Himachal Pradesh nursery development plan](https://hpshiva.hp.gov.in/cms/media/dgjlkod4/nursery-development-action-plan-report.pdf#page=27) emphasizes timely transport and careful loading of young plants in its horticulture context. [NHAI's winter fog measures](https://www.pib.gov.in/PressReleasePage.aspx?PRID=2204143) address the problem of reduced highway visibility. These sources motivate the workflow. They do not establish customer demand, savings or an optimal pickup schedule.

## Handoff and timing

1. The nursery logs a check for an active batch. Its morning outcome opens at 08:00 IST. A blank outcome means pending. A recorded zero means no trays were held.
2. **Plan pickup** selects this batch. The desk matches site, batch ID, crop, tray total and the night ending on the pickup morning. Uninspected, archived, unrelated and old records cannot supply the count. Enter supplier-confirmed trays manually only for a separate external pickup.
3. For this prototype, pickup options are whole hours strictly in the future from 08:00 through 16:00 IST. The desk moves to the next collection day at 16:00. The initial two hours of travel is an editable planning assumption. Set the elapsed time to the destination and optionally to an intermediate town. No directions or live traffic service is used.
4. For each departure the desk compares hourly [Open-Meteo forecasts](https://open-meteo.com/en/docs) at the corresponding town and arrival time. It flags a fog code of 45 or 48 or visibility below 1,000 metres. This screening rule is informed by [IMD's fog information](https://mausam.imd.gov.in/imd_latest/contents/pdf/pubbrochures/Fog%20Information%20and%20Warning%20Services.pdf#page=2). Visibility can also fall for other reasons. Missing, stale or malformed inputs block the affected sheet.
5. A driver or team member can report local fog. The dispatcher logs the affected town. This holds all options on the selected pickup desk through that town for the current collection day. Reloads and newer forecasts cannot lift it. Record a local recheck before clearing the hold.
6. Set vehicle capacity in equivalent tray spaces. The automatic quantity is the smaller of released trays and capacity. Override for a smaller pickup. The sheet lists the count still available outside that load. It does not decrement inventory. Check for previous assignments before preparing another sheet.

## Where AWS fits

The dispatcher requests the `prepareSheet` action on a pickup. [AWS Cedar](https://github.com/cedar-policy/cedar) evaluates the policy set in [policy.ts](../frontend/src/transport/policy.ts). A permit for the dispatcher is constrained by explicit forbids for unconfirmed counts, invalid quantities, over-capacity loads, missing checkpoints, incomplete forecasts, low visibility, fog codes and local reports. Expand **AWS Cedar** in the desk to inspect the result and rule identifiers. A missing engine or evaluation error blocks the action. Browser and Node tests use the same rules and version of the engine.

This is local decision support for drafting a document. The browser is not a trusted authorization boundary. A production service would authenticate users, evaluate policies on the server, and reserve trays transactionally across dispatchers. The [Cedar license and notice](../frontend/public/cedar-license.txt) accompany the build. The original Delhi shuttle stack is separate. No AWS deployment is required to run this workflow.

The selected town coordinates go to Open-Meteo. Routes, capacities and holds stay in this browser under a per-origin key. External order references, confirmed quantities and sheets are temporary. A copy action writes to the clipboard only. The [nursery pilot's licensing and privacy limits](NURSERY_PILOT.md) also apply here.

## Showing the project

For [Winter Hacks](https://www.wemakedevs.org/aws/winter), tell one overnight-to-morning story. Show the batch, the morning hold count, the same batch in transport, and a pickup request denied when it exceeds vehicle capacity. Correct the quantity, expand Cedar's decision and show the draft. This works even on a clear day. Label test records and show real forecast timestamps. For a linked live walkthrough, log a batch check for the preceding night and record the outcome between 08:00 and 16:00 IST. Avoid presenting a controlled weather test as a live incident.

The [event rules](https://www.wemakedevs.org/aws/winter/rules) call for a public repository, a short writeup with AWS use and AI disclosures, and a YouTube demo under three minutes showing AWS in action. Test both links signed out. The existing shuttle-focused submission draft and storyboard need refreshing before submission.

## Pilot question

Ask the dispatcher and nursery owner to compare the planned load against the actual collection docket. Track unused vehicle spaces due to changed counts, wasted pickup trips, and loads rescheduled following confirmed fog reports. Verify whether both parties would use a shared dispatch record before building multi-user infrastructure.
