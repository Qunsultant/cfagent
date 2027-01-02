/**
 * Mirrored generated contract suite (#8831): retired flat
 * tests/suprapub_send_door_7858.test.ts, titles preserved.
 * #7858 (#7579 slice 6) — SupraPub send door: pub_send delivers
 * for real through deliverOnce (claim before send), requires an
 * authenticated caller, and refuses webhook/social explicitly
 * as not_configured instead of faking a delivery.
 */
import { describe, expect, it, vi } from "vitest";
import { SUPRAPUB_CHANNELS } from "../../../../src/supra/suprapub/core/channels";
import { SUPRAPUB_SEND_CHANNEL_STRATEGIES } from "../../../../src/supra/suprapub/doors/sendDoors";
import {
  createSendChannelDispatch,
  resolveSendChannelStrategy,
} from "../../../../src/supra/suprapub/ports/sendChannelStrategy";
import {
  SupraPubSendInputSchema,
  SupraPubSendOutputSchema,
  createAsyncDeliverySuppressor,
  supraPubSend,
  type SupraPubOperationCaller,
} from "@supra/pub";

const caller: SupraPubOperationCaller = {
  userLogin: "octocat",
  principalKind: "session",
};

describe("suprapub send door (#7858)", () => {
  it("input schema is strict and bounded", () => {
    expect(() =>
      SupraPubSendInputSchema.parse({
        channel: "slack",
        text: "hi",
        deliveryKey: "k1",
        unexpected: true,
      }),
    ).toThrow();
    expect(() =>
      SupraPubSendInputSchema.parse({
        channel: "slack",
        text: "",
        deliveryKey: "k1",
      }),
    ).toThrow();
    expect(() =>
      SupraPubSendInputSchema.parse({
        channel: "slack",
        text: "hi",
        deliveryKey: "",
      }),
    ).toThrow();
    expect(() =>
      SupraPubSendInputSchema.parse({
        channel: "sms",
        text: "hi",
        deliveryKey: "k1",
      }),
    ).toThrow();
  });

  it("unauthenticated caller never sends", async () => {
    const slackSend = vi.fn(async () => ({ ok: true }));
    const out = await supraPubSend(
      {},
      { channel: "slack", destination: "#ops", text: "hi", deliveryKey: "k1" },
      null,
      { suppressor: createAsyncDeliverySuppressor(), slackSend },
    );
    expect(SupraPubSendOutputSchema.parse(out)).toMatchObject({
      ok: false,
      status: "failed",
      channel: "slack",
    });
    expect(out.error).toMatch(/unauthenticated/);
    expect(slackSend).not.toHaveBeenCalled();
  });

  it("slack delivers once; repeat deliveryKey is already_delivered", async () => {
    const slackSend = vi.fn(async () => ({ ok: true }));
    const deps = {
      suppressor: createAsyncDeliverySuppressor(),
      slackSend,
    };
    const input = {
      channel: "slack" as const,
      destination: "#ops",
      text: "hello",
      deliveryKey: "run-1",
    };
    const first = await supraPubSend({}, input, caller, deps);
    expect(first).toEqual({ ok: true, status: "delivered", channel: "slack" });
    expect(slackSend).toHaveBeenCalledWith({
      text: "hello",
      channel: "#ops",
      userLogin: "octocat",
    });
    const second = await supraPubSend({}, input, caller, deps);
    expect(second).toEqual({
      ok: true,
      status: "already_delivered",
      channel: "slack",
    });
    expect(slackSend).toHaveBeenCalledTimes(1);
  });

  it("slack destination defaults from the operator resolver", async () => {
    const slackSend = vi.fn(async () => ({ ok: true }));
    const out = await supraPubSend(
      {},
      { channel: "slack", text: "hi", deliveryKey: "run-2" },
      caller,
      {
        suppressor: createAsyncDeliverySuppressor(),
        slackSend,
        resolveDefaultDestination: async () => "#default-ops",
      },
    );
    expect(out.status).toBe("delivered");
    expect(slackSend).toHaveBeenCalledWith({
      text: "hi",
      channel: "#default-ops",
      userLogin: "octocat",
    });
  });

  it("AGENT_DB unbound fails closed and never sends", async () => {
    const slackSend = vi.fn(async () => ({ ok: true }));
    const out = await supraPubSend(
      {},
      { channel: "slack", destination: "#ops", text: "hi", deliveryKey: "k2" },
      caller,
      { slackSend },
    );
    expect(out.ok).toBe(false);
    expect(out.status).toBe("failed");
    expect(out.error).toMatch(/AGENT_DB/);
    expect(slackSend).not.toHaveBeenCalled();
  });

  it("webhook and social are explicitly not_configured, never faked", async () => {
    for (const channel of ["webhook", "social"] as const) {
      const out = await supraPubSend(
        {},
        { channel, destination: "https://example.com/hook", text: "hi", deliveryKey: "k3" },
        caller,
      );
      expect(out.ok).toBe(false);
      expect(out.status).toBe("not_configured");
      expect(out.channel).toBe(channel);
      expect(out.error).toBeTruthy();
    }
  });

  it("email unconfigured transport is not_configured", async () => {
    const out = await supraPubSend(
      {},
      {
        channel: "email",
        destination: "ops@example.com",
        text: "hi",
        deliveryKey: "k4",
      },
      caller,
      {
        suppressor: createAsyncDeliverySuppressor(),
        emailTransport: null,
        validateEmailRecipient: () => ({ ok: true }),
      },
    );
    expect(out).toMatchObject({
      ok: false,
      status: "not_configured",
      channel: "email",
    });
  });

  it("email without destination or operator default is not_configured", async () => {
    const out = await supraPubSend(
      {},
      { channel: "email", text: "hi", deliveryKey: "k5" },
      caller,
      {
        suppressor: createAsyncDeliverySuppressor(),
        emailTransport: null,
        resolveDefaultDestination: async () => undefined,
      },
    );
    expect(out.status).toBe("not_configured");
    expect(out.error).toMatch(/pipeline\.delivery\.emailTo/);
  });

  it("email invalid recipient fails before claiming", async () => {
    const send = vi.fn(async () => ({ ok: true }));
    const out = await supraPubSend(
      {},
      {
        channel: "email",
        destination: "not-an-email",
        text: "hi",
        deliveryKey: "k6",
      },
      caller,
      {
        suppressor: createAsyncDeliverySuppressor(),
        emailTransport: { channel: "email", send },
        validateEmailRecipient: () => ({
          ok: false,
          reason: "Invalid email address format.",
        }),
      },
    );
    expect(out).toMatchObject({ ok: false, status: "failed", channel: "email" });
    expect(send).not.toHaveBeenCalled();
  });

  it("email delivers to the operator default with a default subject", async () => {
    const send = vi.fn(async () => ({ ok: true }));
    const out = await supraPubSend(
      {},
      { channel: "email", text: "hello <world>", deliveryKey: "k7" },
      caller,
      {
        suppressor: createAsyncDeliverySuppressor(),
        emailTransport: { channel: "email", send },
        validateEmailRecipient: () => ({ ok: true }),
        resolveDefaultDestination: async () => "ops@example.com",
      },
    );
    expect(out).toEqual({ ok: true, status: "delivered", channel: "email" });
    expect(send).toHaveBeenCalledWith({
      to: "ops@example.com",
      subject: "SupraPub message",
      text: "hello <world>",
      html: "<p>hello &lt;world&gt;</p>",
    });
  });
  it("channel dispatch is one strategy per channel, no hand if/else (#8831)", () => {
    expect(SUPRAPUB_SEND_CHANNEL_STRATEGIES.map((s) => s.channel).sort()).toEqual(
      [...SUPRAPUB_CHANNELS].sort(),
    );
    const dispatch = createSendChannelDispatch(SUPRAPUB_SEND_CHANNEL_STRATEGIES);
    for (const channel of SUPRAPUB_CHANNELS) {
      expect(resolveSendChannelStrategy(dispatch, channel).channel).toBe(channel);
    }
    // Duplicate or missing channel fails closed by name at load.
    expect(() =>
      createSendChannelDispatch([
        ...SUPRAPUB_SEND_CHANNEL_STRATEGIES,
        SUPRAPUB_SEND_CHANNEL_STRATEGIES[0],
      ]),
    ).toThrow(/duplicate strategy for channel "slack"/);
    expect(() => createSendChannelDispatch(SUPRAPUB_SEND_CHANNEL_STRATEGIES.slice(1))).toThrow(
      /no strategy registered for channel "slack"/,
    );
  });
});

describe("SupraPub consumes provider failure scrubbing from the SupraTap barrel (#7665 slice A)", () => {
  it("scrubs credential-shaped substrings through @supra/tap", async () => {
    const tap = await import("@supra/tap");
    expect(tap.scrubFailureMessage("failed api_key=supersecretvalue")).not.toContain(
      "supersecretvalue",
    );
    expect(tap.scrubFailureMessage("plain failure")).toBe("plain failure");
  });
});
