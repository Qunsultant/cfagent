### Changed

- **DO exit batch (Qunsultant/cfagent#8470):** bound Durable Object classes 4 -> 3. TradingAgent retired (wrangler v22 `deleted_classes: ["TradingAgent"]`); trading executes in the Worker (env, explicit login) over D1 drafts/audit with approval via the TRADE_WORKFLOW binding. Research capture moves from DO storage to R2 and tenant reads/config/artifacts leave the stub (binding stays). IdP profile config route fixed to D1 `resolveSupraSec` (#8471). ScheduledAgent remains bound (#7605).
