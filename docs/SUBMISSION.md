# FrostWatch · AWS Winter Hacks

[Open FrostWatch](https://main.d3oypb9i069hxa.amplifyapp.com/) · [Source](https://github.com/rlg0013/FrostWatch) · [Commit history](https://github.com/rlg0013/FrostWatch/commits/main/)

Indian vegetable nurseries need to prepare for cold nights and tell carriers how many trays can actually leave in the morning. FrostWatch tracks the crop’s review point, available shelter and nursery inspection together. A dispatcher can use the inspected count, vehicle size and forecast visibility at each stop to prepare a pickup sheet.

The React frontend on AWS Amplify uses a Go API on Lambda behind API Gateway. EventBridge Scheduler triggers weather refreshes through SQS, with DynamoDB storing the latest snapshot for each of five pickup towns. Other Indian locations use Open-Meteo directly. Cedar runs in the browser to check the draft pickup. Local fog reports take priority over weather estimates.

This is a noncommercial pilot. Records are local to one browser. The shift brief is rules-based. Bedrock inference was unavailable. DeepSeek via OpenCode and OpenAI Codex assisted development and testing. The nursery scene is AI-generated.
