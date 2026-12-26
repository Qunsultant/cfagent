### Fixed
- Docker image builds start again: the `npm ci` retry loop in `Dockerfile`/`Dockerfile.hub` runs directly in the RUN shell instead of an inner `sh -c` with escaped dollars, which dash rejected as a syntax error before install began (#8738).
