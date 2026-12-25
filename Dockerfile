# Single-container local Miniflare (wrangler dev) image (#7443)
# Multi-stage: build stage installs the full dev toolchain; runtime stage
# installs production dependencies only (wrangler is a runtime dependency —
# the entrypoint launches `wrangler dev`), so deprecated dev-only packages
# never enter the runtime image.
FROM node:26.15.0-trixie-slim AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

FROM node:26.15.0-trixie-slim AS runtime

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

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
COPY --from=build /app/generated ./generated
COPY --from=build /app/evaluations ./evaluations
COPY --from=build /app/docs ./docs
COPY --from=build /app/dist ./dist
# .env.master.example is the entrypoint's env allowlist source (devVarsTemplatePath);
# without it in the runtime image, Compose/.dev.vars secrets (e.g. SESSION_SECRET)
# are filtered out of the wrangler --env-file and bindings arrive empty.
COPY --from=build /app/index.html /app/tsconfig.json /app/vite.config.ts /app/wrangler.jsonc /app/wrangler.tekhub.jsonc /app/wrangler.sechub.jsonc /app/drizzle.sechub.config.ts /app/drizzle.config.ts /app/.nvmrc /app/.env.master.example /app/.dev.vars.example ./
RUN mkdir -p /app/.wrangler/state

EXPOSE 8787

HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
  CMD node -e "const p=process.env.PORT||8787;fetch('http://127.0.0.1:'+p+'/api/v2/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "scripts/docker/docker-entrypoint.mjs"]
