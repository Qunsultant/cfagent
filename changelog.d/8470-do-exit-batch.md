### Changed

- **DO exit batch (Qunsultant/cfagent#8470):** bound Durable Object classes 4 -> 3. TradingAgent retired (wrangler v22 `deleted_classes: ["TradingAgent"]`); trading executes in the Worker (env, explicit login) over D1 drafts/audit with approval via the TRADE_WORKFLOW binding. ResearchAgent excluded (COO #8468/PR #8492 owns its full exit). IdP profile config route fixed to D1 `resolveSupraSec` (#8471). ScheduledAgent remains bound (#7605).
