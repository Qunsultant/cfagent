#!/usr/bin/env node
/**
 * DB evolution entrypoint (#8399, #9035, #9153): one mechanism, owned by
 * scripts/data/apply-baseline.mjs (CDO baseline surface). This file
 * is only the CI/Docker entrypoint — no second copy of recover() or CLI.
 */
import { runCli } from "../data/apply-baseline.mjs";

export * from "../data/apply-baseline.mjs";

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  try {
    runCli();
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
