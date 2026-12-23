/**
 * Issue #3837 — listSchedules must never hand the panel a non-array.
 *
 * The rendered-page gate caught this: in vite dev the SPA fallback
 * answers /api/schedules with index.html (200), so the JSON parse
 * fails to {} and the old `data.schedules || data || []` returned that
 * {} as the "list". SchedulesPanel then crashed on `schedules.filter`
 * instead of showing its error state. A payload that is not an array
 * (and carries no schedules array) is a malformed response: the
 * wrapper throws, so the caller renders its error state.
 *
 * The schedule wrappers moved to the typed v2 client (#7390 slice 6);
 * the guard lives in listSchedules itself (apiTyped casts the parsed
 * JSON, it does not validate the shape — SW-58), so the pin mocks the
 * typed client's GET seam.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { listSchedules } from "../src/client/jobsApi";

vi.mock("../src/client/v2/apiClient", () => ({
  platformApiClient: { GET: vi.fn() },
}));
import { platformApiClient } from "../src/client/v2/apiClient";

const mockedGet = vi.mocked(platformApiClient.GET);

function respond(body: unknown, ok = true, status = 200) {
  return {
    data: ok ? body : undefined,
    error: ok ? undefined : body,
    response: { ok, status },
  } as never;
}

describe("listSchedules malformed payload (#3837)", () => {
  beforeEach(() => {
    mockedGet.mockReset();
  });

  it("throws on the vite SPA-fallback shape: 200 with a {} body (no schedules, not an array)", async () => {
    mockedGet.mockResolvedValue(respond({}));
    await expect(listSchedules()).rejects.toThrow("malformed schedules response");
  });

  it("throws when schedules is present but not an array", async () => {
    mockedGet.mockResolvedValue(respond({ schedules: { id: "x" } }));
    await expect(listSchedules()).rejects.toThrow("malformed schedules response");
  });

  it("returns the schedules array when the server wraps it", async () => {
    const rows = [{ id: "a" }, { id: "b" }];
    mockedGet.mockResolvedValue(respond({ schedules: rows }));
    await expect(listSchedules()).resolves.toMatchObject(rows);
  });

  it("returns a bare array body as-is", async () => {
    const rows = [{ id: "a" }];
    mockedGet.mockResolvedValue(respond(rows));
    await expect(listSchedules()).resolves.toMatchObject(rows);
  });

  it("still throws the service error on a non-OK response", async () => {
    mockedGet.mockResolvedValue(respond({ error: "boom" }, false, 500));
    await expect(listSchedules()).rejects.toThrow("boom");
  });
});
