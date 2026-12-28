#!/usr/bin/env node
/**
 * @deprecated Issue #7654 — retired, superseded by src/supra/supraflo/seeds/catalogueDefinitions.ts. Migration is DDL-only; the
 * seeding job inserts catalogue definitions empty->insert with
 * verified counts (src/supra/supraflo/seeds/catalogueDefinitions.ts).
 * No generated seed SQL exists. Kept in place per the no-deletion
 * rule (gitops §22); running it refuses by name.
 */
console.error(
  "GENERATE_JOB_DEFINITION_SEEDS_RETIRED: #7654 migration is DDL-only; seeding inserts definitions. Nothing to generate.",
);
process.exit(1);
