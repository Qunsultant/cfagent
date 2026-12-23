### Changed
- SecHub compose service profile-gated off by default (owner 2026-12-17): plain `docker compose up` runs only SupraHub (+ ollama), security in-process, `sechubdb` unused. Future enablement is configuration only (`SECHUB_MODE=standalone docker compose --profile sechub up -d`), gated on table ownership (#7911, no projections).
