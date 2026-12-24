### Changed

- **Migrations are Drizzle Kit end to end, vendor-agnostic (Qunsultant/cfagent#7507):** the custom predeploy planner, migrator Worker, and regenerate script are archived; `drizzle-kit generate` creates migrations and `drizzle-kit migrate` applies them pre-deploy, with the target as configuration in `drizzle.config.ts` (`DATABASE_URL` for any SQLite/libSQL file, D1-over-HTTP adapter credentials for Cloudflare). The journal now covers every migration file, and the chain replays cleanly on a fresh database (244 tables, profile tables included).
