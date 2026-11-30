import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

describe("#6931 unidirectional DO boundary: queue consumers make zero DO calls", () => {
  it("handleQueueBatch in src/server/routes/queue.ts contains no actorGateway or DO namespace calls", () => {
    const queueSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/server/routes/queue.ts"),
      "utf8",
    );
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
