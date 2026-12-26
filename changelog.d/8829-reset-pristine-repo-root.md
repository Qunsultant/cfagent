### Fixed
- #8829: `scripts/docker/reset-pristine.ps1` resolves repo root from the script path (`..\..`), so it runs from any directory including `scripts\docker`; previously it stopped one level short in `scripts/` and threw `docker-compose.yml not found`.
