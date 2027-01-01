#!/usr/bin/env node
// Compatibility entrypoint; generation is implemented once in TypeScript.
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "../..");
const generator = resolve(root, "scripts/generate/generate-broker-contract-tests.ts");
const result = spawnSync(process.execPath, [generator, ...process.argv.slice(2)], {
  stdio: "inherit",
});

if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
