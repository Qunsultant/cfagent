/**
 * #7523 delivery fix — Run Now refused with "This ReadableStream is
 * disturbed (has already been read from), and cannot be used as a
 * body." The OpenAPI validator reads the JSON body before the handler
 * authenticates; authenticateWorkerApiRequest then built the
 * normalized request from the consumed stream and threw. Auth must
 * succeed on an already-read body (the handler reads c.req.valid).
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@supra/sec/doors/resolveApiCaller", () => ({
  resolveApiCaller: vi.fn(async () => ({
    userLogin: "octocat",
    principalKind: "session",
    session: null,
  })),
}));

import { authenticateWorkerApiRequest } from "../src/server/routes/workerApiDispatch";

describe("#7523 run door disturbed stream", () => {
  it("authenticates a POST whose body was already read by the validator", async () => {
    const request = new Request("https://app.example/api/workflow-runs/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "supraflo-seeding" }),
    });
    // The validator consumes the body before the handler runs.
    await request.json();
    expect(request.bodyUsed).toBe(true);

    const auth = await authenticateWorkerApiRequest(
      request,
      {} as never,
      new URL(request.url),
      "/api/workflow-runs/run",
    );
    expect(auth.ok).toBe(true);
    if (auth.ok) {
      expect(auth.userLogin).toBe("octocat");
      expect(auth.normalizedRequest.headers.get("x-user-login")).toBe("octocat");
      expect(new URL(auth.normalizedRequest.url).pathname).toBe("/workflow-runs/run");
    }
  });

  it("still carries an unread body into the normalized request", async () => {
    const request = new Request("https://app.example/api/workflow-runs/run", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jobId: "supraflo-seeding" }),
    });
    const auth = await authenticateWorkerApiRequest(
      request,
      {} as never,
      new URL(request.url),
      "/api/workflow-runs/run",
    );
    expect(auth.ok).toBe(true);
    if (auth.ok) {
      await expect(auth.normalizedRequest.json()).resolves.toEqual({
        jobId: "supraflo-seeding",
      });
    }
  });
});
