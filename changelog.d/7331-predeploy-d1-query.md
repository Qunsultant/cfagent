### Fixed

- **Pre-deploy D1 `--command` `/query` execution (#7331, #CDO-mha7):** Updated `scripts/ci/predeploy-d1-migrate.mjs` to invoke `wrangler/bin/wrangler.js` directly with `shell: false` and `--command` (`/query`) instead of `--file` (`/import`).
