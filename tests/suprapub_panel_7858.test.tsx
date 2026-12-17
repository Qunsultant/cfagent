/** @vitest-environment jsdom */
/**
 * Issue #7858 (program #7579 slice 6) — SupraPub panel.
 *
 * The panel renders the door catalogue + email/social
 * descriptors, sends one test delivery with a generated
 * deliveryKey, and shows the server-confirmed status. The API
 * module is mocked: the panel is under test, not the doors.
 * Unauthenticated and load-failure states are explicit, never
 * an empty catalogue.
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
    {
      name: "pub_door_catalogue",
      surface: "mcp",
      path: "/mcp/v2",
      description: "SupraPub delivery door catalogue.",
    },
  ],
};
const emailChannel = {
  ok: true,
  capability: "SupraPub",
  channel: "email",
  transports: { cloudflareEmailBinding: true, cfpayEmail: false },
  doors: [],
};
const socialChannel = {
  ok: true,
  capability: "SupraPub",
  channel: "social",
  postingEnabled: true,
  livePublishing: false,
  platforms: [
    { platform: "threads", disposition: "approval", tokenConfigured: true },
  ],
  doors: [],
};

const fetchCatalogueMock = vi.fn(async () => catalogue);
const fetchEmailMock = vi.fn(async () => emailChannel);
const fetchSocialMock = vi.fn(async () => socialChannel);
const sendMock = vi.fn(async (request: Record<string, unknown>) => ({
  ok: true,
  status: "delivered",
  deliveryKey: request.deliveryKey as string,
  channel: request.channel as string,
}));

vi.mock("../src/client/suprapubApi", () => ({
  fetchSupraPubDoorCatalogue: () => fetchCatalogueMock(),
  fetchSupraPubEmailChannel: () => fetchEmailMock(),
  fetchSupraPubSocialChannel: () => fetchSocialMock(),
  sendSupraPubTest: (...args: unknown[]) =>
    sendMock(...(args as [Record<string, unknown>])),
  newSupraPubTestDeliveryKey: () => "ux-test:1:fixed-key",
  isSupraPubUnauthenticated: (err: unknown) =>
    err instanceof FakeSupraPubApiError && err.status === 401,
}));

import { SupraPubPanel } from "../src/client/SupraPubPanel";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  vi.clearAllMocks();
  fetchCatalogueMock.mockResolvedValue(catalogue);
  fetchEmailMock.mockResolvedValue(emailChannel);
  fetchSocialMock.mockResolvedValue(socialChannel);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

async function render() {
  await act(async () => {
    root.render(<SupraPubPanel />);
  });
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string) {
  const proto =
    el instanceof HTMLTextAreaElement
      ? window.HTMLTextAreaElement.prototype
      : el instanceof HTMLSelectElement
        ? window.HTMLSelectElement.prototype
        : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")!.set!;
  setter.call(el, value);
  el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
}

async function fillAndSend() {
  const destination = container.querySelector("#suprapub-test-destination") as HTMLInputElement;
  const text = container.querySelector("#suprapub-test-text") as HTMLTextAreaElement;
  await act(async () => {
    setValue(destination, "#ops");
    setValue(text, "hello from the panel test");
  });
  const button = Array.from(container.querySelectorAll("button")).find((b) =>
    b.textContent?.includes("Send test"),
  ) as HTMLButtonElement;
  await act(async () => {
    button.click();
  });
}

describe("SupraPub panel (#7858)", () => {
  it("renders channels, the doors table, and both descriptors", async () => {
    await render();
    for (const label of ["slack", "email", "webhook", "social"]) {
      expect(container.textContent).toContain(label);
    }
    expect(container.textContent).toContain("pub_door_catalogue");
    expect(container.textContent).toContain("/api/v2/pub/door");
    expect(container.textContent).toContain("Cloudflare email binding: configured");
    expect(container.textContent).toContain("cfpay email: not configured");
    expect(container.textContent).toContain("threads: approval · token configured");
    // Existing settings surfaces are linked, not duplicated.
    expect(container.textContent).toContain("Channel enablement (Channels tab)");
    expect(container.textContent).toContain("Social posting (Marketing Hub)");
  });

  it("sends a Slack test with a generated deliveryKey and shows the status", async () => {
    await render();
    await fillAndSend();
    expect(sendMock).toHaveBeenCalledWith({
      deliveryKey: "ux-test:1:fixed-key",
      channel: "slack",
      destination: "#ops",
      text: "hello from the panel test",
    });
    expect(container.textContent).toContain("Status: delivered");
    expect(container.textContent).toContain("ux-test:1:fixed-key");
  });

  it("email channel shows the subject field and includes it in the send", async () => {
    await render();
    const select = container.querySelector("#suprapub-test-channel") as unknown as HTMLSelectElement;
    await act(async () => setValue(select, "email"));
    const subject = container.querySelector("#suprapub-test-subject") as HTMLInputElement;
    expect(subject).not.toBeNull();
    const destination = container.querySelector("#suprapub-test-destination") as HTMLInputElement;
    const text = container.querySelector("#suprapub-test-text") as HTMLTextAreaElement;
    await act(async () => {
      setValue(destination, "ops@example.com");
      setValue(subject, "SupraPub test");
      setValue(text, "body");
    });
    const button = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Send test"),
    ) as HTMLButtonElement;
    await act(async () => button.click());
    expect(sendMock).toHaveBeenCalledWith({
      deliveryKey: "ux-test:1:fixed-key",
      channel: "email",
      destination: "ops@example.com",
      subject: "SupraPub test",
      text: "body",
    });
  });

  it("shows the failed status and server error from a send result", async () => {
    sendMock.mockResolvedValueOnce({
      ok: false,
      status: "not_configured",
      error: "Slack is not configured.",
      deliveryKey: "ux-test:1:fixed-key",
      channel: "slack",
    } as never);
    await render();
    await fillAndSend();
    expect(container.textContent).toContain("Status: not_configured");
    expect(container.textContent).toContain("Slack is not configured.");
  });

  it("unauthenticated catalogue load says sign-in required, not empty", async () => {
    fetchCatalogueMock.mockRejectedValueOnce(
      new FakeSupraPubApiError(401, "Authentication required."),
    );
    await render();
    expect(container.textContent).toContain("Sign-in required");
    expect(container.textContent).not.toContain("No doors registered");
  });

  it("load failure offers retry and recovers", async () => {
    fetchCatalogueMock.mockRejectedValueOnce(new Error("Door catalogue unavailable."));
    await render();
    expect(container.textContent).toContain("Door catalogue unavailable.");
    const retry = Array.from(container.querySelectorAll("button")).find((b) =>
      b.textContent?.includes("Try again"),
    ) as HTMLButtonElement;
    await act(async () => retry.click());
    expect(container.textContent).toContain("pub_door_catalogue");
  });

  it("a failed descriptor is noted as unknown, never as unconfigured", async () => {
    fetchEmailMock.mockRejectedValueOnce(new Error("boom"));
    await render();
    expect(container.textContent).toContain("email channel descriptor could not be loaded");
    expect(container.textContent).toContain("pub_door_catalogue");
  });
});
