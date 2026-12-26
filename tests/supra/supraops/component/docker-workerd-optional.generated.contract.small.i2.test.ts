/**
 * Generated mirrored contract (#8679, #8735, #8738): every Docker image that
 * runs wrangler/workerd installs optional dependencies explicitly,
 * fails the image build if the platform workerd binary is absent, and
 * installs through the shared BuildKit npm cache mount with fetch and
 * install retries so a network reset resumes from cache instead of
 * losing the whole build.
 * Cases derived from the Dockerfiles in the repo root — a new
 * Dockerfile* running npm ci without --include=optional fails here.
 */
import { describe, expect, it } from "vitest";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "../../../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const dockerfiles = readdirSync(".")
  .filter((name) => name === "Dockerfile" || name.startsWith("Dockerfile."))
  .sort();

describe("docker workerd optional dependency (#8679)", () => {
  it("finds the Docker images", () => {
    expect(dockerfiles).toContain("Dockerfile");
    expect(dockerfiles).toContain("Dockerfile.hub");
  });

  for (const name of dockerfiles) {
    it(`${name}: every npm ci includes optional deps`, () => {
      const text = readFileSync(name, "utf8");
      const installs = text.match(/npm ci[^\n']*/g) ?? [];
      expect(installs.length).toBeGreaterThan(0);
      for (const line of installs) {
        expect(line, `${name}: ${line}`).toContain("--include=optional");
      }
    });

    it(`${name}: every npm ci uses the shared cache mount with retries (#8735)`, () => {
      const text = readFileSync(name, "utf8");
      const installs = text.match(/npm ci[^\n']*/g) ?? [];
      const mounts =
        text.match(
          /RUN --mount=type=cache,id=cfagent-npm,target=\/root\/\.npm,sharing=locked/g,
        ) ?? [];
      expect(mounts.length).toBe(installs.length);
      for (const line of installs) {
        expect(line, `${name}: ${line}`).toContain("--prefer-offline");
        expect(line, `${name}: ${line}`).toContain("--fetch-retries=");
        expect(line, `${name}: ${line}`).toContain("--fetch-timeout=");
      }
      const loops = text.match(/for attempt in 1 2 3/g) ?? [];
      expect(loops.length).toBe(installs.length);
      // #8738 regression: RUN shell form already runs under sh -c;
      // an inner sh -c with escaped dollars is a dash syntax error
      // (owner build 2026-12-25) and must never return.
      expect(text).not.toContain("sh -c 'for attempt");
      expect(text).not.toContain("\\$attempt");
      expect(text).not.toContain("\\$((");
      const backoffs = text.match(/sleep \$\(\(attempt \* 15\)\)/g) ?? [];
      expect(backoffs.length).toBe(installs.length);
    });

    it(`${name}: runtime fails build if workerd platform binary absent`, () => {
      const text = readFileSync(name, "utf8");
      const runtime = text.slice(text.lastIndexOf("\nFROM "));
      expect(runtime).toContain("@cloudflare/workerd-linux-");
      expect(runtime).toContain("process.exit(1)");
    });
  }
});

// Retired manual equivalent: tests/hub_image_packaging.test.ts
// (per-hub packaging pin) folded in on generated equivalence (#8679).
describe("per-hub Docker image packaging (Dockerfile.hub)", () => {
  const dockerfile = read("Dockerfile.hub");
  const runtimeStage = dockerfile.split(/AS runtime/i)[1] ?? "";

  it("is parameterized by hub config and port, defaulting to tekhub", () => {
    expect(dockerfile).toContain("ARG HUB_CONFIG=wrangler.tekhub.jsonc");
    expect(dockerfile).toContain("ARG HUB_PORT=8788");
  });

  it("bundles only the hub entry in the build stage", () => {
    expect(dockerfile).toContain("wrangler deploy --dry-run");
    expect(dockerfile).toContain('--outdir /bundle -c "$HUB_CONFIG"');
  });

  it("runtime stage copies only the bundle and its generated config", () => {
    const copies = runtimeStage
      .split("\n")
      .filter((line) => line.startsWith("COPY --from=build"));
    expect(copies).toEqual([
      "COPY --from=build /bundle ./bundle",
      "COPY --from=build /bundle-config/wrangler.hub.jsonc ./wrangler.hub.jsonc",
    ]);
    for (const wholePlatform of ["./src", "./docs", "./dist", "./config", "./generated", "./evaluations", "./public", "./scripts"]) {
      expect(runtimeStage).not.toContain(wholePlatform);
    }
  });

  it("compose tekhub builds the per-hub image, suprahub keeps the platform image", () => {
    const compose = read("docker-compose.yml");
    // TEMPORARY owner-directed #7882: tekhub commented out, one
    // platform. Pin the commented per-hub definition so re-enable
    // restores the slim image, and no active tekhub service exists.
    expect(compose).not.toContain("\n  tekhub:");
    const tekhub = compose.split("#   tekhub:")[1] ?? "";
    expect(tekhub).toContain("dockerfile: Dockerfile.hub");
    expect(tekhub).toContain("HUB_CONFIG: wrangler.tekhub.jsonc");
    const suprahub = compose.split("\n  suprahub:")[1]?.split("\n  ollama:")[0] ?? "";
    expect(suprahub).toContain("dockerfile: Dockerfile");
    expect(suprahub).not.toContain("Dockerfile.hub");
  });

  it("every hub in config/hub-image.json has an entry, config and bundle budget", () => {
    const cfg = JSON.parse(read("config/hub-image.json")) as {
      hubs: Record<string, { wranglerConfig: string; entry: string; port: number; maxBundleKiB: number }>;
    };
    expect(Object.keys(cfg.hubs)).toContain("tekhub");
    for (const hub of Object.values(cfg.hubs)) {
      expect(existsSync(path.join(ROOT, hub.wranglerConfig))).toBe(true);
      expect(existsSync(path.join(ROOT, hub.entry))).toBe(true);
      expect(read(hub.wranglerConfig)).toContain(hub.entry);
      expect(hub.maxBundleKiB).toBeGreaterThan(0);
      expect(hub.port).toBeGreaterThan(0);
    }
  });

  it(".dockerignore whitelists the tekhub wrangler config the bundle needs", () => {
    expect(read(".dockerignore")).toContain("!wrangler.tekhub.jsonc");
  });
});
