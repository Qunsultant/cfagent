### Fixed

- **Observability admin-check failures now name their cause (Qunsultant/cfagent#6746):** the platform-admin check on the Archive, Config, and SLOs routes swallowed its error, so the SLOs page failed with OBS-1025 "the platform-admin check failed" and no evidence of which store read threw. The check now logs the error with its stack via console.error (Workers Logs captures it) while still failing closed with the same generic 500 — the gate itself is unchanged.
