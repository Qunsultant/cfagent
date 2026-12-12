/**
 * #7642 (#7579 slice 3) — email channel in the SupraPub home.
 * Pins: zero imports of the old src/services email paths, the
 * email transport behind DeliveryTransportPort (fail-soft,
 * null when unbound), and the pub_email_channel door descriptor
 * (one schema, booleans only — no secret values).
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SUPRAPUB_CHANNELS,
  SupraPubEmailChannelSchema,
  createEmailTransport,
  supraPubDoorCatalogue,
  supraPubEmailChannel,
} from "@supra/pub";

const OLD_MODULES = [
  "cloudflareEmailSender",
  "emailSenderPorts",
  "lifecycleEmail",
  "lifecycleDigestPass",
  "provisioningWelcome",
  "digestContentProvider",
  "optionsRunEmail",
  "userEmailDestination",
];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry) ? [path] : [];
  });
}

describe("suprapub email channel (#7642)", () => {
  it("no src file imports an old services email path", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles("src")) {
      if (file.includes("src/supra/suprapub/")) continue;
      const text = readFileSync(file, "utf8");
      for (const mod of OLD_MODULES) {
        if (new RegExp(`from\\s+["'][^"']*/${mod}["']`).test(text)) {
          offenders.push(`${file} -> ${mod}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("email is registered in the channel registry", () => {
    expect(SUPRAPUB_CHANNELS).toContain("email");
  });

  it("transport is null when EMAIL is unbound (fail-soft contract)", () => {
    expect(createEmailTransport(undefined)).toBeNull();
    expect(createEmailTransport({})).toBeNull();
  });

  it("transport sends through the EMAIL binding and reports ok", async () => {
    const sent: unknown[] = [];
    const transport = createEmailTransport({
      EMAIL: { send: async (body: unknown) => void sent.push(body) },
    });
    expect(transport?.channel).toBe("email");
    const result = await transport!.send({
      to: "user@example.com",
      subject: "hi",
      html: "<p>hi</p>",
      text: "hi",
    });
    expect(result).toEqual({ ok: true });
    expect(sent).toHaveLength(1);
  });

  it("transport reports a coded failure, never throws, when send fails", async () => {
    const transport = createEmailTransport({
      EMAIL: {
        send: async () => {
          throw new Error("down");
        },
      },
    });
    const result = await transport!.send({
      to: "user@example.com",
      subject: "hi",
      html: "<p>hi</p>",
      text: "hi",
    });
    expect(result.ok).toBe(false);
    expect(result.error).toBeTruthy();
  });

  it("email door descriptor reports configured transports as booleans only", () => {
    const descriptor = supraPubEmailChannel({
      EMAIL: { send: async () => undefined },
      CFPAY_OUTBOUND_TOKEN: "present",
    });
    expect(SupraPubEmailChannelSchema.parse(descriptor)).toEqual(descriptor);
    expect(descriptor.transports).toEqual({
      cloudflareEmailBinding: true,
      cfpayEmail: true,
    });
    expect(JSON.stringify(descriptor)).not.toContain("present");
    expect(supraPubEmailChannel(undefined).transports).toEqual({
      cloudflareEmailBinding: false,
      cfpayEmail: false,
    });
  });

  it("door catalogue lists pub_email_channel on api + mcp (slug standard)", () => {
    const doors = supraPubDoorCatalogue().doors.filter(
      (door) => door.name === "pub_email_channel",
    );
    expect(doors.map((door) => door.path).sort()).toEqual([
      "/api/v2/pub/email",
      "/mcp/v2",
    ]);
  });
});
