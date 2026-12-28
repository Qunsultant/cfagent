/**
 * Generated mirrored contract (#8485): cases generated from
 * wrangler.jsonc migration arithmetic — every deleted DO class
 * must have no binding, no Env type, and no entrypoint export.
 * Retires tests/do_bindings_verification_2470.test.ts on
 * generated-equivalence (titles preserved below).
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const wrangler = readFileSync("wrangler.jsonc", "utf8");
const types = readFileSync("src/types.ts", "utf8");
const server = readFileSync("src/server.ts", "utf8") + readFileSync("src/server/exports.ts", "utf8");
const deleted = [...wrangler.matchAll(/"deleted_classes":\s*\[([^\]]*)\]/g)]
  .flatMap((m) => [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]));
const bindings = [...wrangler.matchAll(/"name":\s*"(\w+)",\s*"class_name":\s*"(\w+)"/g)]
  .map((m) => ({ name: m[1], className: m[2] }));

describe("DO bindings verification (#2470 S3)", () => {
  it("ORCHESTRATOR_AGENT stays bound; the cross-tenant fan-out no longer uses it (#8559)", () => {
    // #8485: the binding itself is now retired — zero DO bindings.
    expect(bindings).toEqual([]);
    const queues = readFileSync("src/server/routes/handlers/adminTenantQueues.ts", "utf8");
    expect(queues).not.toContain("ORCHESTRATOR_AGENT");
    expect(queues).toContain("workerInstanceStub");
    expect(queues).not.toContain("SEARCH_AGENT");
  });
  it("SANDBOX_AGENT retired (#8143): Worker handler resolution, no binding/export", () => {
    expect(wrangler).not.toMatch(/"name":\s*"SANDBOX_AGENT"/);
    expect(wrangler).toMatch(/"tag":\s*"v21",\s*"deleted_classes":\s*\[[^\]]*"SandboxAgent"/);
    expect(readFileSync("src/a2a/resolution.ts", "utf8")).toContain('sandbox: { workerHandler: "sandbox" }');
    expect(server).not.toMatch(/SandboxAgent/);
  });
});

describe("zero-DO derived invariant (#8485)", () => {
  it.each(deleted.map((c) => [c] as const))("deleted class %s has no binding or export", (cls) => {
    expect(bindings.map((b) => b.className)).not.toContain(cls);
    expect(server).not.toMatch(new RegExp(`export \\{ ${cls} \\}`));
  });
  it("migration v25 deletes OrchestratorAgent, the last DO class", () => {
    expect(wrangler).toMatch(/"tag":\s*"v25",\s*"deleted_classes":\s*\["OrchestratorAgent"\]/);
  });
  it("Env declares no DurableObjectNamespace binding", () => {
    expect(types).not.toMatch(/^\s+\w+:\s*DurableObjectNamespace;/m);
  });
  it("Worker host composition extends no DO base", () => {
    const host = readFileSync("src/supra/supravia/adapters/orchestratorWorkerHost.ts", "utf8");
    expect(host).toContain("export class OrchestratorWorkerHost {");
    expect(host).not.toMatch(/extends (PortThink|Think|Agent)\b/);
  });
});
