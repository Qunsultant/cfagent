/**
 * Generated mirrored contract (#8477): cases generated from
 * wrangler.jsonc — bound DO classes must equal migration
 * arithmetic, Env DurableObjectNamespace fields, entrypoint
 * exports, and registry bindings. All derived, no hand list.
 */
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";

const wrangler = readFileSync("wrangler.jsonc", "utf8");
const bindings = [...wrangler.matchAll(/"name":\s*"(\w+)",\s*"class_name":\s*"(\w+)"/g)].map(
  (m) => ({ name: m[1], className: m[2] }),
);
const created = new Set<string>();
const renamedTo = new Set<string>();
const removed = new Set<string>();
for (const m of wrangler.matchAll(
  /"(new_sqlite_classes|new_classes|deleted_classes)":\s*\[([^\]]*)\]/g,
)) {
  for (const c of m[2].matchAll(/"(\w+)"/g)) {
    if (m[1] === "deleted_classes") removed.add(c[1]);
    else created.add(c[1]);
  }
}
for (const m of wrangler.matchAll(
  /"renamed_classes":\s*\[\{\s*"from":\s*"(\w+)",\s*"to":\s*"(\w+)"/g,
)) {
  removed.add(m[1]);
  renamedTo.add(m[2]);
}
const migrationClasses = new Set([...created, ...renamedTo].filter((c) => !removed.has(c)));
const types = readFileSync("src/types.ts", "utf8");
const envFields = [...types.matchAll(/^\s+(\w+):\s*DurableObjectNamespace;/gm)].map((m) => m[1]);
const server =
  readFileSync("src/server.ts", "utf8") + readFileSync("src/server/exports.ts", "utf8");
const registry = readFileSync("src/agents/registry.ts", "utf8");
const registryBindings = [...registry.matchAll(/bindings:\s*\[([^\]]*)\]/g)].flatMap((m) =>
  [...m[1].matchAll(/"(\w+)"/g)].map((x) => x[1]),
);

describe("derived DO consistency (#8477)", () => {
  it("bound classes equal migration arithmetic", () => {
    expect(new Set(bindings.map((b) => b.className))).toEqual(migrationClasses);
  });
  it("binding names equal Env DurableObjectNamespace fields", () => {
    expect(new Set(bindings.map((b) => b.name))).toEqual(new Set(envFields));
  });
  it("binding names equal registry bindings", () => {
    expect(new Set(bindings.map((b) => b.name))).toEqual(new Set(registryBindings));
  });
  it.each(bindings.map((b) => [b.className] as const))(
    "bound class %s is exported from the entrypoint",
    (cls) => {
      expect(server).toMatch(new RegExp(`export \\{[^}]*${cls}`));
    },
  );
  it("zero Durable Object bindings remain", () => {
    expect(bindings).toEqual([]);
  });
});

/**
 * #7531 DO adapter retire shrink pin, carried verbatim from retired
 * flat tests/do_adapter_retire_shrink_7531.test.ts (check r census
 * shrink, #8947): live DO adapter set may only shrink; baseline
 * empty is the done state. A new doSqlite adapter fails this pin.
 */
describe("#7531 DO adapter retire shrink pin", () => {
  it("live DO adapter set only shrinks", () => {
    const current = readdirSync("src/data")
      .filter((f) => /^doSqlite.*Adapter\.ts$/.test(f))
      .map((f) => `src/data/${f}`);
    expect(
      current.filter((f) => !new Set<string>([]).has(f)),
      "new DO adapters are forbidden",
    ).toEqual([]);
  });
});

