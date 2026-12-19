# FrostWatch in three minutes

Open [the hosted dashboard](https://main.d3oypb9i069hxa.amplifyapp.com/). For a live run, enter the operator token privately before recording. Keep credentials and developer tools off camera. Provider data may be stale. Use the labelled simulation for repeatability.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:20 | Overview | A Delhi shuttle coordinator needs to know which stop deserves attention before dispatch. FrostWatch checks three illustrative zones for fog, cold and wind and keeps a record of who still needs to act. |
| 0:20–0:45 | Select a zone, then close it | These are stored weather estimates. The timestamp tells us how old they are. The severity bar counts zones by their latest scores. An incident can stay active even after the weather improves. |
| 0:45–1:15 | Scenario lab → Start fog replay | This is an isolated simulation. The API accepts three observations. The worker must finish before the new scores appear. At North Gate visibility is 420 metres. Below 500 metres adds 50 points and opens an incident. |
| 1:15–1:45 | Inspect → briefing → Acknowledge case | The briefing comes directly from the recorded factors. The score and wording are deterministic. The acknowledgement is saved against this revision. |
| 1:45–2:10 | Close drawer → Next step · 2 → North Gate | Visibility drops to 180 metres. Cold adds 20 and wind adds 15. The score reaches 85. The same case is still acknowledged. |
| 2:10–2:35 | Close drawer → Next step · 3 → Inspect → Resolve case → confirm | Visibility recovers to 1,400 metres. Current risk falls to zero but the incident preserves the last serious evidence. Closure requires an operator. |
| 2:35–3:00 | Timeline → System → Back to provider | Amplify serves React. API Gateway calls Go on Lambda. SQS separates ingestion from evaluation. The processor updates DynamoDB with duplicate and revision checks. Scheduled ingestion is disabled for this demo. |

**Without credentials** choose View recorded incident. This loads a saved run at step two from the public API. Inspect its timeline, compare zone scores and show the three contributing factors. The UI blocks changes to this example. Explain recovery verbally. Start a separate run for live actions.

**Repeatability** use Back to provider and start a fresh run. Repeat step resends the same events. A queue timeout is inconclusive. Refresh before advancing. If the API is unavailable use the [saved screenshots](screens/) and label them as earlier captures.
