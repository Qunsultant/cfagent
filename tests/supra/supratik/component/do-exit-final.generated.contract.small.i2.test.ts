/**
 * Generated mirrored contract (#8485): cases generated from
 * wrangler.jsonc deleted_classes — the SupraTik Worker runtime
 * dereferences no retired DO binding.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { RESEARCH_TASK_HEARTBEAT_MS } from "../../../../src/supra/supravia/adapters/orchestratorWorkerHost";

const wrangler = readFileSync("wrangler.jsonc", "utf8");
const deleted = [...wrangler.matchAll(/"deleted_classes":\s*\[([^\]]*)\]/g)]
  .flatMap((m) => [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]));
const research = readFileSync("src/supra/supratik/doors/research.ts", "utf8");

describe("SupraTik zero-DO (#8485)", () => {
  it.each(deleted.map((c) => [c] as const))("research door dereferences no %s binding", (cls) => {
    expect(research).not.toContain(`env.${cls.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase()}`);
  });
  it("research heartbeat constant is served by the Worker host", () => {
    expect(RESEARCH_TASK_HEARTBEAT_MS).toBeGreaterThan(0);
    expect(research).toContain("orchestratorWorkerHost");
  });
});
