### Changed
- #7530 DO-exit: data composition roots (job pipeline, marketplace, orchestrator tables, ORM ports/facade, research store, run registry, screen run lock, settings, Stock Copilot stores, unified schedule, user request quota) compose D1 (AGENT_DB) adapters only and fail closed when the binding is absent; no Durable Object adapter construction remains in these roots. #CDO-mha7
