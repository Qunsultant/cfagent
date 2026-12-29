### Changed

- The 36 SupraFlo JOB operations are now declared once in `src/supra/supraflo/operations.ts` and generate canonical `api_flo_*`/`mcp_flo_*` surfaces through the one Hono gateway (#7793, PR #8027); the nine legacy command files are archived path-mirrored and consumers name the generated tools.
- Closure proof now treats generated artifacts by source/generator: the existing verifier absorbs a generated file whose header names a generator present in the successor/main tree as `generated-evolved`, and generated proof/output files are gitignored and regenerated in CI.
