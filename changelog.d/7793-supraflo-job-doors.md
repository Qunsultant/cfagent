### Changed

Version bump: minor

- **JOB commands register directly from the SupraFlo home (Qunsultant/cfagent#7793):** the 36 async-job, job status/control, scheduled-goal and pipeline-job (feed/enrich/analyze/generate/deliver/pipeline-chain) commands retired from `PlatformCommandRegistry` (pin baseline 166 → 130) and now generate `mcp_flo_*` MCP tools and `api_flo_*` v2 routes from one operations registry in `src/supra/supraflo/doors/`. Invocation executes handlers directly in-process — sync tools answer in the turn, run_* handlers submit their own job — never through the command registry or the SupraFlo MCP job wrapper. Emptied command files are archived path-mirrored with content preserved.
