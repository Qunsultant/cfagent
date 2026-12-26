/** @vitest-environment jsdom */
/**
 * Issue #7858 (program #7579 slice 6), updated by #7889
 * (slice D) — SupraPub generated surface.
 *
 * The surface is schema-driven: it renders one SupraExp generated section
 * per catalogue operation (see
 * tests/suprapub_schema_ui_7889.test.tsx for the every-
 * operation drift pin against the real catalogue). This suite
 * pins the surface shell states with a fixture catalogue:
 * operations render, unauthenticated and load-failure states
 * are explicit (never an empty catalogue), retry recovers,
 * and existing settings surfaces are linked, not duplicated.
 * The API module is mocked: the surface is under test, not the
 * doors.
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

class FakeSupraPubApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const catalogue = {
  ok: true,
  capability: "SupraPub",
  channels: ["slack", "email", "webhook", "social"],
  doors: [
    {
      name: "pub_door_catalogue",
      surface: "api",
      path: "/api/v2/pub/door",
      description: "SupraPub delivery door catalogue.",
    },
  ],
  operations: [
    {
      name: "pub_door_catalogue",
      description: "SupraPub delivery door catalogue.",
      method: "get",
      path: "/api/v2/pub/door",
      scope: "mcp:read",
      inputLocation: "none",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "pub_send",
      description: "Send one delivery.",
      method: "post",
      path: "/api/v2/pub/send",
      scope: "mcp:write",
      inputLocation: "body",
      inputSchema: {
        type: "object",
        properties: {
          channel: { type: "string", enum: ["slack", "email"] },
          text: { type: "string" },
        },
        required: ["channel", "text"],
        additionalProperties: false,
      },
    },
  ],
};

const fetchCatalogueMock = vi.fn(async () => catalogue);
const invokeMock = vi.fn(async () => ({ ok: true, status: "delivered" }));

vi.mock("../src/client/suprapubApi", () => ({
  fetchSupraPubDoorCatalogue: () => fetchCatalogueMock(),
  invokeSupraPubOperation: (...args: unknown[]) =>
    invokeMock(...(args as [never, never])),
  isSupraPubUnauthenticated: (err: unknown) =>
    err instanceof FakeSupraPubApiError && err.status === 401,
}));

import { SupraPubGeneratedSurface } from "../src/client/SupraPubGeneratedSurface";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  vi.clearAllMocks();
  fetchCatalogueMock.mockResolvedValue(catalogue as never);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render() {
  await act(async () => {
    root.render(<SupraPubGeneratedSurface />);
  });
}

describe("SupraPub generated surface (#7858, schema-driven since #7889)", () => {
  it("renders a generated section per catalogue operation and links settings surfaces", async () => {
    await render();
    expect(container.textContent).toContain("pub_door_catalogue");
    expect(container.textContent).toContain("Run pub_door_catalogue");
    expect(container.textContent).toContain("pub_send");
    expect(container.textContent).toContain("Run pub_send");
    const sendSection = container.querySelector(
      '[data-section-id="suprapub.pub_send"]',
    );
    expect(sendSection).not.toBeNull();
    expect(sendSection!.querySelector("#root_channel")).not.toBeNull();
    expect(sendSection!.querySelector("#root_text")).not.toBeNull();
    // Hand form and badges are gone.
    expect(container.querySelector("#suprapub-test-channel")).toBeNull();
    expect(container.textContent).not.toContain("Send a test");
    // Existing settings surfaces are linked, not duplicated.
    expect(container.textContent).toContain("Channel enablement (Channels tab)");
    expect(container.textContent).toContain("Social posting (Marketing Hub)");
  });

  it("unauthenticated catalogue load says sign-in required, not empty", async () => {
    fetchCatalogueMock.mockRejectedValueOnce(
      new FakeSupraPubApiError(401, "Authentication required.") as never,
    );
    await render();
    expect(container.textContent).toContain("Sign-in required");
    expect(container.textContent).not.toContain("No operations registered");
  });

  it("load failure offers retry and recovers", async () => {
    fetchCatalogueMock.mockRejectedValueOnce(
      new Error("Door catalogue unavailable.") as never,
    );
    await render();
    expect(container.textContent).toContain("Door catalogue unavailable.");
    const retry = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Try again"),
    ) as HTMLButtonElement;
    await act(async () => retry.click());
    expect(container.textContent).toContain("pub_door_catalogue");
  });
});
