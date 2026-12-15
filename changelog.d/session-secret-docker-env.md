### Fixed
- Docker runtime image again ships `.env.master.example`, restoring the entrypoint env allowlist so Compose/.dev.vars secrets (SESSION_SECRET) reach Miniflare bindings; GitHub sign-in no longer fails with HMAC key length 0.
