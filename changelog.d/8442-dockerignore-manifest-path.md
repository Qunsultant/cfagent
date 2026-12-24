### Fixed

- **Docker build manifest path (#8442):** `.dockerignore` allowlist now points at `docs/architecture/domains/data/knowledge-corpus-seed-manifest.json` (moved by taxonomy PR #8405 under #8051) with its parent directories, so the manifest enters the Docker build context again and the wrangler build resolves the `knowledgeCorpus.ts` import. Dockerfile runtime `COPY --from=build /app/docs ./docs` parity unchanged.
