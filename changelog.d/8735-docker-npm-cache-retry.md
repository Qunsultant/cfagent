### Fixed
- Docker image builds survive npm network resets: every `npm ci` in `Dockerfile`/`Dockerfile.hub` uses a shared BuildKit npm cache mount (locked sharing), `--prefer-offline` with fetch retries/timeout, and a bounded install retry resuming from cache, instead of losing a ~67-minute build to one ECONNRESET (#8735).
