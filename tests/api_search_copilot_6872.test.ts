import { describe, expect, it } from "vitest";
import {
  handleSearchCopilotWorkerRoutes,
  isSearchCopilotWorkerApiPath,
} from "../src/server/routes/searchCopilotWorkerApi";

describe("#6872 API Slice 4D: SearchHub Worker routes", () => {
  it("recognizes /api/search/agent, /api/search/knowledge, and /api/search/ai-agent", () => {
    expect(isSearchCopilotWorkerApiPath("/api/search/agent")).toBe(true);
    expect(isSearchCopilotWorkerApiPath("/api/search/knowledge")).toBe(true);
    expect(isSearchCopilotWorkerApiPath("/api/search/ai-agent")).toBe(true);
    expect(isSearchCopilotWorkerApiPath("/api/search/mas")).toBe(false);
    expect(isSearchCopilotWorkerApiPath("/api/other")).toBe(false);
  });

  it("returns 401 JSON without touching any Durable Object when unauthenticated", async () => {
    const req = new Request("https://example.com/api/search/knowledge", {
      method: "POST",
    });
    const res = await handleSearchCopilotWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/search/knowledge",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(401);
  });

  it("returns null for non-matching paths", async () => {
    const req = new Request("https://example.com/api/other", { method: "GET" });
    const res = await handleSearchCopilotWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });
});
