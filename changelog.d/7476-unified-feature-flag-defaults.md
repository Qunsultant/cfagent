### Fixed

- Unify Cloudflare Flagship (`CfFlagshipAdapter`) and env (`EnvFeatureFlagAdapter`) fallback defaults via externalized `defaults.features` in `src/config/environment.config.json` (`src/features/featureDefaults.ts`), fixing `autopilot` and related platform capabilities evaluating as `Disabled` in local Miniflare and unconfigured Flagship bindings while preserving Flagship dashboard overrides in production (#7476).
