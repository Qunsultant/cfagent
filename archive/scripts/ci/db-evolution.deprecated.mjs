// @deprecated superseded-by: scripts/data/apply-baseline.mjs
#!/usr/bin/env node
/**
 * DB evolution entrypoint (#8399, #9035): one mechanism, owned by
 * scripts/data/apply-baseline.mjs (CDO baseline surface). This file
 * is only the CI/Docker entrypoint — no second copy of recover().
 */
import { evolve, proof } from "../data/apply-baseline.mjs";

export * from "../data/apply-baseline.mjs";

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop())) {
  try {
    if (process.argv.includes("--proof")) {
      for (const l of proof()) console.log(`DB_EVOLUTION_PROOF ${l}`);
      console.log("DB_EVOLUTION_PASS");
    } else if (process.argv[2]) console.log(JSON.stringify(evolve(process.argv[2])));
    else {
      console.error("usage: db-evolution.mjs --proof | <dbFile>");
      process.exit(2);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
