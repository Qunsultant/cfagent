# syntax=docker/dockerfile:1
# Single-container local Miniflare (wrangler dev) image (#7443)
# Multi-stage: build stage installs the full dev toolchain; runtime stage
# installs production dependencies only (wrangler is a runtime dependency —
# the entrypoint launches `wrangler dev`), so deprecated dev-only packages
# never enter the runtime image.
FROM node:26.15.0-trixie-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
# npm install resilience (#8735, shell syntax #8738): BuildKit cache mount persists the
# npm tarball cache across builds; sharing=locked serializes cache
# access so the runtime stage reuses build-stage downloads instead
# of re-downloading the same tree in parallel. Fetch retries and a
# bounded install retry resume from cache after a network reset
# (owner ECONNRESET after 4015s) instead of losing the whole build.
RUN --mount=type=cache,id=cfagent-npm,target=/root/.npm,sharing=locked \
  for attempt in 1 2 3; do npm ci --include=optional --prefer-offline --no-audit --no-fund --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 --fetch-timeout=180000 && exit 0; [ "$attempt" = 3 ] && exit 1; sleep $((attempt * 15)); done

COPY . .
# build:app only: gen:check (in `npm run build`) scans docs/, which
# .dockerignore deliberately excludes from the image context (#8550);
# gen:check drift is enforced by required SupraOps QA/full-verification
# before the journeys-docker step, never inside the image build (#8964).
RUN npm run build:app

FROM node:26.15.0-trixie-slim AS runtime

WORKDIR /app

COPY package.json package-lock.json ./
# workerd platform binary is an optional dependency
# (@cloudflare/workerd-linux-64/-arm64): include optional deps
# explicitly and fail the image build if it is absent, instead
# of crash-looping the owner container at runtime (#8679).
# npm install resilience (#8735, shell syntax #8738): BuildKit cache mount persists the
# npm tarball cache across builds; sharing=locked serializes cache
# access so the runtime stage reuses build-stage downloads instead
# of re-downloading the same tree in parallel. Fetch retries and a
# bounded install retry resume from cache after a network reset
# (owner ECONNRESET after 4015s) instead of losing the whole build.
RUN --mount=type=cache,id=cfagent-npm,target=/root/.npm,sharing=locked \
  for attempt in 1 2 3; do npm ci --omit=dev --include=optional --prefer-offline --no-audit --no-fund --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000 --fetch-timeout=180000 && exit 0; [ "$attempt" = 3 ] && exit 1; sleep $((attempt * 15)); done \
 && node -e "const fs=require('fs');const p='node_modules/@cloudflare/workerd-linux-'+(process.arch==='arm64'?'arm64':'64');if(!fs.existsSync(p)){console.error('missing optional dependency '+p+' needed by workerd (#8679)');process.exit(1)}"

# workerd requires system CA certificates for outbound TLS (`service internet`)
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates && rm -rf /var/lib/apt/lists/*

# wrangler dev bundles the worker from source at container start.
# Single-stage parity (#7763): every .dockerignore-whitelisted path must be
# copied into runtime below — the whitelist was the old single-stage image
# contents, and silently dropping an entry breaks runtime file reads.
# tests/docker_miniflare_container.test.ts pins this mechanically.
COPY --from=build /app/src ./src
COPY --from=build /app/scripts ./scripts
COPY --from=build /app/config ./config
COPY --from=build /app/public ./public
COPY --from=build /app/dist ./dist
# .env.master.example is the entrypoint's env allowlist source (devVarsTemplatePath);
# without it in the runtime image, Compose/.dev.vars secrets (e.g. SESSION_SECRET)
# are filtered out of the wrangler --env-file and bindings arrive empty.
COPY --from=build /app/index.html /app/tsconfig.json /app/vite.config.ts /app/wrangler.jsonc /app/wrangler.tekhub.jsonc /app/wrangler.sechub.jsonc /app/drizzle.config.ts /app/.nvmrc /app/.env.master.example /app/.dev.vars.example ./
RUN mkdir -p /app/.wrangler/state

EXPOSE 8787

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
  CMD node -e "const p=process.env.PORT||8787;fetch('http://127.0.0.1:'+p+'/api/v2/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "scripts/docker/docker-entrypoint.mjs"]
