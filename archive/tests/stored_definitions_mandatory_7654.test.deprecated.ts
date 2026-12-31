// @deprecated superseded-by: tests/supra/suprakit/component/definition-validator.generated.contract.small.i2.test.ts
// Archived losslessly (issue #9162); preserved contents below, do not run or extend.
// | // @vitest-environment node
// | /**
// |  * Issue #7654 — stored definitions are mandatory: files are the
// |  * seed source, D1 holds pristine definition rows, instance FK
// |  * (job_id, run_definition_version) requires the parent row.
// |  * File-only (switch OFF) broke seeding Run Now in owner Docker.
// |  * The switch is retired: resolution is always stored-definitions.
// |  */
// | import { describe, expect, it } from "vitest";
// | import { FEED_JOB_DEFAULTS } from "@supra/tap";
// | import { resolveFeedJobConfig } from "@supra/tap";
// | 
// | describe("#7654 stored definitions mandatory", () => {
// |   it("file default is stored definitions ON", () => {
// |     expect(FEED_JOB_DEFAULTS.useStoredDefinitions).toBe(true);
// |   });
// |   it("env OFF cannot re-enable file-only definitions", () => {
// |     const config = resolveFeedJobConfig(
// |       { FEED_JOB_USE_STORED_DEFINITIONS: "false" },
// |       [],
// |     );
// |     expect(config.useStoredDefinitions).toBe(true);
// |   });
// | });
