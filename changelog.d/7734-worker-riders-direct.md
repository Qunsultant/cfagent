### Changed

- **Worker-cron tick riders direct (#7734):** the Worker tick wires the one `createDirectTickFetch` door (`createWorkerTickFetch`) so reflection, reports-index-backfill, the lifecycle digest, and the outcome recorder run in process; only adaptation and corpus-sync fall through to the Orchestrator stub (named residue). Retention entry unchanged (no clean Worker `runRetentionDirect` host yet).

CI retrigger note: affected 341/341 + typecheck green locally on latest main tree.
