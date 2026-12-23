import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createTekhubApp } from "../src/platforms/tekhub/worker";
import {
  callPlatformDoor,
  listPlatformWorkers,
  resolvePlatformWorker,
} from "../src/platforms/suprahub/contractClient";

describe("SupraPod platform workers (#7631)", () => {
  it("tekhub worker serves health with its capabilities", async () => {
    const res = await createTekhubApp().request("/health");
    expect(res.status).toBe(200);
    const body = (await res.json()) as { platform: string; capabilities: string[] };
    expect(body.platform).toBe("tekhub");
    expect(body.capabilities).toContain("SupraPub");
  });

  it("tekhub worker serves the SupraPub door catalogue", async () => {
    const res = await createTekhubApp().request("/api/v2/pub/door");
    expect(res.status).toBe(200);
  });

  it("registry resolves tekhub internal, env override wins", () => {
    expect(listPlatformWorkers().map((w) => w.platform)).toEqual(["tekhub"]);
    expect(resolvePlatformWorker("tekhub").baseUrl).toBe("http://tekhub:8788");
    expect(resolvePlatformWorker("tekhub", { TEKHUB_URL: "http://localhost:9999/" }).baseUrl).toBe(
      "http://localhost:9999",
    );
    expect(() => resolvePlatformWorker("sechub")).toThrow(/platform_worker_not_registered/);
  });

  it("contract client calls the registered door path", async () => {
    const seen: string[] = [];
    const stub = (async (url: string) => {
      seen.push(url);
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    }) as typeof fetch;
    const { status } = await callPlatformDoor("tekhub", "SupraPub", {}, stub);
    expect(status).toBe(200);
    expect(seen).toEqual(["http://tekhub:8788/api/v2/pub/door"]);
  });

  it("compose: tekhub internal only, suprahub the one published entry", () => {
    const compose = readFileSync("docker-compose.yml", "utf8");
    // TEMPORARY owner-directed #7882: tekhub commented out, one
    // platform (suprahub only). Pin commented definition + no
    // active service / TEKHUB_URL / depends_on.
    expect(compose).not.toContain("\n  tekhub:");
    expect(compose).not.toContain("TEKHUB_URL=http://tekhub:8788");
    const tekhub = compose.split("#   tekhub:")[1]?.split("\n  drizzle-gateway:")[0] ?? "";
    expect(tekhub).toContain("wrangler.tekhub.jsonc");
    expect(tekhub).not.toContain("ports:");
  });
});
