# FrostWatch demo script — follow these clicks

This is a screen recording of the [live website](https://main.d3oypb9i069hxa.amplifyapp.com/). Aim for about 2½ minutes. The words in quotation marks are what you say out loud. Everything else tells you what to click. The numbers below are **made-up demo examples**, so say that clearly in the video.

## Before you press Record

1. Open the [live website](https://main.d3oypb9i069hxa.amplifyapp.com/) in a private or incognito browser window. Wait until the weather appears. If it starts in another town, select **Ludhiana**.
2. Open the [architecture page](ARCHITECTURE.md) in a second tab and scroll to its diagram. You will show it at the end.
3. Keep both tabs in the same window. Practise the clicks below once. Open a new private window for the actual recording so your practice batch is gone.

## Record the video

### 1. Show the homepage

Point at the weather timestamp and the overnight temperature. Say:

> “This is FrostWatch. A vegetable nursery in Ludhiana has seedlings to protect tonight and a truck going to Jalandhar tomorrow. The weather helps the grower plan a check. The morning inspection tells the driver how many trays can leave.”

### 2. Add an example nursery batch

Click **Capsicum** if you need to choose a crop. Open **Nursery** and click the button to add a batch. Type **Demo A** in **Batch or bed name**. Type **55** in **Number of trays**. Leave the suggested temperature as it is and click **Save batch**. Say:

> “These are example numbers. I’ve added a batch of 55 trays. It still needs an inspection, so FrostWatch does not treat all 55 as ready for the truck.”

If you do not see **Nursery**, return to the homepage and use the top navigation. You do not need to fill in shelter details for this short demo.

### 3. Set the destination

Return to the **Daily plan** homepage. Click **Set drop-off**, choose **Jalandhar**, then click **Plan pickup**. Point at the visibility figures for departure and arrival. Say:

> “Now the dispatcher can check fog at the nursery and at the destination. The local batch is still waiting for inspection.”

### 4. Show why the pickup is blocked

On the **Transport** page, set **Pickup source** to **External nursery**. This is a separate example of a supplier who has already confirmed their trays. Fill the fields exactly like this:

| Field on screen | Type |
| --- | --- |
| External pickup reference | DEMO-01 |
| Supplier-confirmed trays | 50 |
| Vehicle capacity (trays) | 55 |
| Trays on this pickup | 51 |

Wait a few seconds for the weather and checks to finish. Click **AWS Cedar · View checks**. Point at the denied pickup and say:

> “For this separate example, the grower inspected 55 trays and held five back. The supplier confirmed 50. The truck has space for 55, but I requested 51. FrostWatch blocks that extra tray.”

### 5. Correct the number

Change **Trays on this pickup** from **51** to **50**. Wait for the checks.

- If **Create pickup sheet** becomes clickable, click it and show the sheet. Say, “At 50 trays, the checks pass. The dispatcher can copy this sheet for the driver.”
- If **Create pickup sheet** stays grey, point to the reason shown on screen. Say, “The count is fixed, but today's weather still blocks this pickup. The dispatcher can review the reason and choose another time.”

Either outcome is a valid demo. Do not claim that a pickup is safe when the site shows a hold.

### 6. Show the AWS diagram

Switch to the second tab with the [architecture diagram](ARCHITECTURE.md). Point across the diagram as you say:

> “AWS Amplify hosts the website. Every 15 minutes, EventBridge starts a weather update. Lambda and SQS process the towns. DynamoDB stores the latest forecasts, and API Gateway serves them to the app. Cedar checks the pickup. That connects the nursery's inspected count with the morning transport decision.”

Stop recording. Trim any long pauses. Keep the finished video **under three minutes**.

## Upload the recording

Use this YouTube title: **FrostWatch | Nursery cold-night checks and morning pickups | AWS Winter Hacks**

In the description, briefly explain that the tray numbers are examples and include the [live website](https://main.d3oypb9i069hxa.amplifyapp.com/) and [GitHub repository](https://github.com/rlg0013/FrostWatch). Set the video to **Unlisted** or **Public**. Open its link in an incognito window to check it works. Submit that video link, the GitHub link and the [short write-up](SUBMISSION.md).
