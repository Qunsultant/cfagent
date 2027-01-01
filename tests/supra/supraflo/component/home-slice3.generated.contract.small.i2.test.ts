/** Mirrored generated contract suite (#8831): retired flat tests/supraflo_home_slice3_7948.test.ts, titles preserved. */
import { describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
describe("supraflo home slice3 #7948", () => {
  it("stage transport/consumers live in capability home adapters, not workflows", () => {
    for (const f of [
      "stageQueueTransport",
      "stageBoundaryEmitter",
      "stageReportConsumer",
      "stageReportProduction",
      "stageTabularConsumer",
      "stageRunnerCheckpointAdapter",
    ]) {
      expect(existsSync(`src/supra/supraflo/adapters/${f}.ts`)).toBe(true);
      expect(existsSync(`src/supra/supraflo/workflows/${f}.ts`)).toBe(false);
    }
  });
});
