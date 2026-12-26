### Changed
- Deploy machinery modularized behavior-identically (#8758 slice 4): embedded deploy.yml Bash extracted to `scripts/ci/deploy/` (environment/worker/secrets/release/live-proof), policy in `config/ci/deploy.json`, thin deploy.yml; old paths archived path-mirrored. Deployment remains disabled (Docker only).
