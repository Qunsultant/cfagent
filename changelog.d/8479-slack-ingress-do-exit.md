### Changed

- **Slack ingress no longer hops through the OrchestratorAgent Durable Object (Qunsultant/cfagent#8479):** `/slack/commands`, `/slack/events`, `/slack/interactions` and `/api/trading/slack/test` run Worker-side over D1 with the same signature gate, principal resolution, session identity and NLQ scheduling as before.
