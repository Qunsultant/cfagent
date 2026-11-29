import { describe, expect, it } from "vitest";
import {
  handlePaymentsCopilotWorkerRoutes,
  isPaymentsCopilotWorkerApiPath,
} from "../src/server/routes/paymentsCopilotApi";

describe("#6857 API Slice 4: Payments & Assurance Worker routes", () => {
  it("recognizes /api/assurance/payment-workflow/* paths", () => {
    expect(
      isPaymentsCopilotWorkerApiPath("/api/assurance/payment-workflow/start"),
    ).toBe(true);
    expect(
      isPaymentsCopilotWorkerApiPath("/api/assurance/payment-workflow/status"),
    ).toBe(true);
    expect(isPaymentsCopilotWorkerApiPath("/api/other")).toBe(false);
  });

  it("returns 401 JSON without touching any Durable Object when unauthenticated", async () => {
    const req = new Request(
      "https://example.com/api/assurance/payment-workflow/status",
      { method: "GET" },
    );
    const res = await handlePaymentsCopilotWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/assurance/payment-workflow/status",
    );
    expect(res).not.toBeNull();
    expect(res!.status).toBe(401);
  });

  it("returns null for non-matching paths", async () => {
    const req = new Request("https://example.com/api/other", { method: "GET" });
    const res = await handlePaymentsCopilotWorkerRoutes(
      req,
      {} as any,
      new URL(req.url),
      "/api/other",
    );
    expect(res).toBeNull();
  });
});
