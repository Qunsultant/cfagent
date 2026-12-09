### Changed

- Pause Cloudflare Worker / agent deployments in `.github/workflows/deploy.yml` by commenting out the `push` on `main` trigger and setting `deploy_allowed=false` (#7431)
