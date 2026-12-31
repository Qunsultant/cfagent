import { describe, it, expect } from "vitest";
import { resolveCaptureUserLogin   } from "@supra/tap/data/ports/providerCapturePorts";
import {
  createD1ProviderCaptureDb,
  D1ProviderCaptureAdapter  } from "@supra/tap/data/adapters/d1ProviderCaptureAdapter";
import { FakeD1Database } from "./helpers/fakeD1";

describe("Require userLogin on mas_data_captures (#4617)", () => {
  it("resolves non-null userLogin from explicit user, tenant fallback, or system", () => {
    expect(resolveCaptureUserLogin("alice", "tenant-a")).toBe("alice");
    expect(resolveCaptureUserLogin("  bob  ", "tenant-a")).toBe("bob");
    expect(resolveCaptureUserLogin(null, "tenant-a")).toBe("tenant-a");
    expect(resolveCaptureUserLogin("", "tenant-a")).toBe("tenant-a");
    expect(resolveCaptureUserLogin(null, "primary")).toBe("system");
    expect(resolveCaptureUserLogin(undefined, undefined)).toBe("system");
  });

  it("writes non-null user_login on every new capture INSERT (D1, #7530)", async () => {
    const db = new FakeD1Database();
    const store = new D1ProviderCaptureAdapter(
      createD1ProviderCaptureDb(db as never),
    );
    const record = await store.recordFetchFailure({
      providerId: "fmp" as never,
      capability: "quotes" as never,
      requestParams: { symbol: "AAPL" },
      runId: "run-4617",
      tenantId: "tenant-acme",
      userLogin: null,
      kind: "network" as never,
      message: "boom",
      fetchedAt: "2026-11-16T00:00:00.000Z",
    });
    expect(record.userLogin).toBe("tenant-acme");
    const row = db.sqlite
      .prepare("SELECT user_login FROM agent_data_captures WHERE id = ?")
      .get(record.id) as { user_login: string };
    expect(row.user_login).toBe("tenant-acme");
  });
});
