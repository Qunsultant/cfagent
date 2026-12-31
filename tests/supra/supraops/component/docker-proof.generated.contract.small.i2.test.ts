// Generated contract family (docker-proof, #9152): parameterised over
// the declared config in config/ci/quality-gates.json, no hand
// pin/census. Asserts the executor composes the existing docker-build
// job + live-proof harness fail-closed; it never reimplements proof.
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script, no types
import {
  buildMigrateArgs,
  buildWranglerDevArgs,
  loadContainerDevConfig,
  parseEnvTemplateKeys,
  getWranglerBin,
  writeRuntimeEnvFile,
} from "../../../../scripts/docker/docker-entrypoint.mjs";

const ROOT = process.cwd();
// @ts-expect-error plain .mjs CI script, no types
import {
  composeArgs,
  loadDockerProofConfig,
  proofArgs,
  runDockerProof,
  waitForHealth,
} from "../../../../scripts/ci/docker-proof.mjs";

const cfg = loadDockerProofConfig(process.cwd());

describe("docker-proof contract (#9152)", () => {
  it("config is one-home: ci.docker proof + ci.ivv health/suites", () => {
    expect(cfg.composeFile).toBeTruthy();
    expect(cfg.service).toBeTruthy();
    expect(cfg.healthUrl).toBe(`${cfg.baseUrl}/api/v2/health`);
    expect(cfg.suites).toContain("journeys");
    expect(cfg.evidencePath).toContain(
      "tests/supra/supraivv/playwright/proof/",
    );
  });

  it("compose up rebuilds with config-declared args; down tears down volumes", () => {
    expect(composeArgs(cfg, "up")).toEqual([
      "compose",
      "-f",
      cfg.composeFile,
      "up",
      "-d",
      "--build",
      ...cfg.composeUpArgs,
      cfg.service,
    ]);
    expect(composeArgs(cfg, "down")).toEqual([
      "compose",
      "-f",
      cfg.composeFile,
      ...cfg.teardownArgs,
    ]);
    expect(() => composeArgs(cfg, "sideways")).toThrow(/DOCKER_PROOF_FAIL/);
  });

  it("proof:live consumes the one live-proof harness with substituted config", () => {
    const args = proofArgs(cfg);
    expect(cfg.proofCommand[0]).toBe("node");
    expect(args).toContain("scripts/ci/deploy/live-proof.mjs");
    expect(args).toContain(cfg.baseUrl);
    expect(args).toContain(cfg.evidencePath);
    expect(args).toContain(cfg.suites.join(","));
    expect(args.join(" ")).not.toMatch(/\{[a-zA-Z]+\}/);
  });

  it("missing config fails closed, no hardcoded fallback", () => {
    expect(() => loadDockerProofConfig("/nonexistent-root")).toThrow(
      /DOCKER_PROOF_FAIL/,
    );
  });

  it("health wait passes on ok and fails closed on timeout", async () => {
    const ok = await waitForHealth(cfg, {
      fetchFn: async () => ({ ok: true, status: 200 }),
      sleep: async () => {},
    });
    expect(ok.ok).toBe(true);
    let clock = 0;
    const bad = await waitForHealth(
      { ...cfg, healthTimeoutMs: 2000, healthPollMs: 1000 },
      {
        fetchFn: async () => ({ ok: false, status: 503 }),
        sleep: async () => {
          clock += 1000;
        },
        now: () => clock,
      },
    );
    expect(bad.ok).toBe(false);
    expect(bad.detail).toContain("/api/v2/health");
  });

  it("proof failure still tears down and verdict fails; absent cookie is named gap", async () => {
    const calls: string[] = [];
    const exec = (command: string, args: string[]) => {
      calls.push([command, ...args].join(" "));
      return { status: args.some((arg) => arg.includes("live-proof")) ? 1 : 0 };
    };
    const { verdict, evidence } = await runDockerProof(cfg, {
      root: "/tmp",
      exec,
      env: {},
      fetchFn: async () => ({ ok: true, status: 200 }),
      sleep: async () => {},
    });
    expect(verdict).toBe("fail");
    expect(evidence.signedInLeg).toBe("named-gap-8549-cookie-absent");
    expect(calls.some((call) => call.includes("down"))).toBe(true);
    expect(calls.some((call) => call.includes("live-proof.mjs"))).toBe(true);
  });
});

// Ported verbatim from retired manual tests/docker_miniflare_container.test.ts
// (#9152 generated equivalence: same assertions, generated family home).
describe("single-container Miniflare Docker packaging (#7443)", () => {
  it("externalizes all containerDev defaults cleanly in environment.config.json", () => {
    const cfg = loadContainerDevConfig(
      path.join(ROOT, "src/config/environment.config.json"),
      {},
    );
    expect(cfg.workerEntry).toBe("src/containerWorkerEntry.ts");
    expect(cfg.compatibilityDate).toBe("2026-10-30");
    expect(cfg.host).toBe("0.0.0.0");
    expect(cfg.port).toBe(8787);
    expect(cfg.persistPath).toBe(".wrangler/state");
    expect(cfg.healthcheckPath).toBe("/api/v2/health");
    expect(cfg.scheduledPath).toBe("/__scheduled");
    expect(cfg.migrateOnStart).toBe(true);
    // TEMPORARY owner-directed 2026-12-17 (#7882): crons off.
    expect(cfg.cronEnabled).toBe(false);
    expect(cfg.cronExpressions).toEqual([]);
    expect(cfg.passthroughEnvKeys).toContain("IAAA_FIELD_ENCRYPTION_KEY");
    expect(cfg.passthroughEnvKeys).toContain("FEATURE_FLAGS");
    // #7857: TEKHUB_URL must reach the worker env or the compose
    // override is dead config (resolvePlatformWorker reads c.env).
    expect(cfg.passthroughEnvKeys).toContain("TEKHUB_URL");
    expect(cfg.startupGate.readinessPath).toBe("/api/v2/health/ready");
    expect(cfg.startupGate.livenessPath).toBe("/api/v2/health");
    expect(cfg.passthroughEnvPrefixes).toContain("FEATURE_");
  });

  it("applies env overrides cleanly for container runtime configuration", () => {
    const cfg = loadContainerDevConfig(
      path.join(ROOT, "src/config/environment.config.json"),
      {
        HOST: "127.0.0.1",
        PORT: "9900",
        WRANGLER_PERSIST_PATH: "/data/state",
        SKIP_DB_MIGRATE: "true",
        CONTAINER_CRON_ENABLED: "0",
        CONTAINER_CRON_INTERVAL_SECONDS: "60",
      },
    );

    expect(cfg.host).toBe("127.0.0.1");
    expect(cfg.port).toBe(9900);
    expect(cfg.persistPath).toBe("/data/state");
    expect(cfg.migrateOnStart).toBe(false);
    expect(cfg.cronEnabled).toBe(false);
    expect(cfg.cronIntervalSeconds).toBe(60);
    expect(buildMigrateArgs(cfg)).toEqual([
      "node_modules/drizzle-kit/bin.cjs",
      "migrate",
    ]);
    expect(buildWranglerDevArgs(cfg, "/tmp/.dev.vars", {})).toEqual([
      getWranglerBin(),
      "dev",
      "src/containerWorkerEntry.ts",
      "--config",
      "wrangler.jsonc",
      "--ip",
      "127.0.0.1",
      "--port",
      "9900",
      "--persist-to",
      "/data/state",
      "--compatibility-date",
      "2026-10-30",
      "--test-scheduled",
      "--show-interactive-dev-session=false",
      "--local",
      "--env-file",
      "/tmp/.dev.vars",
    ]);
    expect(
      buildWranglerDevArgs(cfg, null, { CLOUDFLARE_API_TOKEN: "cf-tok" }),
    ).not.toContain("--local");
  });

  it("extracts allowlisted keys from .env.master.example and writes temp env file safely", () => {
    const keys = parseEnvTemplateKeys(path.join(ROOT, ".env.master.example"));
    expect(keys).toContain("SESSION_SECRET");
    expect(keys).toContain("APP_BASE_URL");

    const cfg = loadContainerDevConfig(
      path.join(ROOT, "src/config/environment.config.json"),
      {},
    );
    const written = writeRuntimeEnvFile(
      { ...cfg, devVarsTemplatePath: path.join(ROOT, ".env.master.example") },
      {
        SESSION_SECRET: "local-dev-secret-value",
        IAAA_FIELD_ENCRYPTION_KEY: "base64-key-value",
        FEATURE_AUTOPILOT: "0",
        FEATURE_FLAGS: '{"autopilot":false}',
        UNRELATED_OS_VAR: "ignored",
      },
    );
    expect(written).not.toBeNull();
    try {
      const content = readFileSync(written!.filePath, "utf8");
      expect(content).toContain('SESSION_SECRET="local-dev-secret-value"');
      expect(content).toContain('IAAA_FIELD_ENCRYPTION_KEY="base64-key-value"');
      expect(content).toContain('FEATURE_AUTOPILOT="0"');
      expect(content).toContain('FEATURE_FLAGS="{\\"autopilot\\":false}"');
      expect(content).not.toContain("UNRELATED_OS_VAR");
    } finally {
      if (written) rmSync(written.dir, { recursive: true, force: true });
    }
  });

  it("ships Dockerfile, .dockerignore, and docker-compose.yml configured for Windows-safe Miniflare persistence", () => {
    const dockerfile = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
    const dockerignore = readFileSync(path.join(ROOT, ".dockerignore"), "utf8");
    const compose = readFileSync(path.join(ROOT, "docker-compose.yml"), "utf8");

    expect(dockerfile).toContain("FROM node:26.15.0-trixie-slim");
    expect(dockerfile).toContain("ca-certificates");
    // Image build must not run gen:check: it scans docs/, excluded from
    // the build context (#8550/#8964); drift is a required CI gate.
    expect(dockerfile).toContain("npm run build:app");
    expect(dockerfile).not.toMatch(/RUN npm run build$/m);
    const pkgScripts = JSON.parse(
      readFileSync(path.join(ROOT, "package.json"), "utf8"),
    );
    expect(pkgScripts.scripts["build:app"]).toBe("vite build");
    expect(pkgScripts.scripts.build).toContain("gen:check");
    expect(dockerfile).toContain(
      'CMD ["node", "scripts/docker/docker-entrypoint.mjs"]',
    );
    // Runtime stage must carry the env template: the entrypoint derives its
    // Compose/.dev.vars allowlist from it, so dropping it silently empties
    // secret bindings (SESSION_SECRET HMAC length-0 regression, 2026-12-15).
    expect(dockerfile).toContain("/app/.env.master.example");

    expect(dockerignore).toMatch(/^\*$/m);
    expect(dockerignore).toContain("!src/**");
    expect(dockerignore).toContain("!scripts/**");
    expect(dockerignore).toContain("!.dev.vars.example");
    expect(dockerignore).toContain("!.env.master.example");
    // #8550: the seed manifest lives in SupraKno seeds/ under src/** —
    // no docs/ carve-out may return to the build context.
    expect(dockerignore).not.toContain("knowledge-corpus-seed-manifest");
    expect(dockerignore).not.toMatch(/^!docs/m);
    expect(dockerignore).not.toMatch(/^!node_modules/m);
    expect(dockerignore).not.toMatch(/^!\.wrangler/m);
    expect(dockerignore).not.toMatch(/^!\.dev\.vars$/m);

    expect(compose).toContain("suprahub_wrangler_state:/app/.wrangler/state");
    expect(compose).toContain("required: false");
    expect(
      existsSync(path.join(ROOT, "scripts/docker/docker-entrypoint.mjs")),
    ).toBe(true);
  });

  it("allowlists every external file/folder imported by src/ and scripts/ in .dockerignore (#7474)", () => {
    const dockerignore = readFileSync(path.join(ROOT, ".dockerignore"), "utf8");
    const allowedPrefixes = ["config/"];
    const allowedExactFiles = new Set<string>([]);

    const collectExternal = (dir: string): string[] => {
      const found: string[] = [];
      for (const entry of readdirSync(path.join(ROOT, dir), {
        withFileTypes: true,
      })) {
        const rel = `${dir}/${entry.name}`;
        if (entry.isDirectory()) {
          found.push(...collectExternal(rel));
        } else if (/\.(ts|tsx|mjs|js)$/.test(entry.name)) {
          const text = readFileSync(path.join(ROOT, rel), "utf8");
          for (const match of text.matchAll(
            /(?:from\s+|import\()["']((?:\.\.\/)+[^"']+)["']/g,
          )) {
            const resolved = path.posix.normalize(
              path.posix.join(path.posix.dirname(rel), match[1]),
            );
            // Generator templates emit imports for their generated
            // home (e.g. scripts/ci/enrollment/generate-*.ts ->
            // ../../../../scripts/...); re-root those before judging.
            const rerooted = resolved.replace(/^(\.\.\/)+/, "");
            if (
              !rerooted.startsWith("src/") &&
              !rerooted.startsWith("scripts/")
            ) {
              found.push(rerooted);
            }
          }
        }
      }
      return found;
    };

    const externalRefs = [
      ...new Set([...collectExternal("src"), ...collectExternal("scripts")]),
    ];
    for (const ref of externalRefs) {
      const covered =
        allowedExactFiles.has(ref) ||
        allowedPrefixes.some((prefix) => ref.startsWith(prefix));
      expect(covered, `Missing .dockerignore allowlist entry for ${ref}`).toBe(
        true,
      );
      if (allowedExactFiles.has(ref)) {
        expect(dockerignore).toContain(`!${ref}`);
      } else {
        const topDir = ref.split("/")[0];
        expect(dockerignore).toContain(`!${topDir}/**`);
      }
    }
  });

  it("runtime stage copies every .dockerignore-whitelisted path — single-stage parity (#7763)", () => {
    // Regression class: the multi-stage conversion (2026-12-14) replaced
    // `COPY . .` with an explicit runtime copy list and silently dropped
    // .env.master.example, emptying secret bindings. The .dockerignore
    // whitelist IS the former single-stage image contents, so every
    // whitelisted path must reach the runtime stage. A future whitelist
    // entry that is genuinely build-only must be added to EXEMPT with a
    // named reason — never dropped silently.
    const EXEMPT = new Map<string, string>([]);
    const dockerfile = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
    const dockerignore = readFileSync(path.join(ROOT, ".dockerignore"), "utf8");

    const whitelisted = dockerignore
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.startsWith("!"))
      .map((line) => line.slice(1).replace(/\/\*\*$/, ""));

    const runtimeStage = dockerfile.slice(dockerfile.lastIndexOf("\nFROM "));
    const runtimeSources = new Set<string>();
    for (const line of runtimeStage.split(/\r?\n/)) {
      const match = line.trim().match(/^COPY\s+(?:--from=\S+\s+)?(.+)$/);
      if (!match) continue;
      const parts = match[1].trim().split(/\s+/);
      for (const source of parts.slice(0, -1)) {
        runtimeSources.add(source.replace(/^\/app\//, "").replace(/^\.\//, ""));
      }
    }

    for (const entry of whitelisted) {
      if (EXEMPT.has(entry)) continue;
      const covered =
        runtimeSources.has(entry) ||
        [...runtimeSources].some((source) => entry.startsWith(`${source}/`));
      expect(
        covered,
        `.dockerignore whitelists ${entry} but the runtime stage never copies it`,
      ).toBe(true);
    }

    // Build output and runtime scaffolding the single-stage image also had.
    expect(runtimeSources.has("dist")).toBe(true);
    expect(runtimeStage).toContain("npm ci --omit=dev --include=optional");
    expect(runtimeStage).toContain("workerd-linux-");
    expect(runtimeStage).toContain("mkdir -p /app/.wrangler/state");
    expect(runtimeStage).toContain("HEALTHCHECK");
    expect(runtimeStage).toContain("EXPOSE 8787");

    // --omit=dev is safe only while the runtime entry paths import nothing
    // beyond Node builtins and production dependencies (wrangler).
    const pkg = JSON.parse(
      readFileSync(path.join(ROOT, "package.json"), "utf8"),
    );
    expect(pkg.dependencies).toHaveProperty("wrangler");
    // Follow relative imports transitively (entrypoint -> ../ci/db-evolution.mjs,
    // #8399): every reachable file may import only Node builtins, relative
    // paths inside the copied scripts/ tree, or production dependencies.
    const visited = new Set<string>();
    const queue = ["scripts/docker/docker-entrypoint.mjs"];
    while (queue.length > 0) {
      const entryPath = queue.pop() as string;
      if (visited.has(entryPath)) continue;
      visited.add(entryPath);
      const text = readFileSync(path.join(ROOT, entryPath), "utf8");
      for (const match of text.matchAll(
        /(?:from\s+|import\()["']([^"']+)["']/g,
      )) {
        const spec = match[1];
        if (spec.startsWith("./") || spec.startsWith("../")) {
          const resolved = path.posix.normalize(
            path.posix.join(path.posix.dirname(entryPath), spec),
          );
          expect(
            resolved.startsWith("scripts/"),
            `${entryPath} imports ${spec} outside copied scripts/ tree`,
          ).toBe(true);
          queue.push(resolved);
        } else {
          expect(
            spec.startsWith("node:") || spec in pkg.dependencies,
            `${entryPath} imports ${spec} — must be a production dependency for --omit=dev`,
          ).toBe(true);
        }
      }
    }
  });

  it("no legacy-peer-deps bridge: Docker npm ci resolves explicit deps (#7960)", () => {
    // Regression 2026-12-18: @rjsf/fluentui-rc peer-required
    // @fluentui/react-migration-v0-v9 -> northstar React <=17 vs app
    // React 19; .npmrc legacy-peer-deps masked it locally and Docker
    // `npm ci --omit=dev` failed ERESOLVE. Owner direction: remove the
    // bridge, never copy it into Docker. Native Fluent v9 widgets in
    // the seam replace the theme.
    const pkg = JSON.parse(
      readFileSync(path.join(ROOT, "package.json"), "utf8"),
    );
    const deps = { ...pkg.dependencies, ...pkg.devDependencies };
    expect(deps).not.toHaveProperty("@rjsf/fluentui-rc");
    expect(deps).not.toHaveProperty("@fluentui/react-migration-v0-v9");
    expect(deps).toHaveProperty("@rjsf/core");
    const npmrcPath = path.join(ROOT, ".npmrc");
    if (existsSync(npmrcPath)) {
      expect(readFileSync(npmrcPath, "utf8")).not.toContain("legacy-peer-deps");
    }
    const dockerfile = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
    expect(dockerfile).not.toContain("legacy-peer-deps");
    expect(dockerfile).toContain("npm ci --omit=dev --include=optional");
  });

  it("every wrangler config compose references is whitelisted and copied into runtime (#7826 tekhub ENOENT)", () => {
    // Regression 2026-12-16: tekhub service ran
    // `wrangler dev -c wrangler.tekhub.jsonc` but the config was in
    // neither .dockerignore whitelist nor Dockerfile runtime COPY,
    // so tekhub-miniflare crash-looped ENOENT /app/wrangler.tekhub.jsonc.
    const dockerfile = readFileSync(path.join(ROOT, "Dockerfile"), "utf8");
    const dockerignore = readFileSync(path.join(ROOT, ".dockerignore"), "utf8");
    const compose = readFileSync(path.join(ROOT, "docker-compose.yml"), "utf8");
    const configs = [
      ...new Set(
        [...compose.matchAll(/wrangler[\w.-]*\.jsonc/g)].map((m) => m[0]),
      ),
    ];
    expect(configs).toContain("wrangler.tekhub.jsonc");
    const runtimeStage = dockerfile.slice(dockerfile.lastIndexOf("\nFROM "));
    for (const cfg of configs) {
      expect(
        dockerignore,
        `${cfg} missing from .dockerignore whitelist`,
      ).toContain(`!${cfg}`);
      expect(
        runtimeStage,
        `${cfg} missing from Dockerfile runtime COPY`,
      ).toContain(`/app/${cfg}`);
      expect(existsSync(path.join(ROOT, cfg))).toBe(true);
    }
  });
});
