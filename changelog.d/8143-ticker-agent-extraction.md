### Changed
- TickerAgent Durable Object retired (#8143): ticker-push record control is D1-direct through the shared unified-schedule helpers, the `TICKER_AGENT` binding is removed and wrangler migration v20 deletes the class; the quotes WebSocket remains a Worker accept.
