### Changed

- SupraPub tenant gate contract is required (`slackChannel`/`webhookUrl` `string | null`, `scheduleWebhookUrls` record; port methods required, no `typeof` guards at gate resolution) with no behaviour change for resolved/unmapped tenants (#7885).
- SupraSet gains the `pub` settings family: deliver-job cadence, stale-after, channels, and destination defaults resolve settings > per-job env > recorded default through the existing settings door (#7885).
