# FrostWatch | AWS Winter Hacks

Indian vegetable nurseries face cold nights that can damage seedlings just before morning collections. A dispatcher can also face fog along the pickup route. FrostWatch connects these decisions. Growers see local weather and crop review points, prepare shelter, then record how many trays pass inspection. Dispatchers compare route visibility and vehicle capacity with that confirmed count. Cedar blocks an invalid draft and permits a copyable pickup sheet when checks pass.

The React site runs on AWS Amplify. EventBridge Scheduler triggers Go Lambda functions every 15 minutes to queue weather updates through SQS. Workers store snapshots for five pickup towns in DynamoDB. A Go API on Lambda and API Gateway serves them to the site. Other Indian towns use direct Open-Meteo requests.

This is a noncommercial pilot. Nursery records stay in the browser. The shift brief uses rules because Bedrock inference was unavailable. DeepSeek via OpenCode and OpenAI Codex assisted development and testing. The nursery illustration is AI-generated.

[Live app](https://main.d3oypb9i069hxa.amplifyapp.com/) · [Repository](https://github.com/rlg0013/FrostWatch) · [Commit history](https://github.com/rlg0013/FrostWatch/commits/main/) · [Demo script](RECORDING_STORYBOARD.md)
