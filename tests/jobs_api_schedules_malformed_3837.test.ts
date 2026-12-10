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
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { listSchedules } from "../src/client/jobsApi";

vi.mock("../src/client/apiFetch", () => ({
  apiFetch: vi.fn(),
}));
import { apiFetch } from "../src/client/apiFetch";

const mockedFetch = vi.mocked(apiFetch);

function respond(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as unknown as Response;
}

describe("listSchedules malformed payload (#3837)", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
  });

  it("throws on the vite SPA-fallback shape: 200 with a {} body (no schedules, not an array)", async () => {
    mockedFetch.mockResolvedValue(respond({}));
    await expect(listSchedules()).rejects.toThrow("malformed schedules response");
  });

  it("throws when schedules is present but not an array", async () => {
    mockedFetch.mockResolvedValue(respond({ schedules: { id: "x" } }));
    await expect(listSchedules()).rejects.toThrow("malformed schedules response");
  });

  it("returns the schedules array when the server wraps it", async () => {
    const rows = [{ id: "a" }, { id: "b" }];
    mockedFetch.mockResolvedValue(respond({ schedules: rows }));
    await expect(listSchedules()).resolves.toEqual(rows);
  });

  it("returns a bare array body as-is", async () => {
    const rows = [{ id: "a" }];
    mockedFetch.mockResolvedValue(respond(rows));
    await expect(listSchedules()).resolves.toEqual(rows);
  });

  it("still throws the service error on a non-OK response", async () => {
    mockedFetch.mockResolvedValue(respond({ error: "boom" }, false, 500));
    await expect(listSchedules()).rejects.toThrow("boom");
  });
});
