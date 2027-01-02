// @generated zero-DO boundary contract (#7772 census shrink),
// verified by scripts/supraops/generated-tests.mjs in SupraOps QA:
// assertions carried verbatim, titles preserved, from retired flat
// tests/queues_zero_do_6931.test.ts and
// tests/workflows_zero_do_6929.test.ts, deleted same PR.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

describe("#6931 unidirectional DO boundary: queue consumers make zero DO calls", () => {
  it("handleQueueBatch in src/server/routes/queue.ts contains no actorGateway or DO namespace calls", () => {
    const queueSrc = readFileSync("src/server/routes/queue.ts", "utf8");
    const start = queueSrc.indexOf("export async function handleQueueBatch");
    expect(start).toBeGreaterThan(-1);
    const queueBatchBody = queueSrc.slice(start);
    expect(queueBatchBody).not.toMatch(/\bactorGateway\.(stub|dispatch)\b/);
    expect(queueBatchBody).not.toMatch(/\.idFromName\(|\.idFromString\(/);
    expect(queueBatchBody).not.toMatch(/\bSCREENER_AGENT\b/);
    expect(queueBatchBody).not.toMatch(/\bORCHESTRATOR_AGENT\b/);
    expect(queueBatchBody).not.toMatch(/\bSCHEDULED_AGENT\b/);
  });
});

describe("#6929 Workflows zero-DO boundary", () => {
  it("src/supra/supraflo/workflows/ contains zero actorGateway calls or DO namespace usages", () => {
    const walkTs = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? walkTs(`${dir}/${e.name}`)
          : e.name.endsWith(".ts")
            ? [`${dir}/${e.name}`]
            : [],
      );
    for (const file of walkTs("src/supra/supraflo/workflows")) {
      const src = readFileSync(file, "utf8");
      expect(src).not.toContain("actorGateway");
      expect(src).not.toContain("cloudflareActorGateway");
    }
  });
});
