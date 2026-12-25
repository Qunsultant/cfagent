### Changed

- **OrchestratorAgent stub callers exit to Worker/D1 (Qunsultant/cfagent#8559):** privacy, queue/cron, platform, payments settlement, broker-orders and enrichment Worker APIs, admin tenant queues, and data-lifecycle fan-out now execute in the Worker over D1 instead of stub-fetching a per-login OrchestratorAgent instance. Corpus-sync (`CORPUS_SYNC_NO_WORKER_HOME`, #8622) and recreate-schema DO leg (`RECREATE_SCHEMA_DO_LEG_NO_WORKER_HOME`, #8623) answer named 503 blockers until their Worker/D1 homes land. Deploy held — merged is not live-proven.
