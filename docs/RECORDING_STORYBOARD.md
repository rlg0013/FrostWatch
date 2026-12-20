# FrostWatch | Recording script

Aim for 2 minutes 35 seconds. Read the quoted lines and use the directions between them for screen cues.

Open the [live app](https://main.d3oypb9i069hxa.amplifyapp.com/) in a fresh private window and the [architecture diagram](ARCHITECTURE.md) in another tab. Use Ludhiana. Wait for weather to load. Keep the address bar visible and hide personal tabs and notifications. Use the same window throughout the demo.

### 0:00–0:18 | Daily plan

> Imagine a nursery in Ludhiana with 55 trays of capsicum seedlings and a truck booked for Jalandhar. After a cold night, would you send all 55? FrostWatch helps the grower decide what to inspect and the dispatcher decide what can actually go on the truck.

### 0:18–0:48 | Select Capsicum and point to the overnight forecast

> Here’s the latest weather update for Ludhiana. This line shows how cold it could get overnight. I can compare that with the crop’s review point and see when the team should check the seedlings. A town forecast can’t tell me what happened inside a particular tray. Someone still has to inspect it.

Enter **Demo A** under **Batch or bed name**, set **Number of trays** to **55** and click **Save batch**.

> These are sample counts. I’ve saved 55 trays, but the crew hasn’t released them for pickup yet.

### 0:48–1:12 | Set drop-off → Jalandhar → Plan pickup

Point to departure and arrival visibility, then the pending nursery batch under **Pickup source**.

> Now I’m the dispatcher. Fog can clear at the nursery while conditions are still poor at the destination. I can compare departure times and see the forecast at arrival. Even with good visibility, Demo A is still waiting for inspection.

### 1:12–1:50 | Show the one-tray error

Select **External nursery**. Enter **DEMO-01**, **50** supplier-confirmed trays, **55** vehicle capacity and **51** trays on this pickup. Wait for the forecasts. Expand **AWS Cedar · View checks**.

> To show a completed check today, I’ll use a separate supplier example. Suppose their grower inspected 55 trays and held five back. They’ve confirmed 50. Our truck has room for 55. Watch what happens when I ask for 51.

Pause on **Deny** and point at the two counts.

> The truck has space, but the supplier hasn’t released that extra tray. Cedar catches the mistake before I can create a pickup sheet.

### 1:50–2:10 | Change 51 to 50

If allowed, click **Create pickup sheet** and show **Copy for driver**.

> I’ll correct the load to 50. The checks pass, and here’s the sheet I can copy for the driver. The dispatcher reviews it before sharing. Nothing gets sent automatically.

If a hold remains, show the reason and use this line instead.

> The count is correct now, but this check still blocks the sheet. I can review the reason and look at another pickup time. A correct count alone can’t clear the hold.

### 2:10–2:38 | Show AWS on screen

Switch to the rendered architecture diagram. Trace the path from EventBridge to DynamoDB, then return to the weather timestamp on the live Amplify site.

> AWS Amplify hosts FrostWatch. Every 15 minutes, EventBridge Scheduler triggers a Lambda function that queues five towns through SQS. Go workers fetch Open-Meteo forecasts and store them in DynamoDB. The app reads them through API Gateway. The nursery records stay in this browser, and Cedar checks the pickup here. That’s how the morning truck gets a count the grower can stand behind.

## Upload

**YouTube title** — FrostWatch | From cold-night nursery checks to fog-aware pickups | AWS Winter Hacks

**Description**

FrostWatch helps Indian vegetable nurseries and dispatchers plan seedling pickups after cold nights. This demo uses live weather estimates and sample tray counts to show why a 55-tray truck can still be one tray over the limit at 51.

[Live demo](https://main.d3oypb9i069hxa.amplifyapp.com/) · [Source](https://github.com/rlg0013/FrostWatch) · [Commit history](https://github.com/rlg0013/FrostWatch/commits/main/)

Keep the finished video under three minutes. Upload as public or unlisted, test the link signed out, and include it with the repository and [writeup](SUBMISSION.md).
