### Fixed

- Removed duplicate originals beside archive copies (#8758/#8879): workflow YAML and consumers now use `config/ci/enrollment.json` + `scripts/ci/enrollment/*` and deploy/metrics/QA/generate substitutes; thinned `deploy.yml` consumes `scripts/ci/deploy/*`; preflight and docker-entrypoint remain sole thinned entrypoints; manual census decreases via generated auto-merge-excluded-paths contract.
