### Changed

- #8389 DO4 remainder: ResearchAgent latest/history now read from D1
  `research_runs` (user_login-keyed) instead of duplicate DO KV copies
  (`research:latest`/`research:history` retired); bound Durable Object
  census pinned at exactly 4 classes (Orchestrator/Scheduled/Research/
  Trading, wrangler v21) until live successors prove zero callers;
  tech-stack DO census corrected 13 → 4. #CAIO-quns
