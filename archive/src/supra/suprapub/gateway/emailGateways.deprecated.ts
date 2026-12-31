// superseded-by: src/supra/suprapub/gateway/emailGateways.ts (#8070 archive absorption, Joint-Successors #8763)
/**
 * SupraPub email gateway operation (#7579 slice 3): one strict
 * per-field Zod schema shared by REST + MCP (supravia-SW-2) —
 * MCP inputSchema and OpenAPI generated from it, never
 * hand-written. Short capability slug standard (owner ruling
 * 2026-12-12): REST `/api/v2/pub/email`, MCP `pub_email_channel`.
 * Registry binding in SupraReg capabilityBindings
 * (SUPRAPUB_REGISTRY_ENTRY, #7829).
 *
 * Read-only channel descriptor: which email transports are
 * configured (booleans only — never a secret value, never an
 * address). Sending stays on the delivery path (SW-59); this
 * gateway sends nothing.
 */
import { z } from "zod";

/** The one gateway definition; registry, catalogue and descriptor derive from it. */
export const SUPRAPUB_EMAIL_GATEWAY = {
  name: "pub_email_channel",
  path: "/api/v2/pub/email",
  description:
    "SupraPub email channel descriptor (configured transports, API + MCP surfaces).",
} as const;

export const SupraPubEmailChannelSchema = z
  .object({
  ok: z.literal(true),
  capability: z.literal("SupraPub"),
  channel: z.literal("email"),
  transports: z.object({
    cloudflareEmailBinding: z.boolean(),
    cfpayEmail: z.boolean(),
  }),
    gateway: z.array(
      z
        .object({
          name: z.string(),
          surface: z.enum(["api", "mcp"]),
          path: z.string(),
          description: z.string(),
        })
        .strict(),
    ),
  })
  .strict();

export type SupraPubEmailChannel = z.infer<typeof SupraPubEmailChannelSchema>;

/** Env half the descriptor reads — presence only, never values. */
export interface SupraPubEmailChannelEnv {
  EMAIL?: { send?: unknown };
  CFPAY_OUTBOUND_TOKEN?: unknown;
  DASHBOARD_API_KEY_IS_A2A_TOKEN?: unknown;
  CFPAY_A2A_TOKEN?: unknown;
}

function configured(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

export function supraPubEmailChannel(
  env: SupraPubEmailChannelEnv | undefined | null,
): SupraPubEmailChannel {
  return {
    ok: true,
    capability: "SupraPub",
    channel: "email",
    transports: {
      cloudflareEmailBinding: typeof env?.EMAIL?.send === "function",
      // Same outbound-token precedence as getCfpayConfig
      // (src/services/cfpayA2A.ts) — presence only.
      cfpayEmail:
        configured(env?.CFPAY_OUTBOUND_TOKEN) ||
        configured(env?.DASHBOARD_API_KEY_IS_A2A_TOKEN) ||
        configured(env?.CFPAY_A2A_TOKEN),
    },
    gateway: [
      { ...SUPRAPUB_EMAIL_GATEWAY, surface: "api" as const },
      {
        name: SUPRAPUB_EMAIL_GATEWAY.name,
        surface: "mcp" as const,
        path: "/mcp/v2",
        description: SUPRAPUB_EMAIL_GATEWAY.description,
      },
    ],
  };
}
