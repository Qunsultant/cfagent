### Changed

- **Legacy shard timeout retired onto the stage-deadline knob (#6757):** `DEFAULT_SHARD_TIMEOUT_MS` is now `DEFAULT_PIPELINE_POLICY.stageTimeoutMs` (600s) instead of a second literal in `src/workflows/workflowPorts.ts` — one literal home, resolved settings > env `STAGE_TIMEOUT_MS` > default through `resolvePipelinePolicy`. The export is kept (deprecated) because the frozen deprecated screener flow still imports it; its removal rides with #4776. Pinned in `tests/stage_timeout_4775.test.ts` (one-literal-home pin + screen await deadlines 1x/2x the policy default). #CAIO-quns
