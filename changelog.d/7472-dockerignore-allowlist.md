### Changed

- Switch `.dockerignore` to a strict allowlist (`*` + explicit runtime/build paths) so local untracked folders like `scratch/` and `.zwork/` never bloat Docker build context (#7472)
