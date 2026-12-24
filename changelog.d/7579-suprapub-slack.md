### SupraPub delivery consolidation slice 1: Slack channel moved into SupraPub (#7579)

Slack delivery implementation (`gatedSlackDelivery`, `screenerSlackDelivery`, `slackFiles`, `slackWebhookRateLimit`) moved from `src/services/` to `src/supra/suprapub/adapters/` behind the new `@supra/pub` barrel, with lint boundary enforcement mirroring the feed boundary. Every caller rewired; old files deleted in the same slice; zero behaviour change. Design record `docs/architecture/solution/suprapub-solution.md` and SupraWays SW-59 (delivery way) / SW-60 (channel way) land with this slice.
