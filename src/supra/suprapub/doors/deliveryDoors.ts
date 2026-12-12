/**
 * SupraPub door operation (#7579 slice 2): one strict per-field Zod
 * schema shared by REST + MCP (supravia-SW-2; CTO confirmation
 * 2026-12-12) — MCP inputSchema and OpenAPI generated from it, never
 * hand-written. Registered the v2 way (@hono/zod-openapi createRoute
 * in src/api/v2/routes/suprapubRoutes.ts; MCP pub_door_catalogue in
 * src/mcps/v2/server.ts) and in the one door catalogue
 * (src/supra/supravia/doorCatalogue.ts SUPRAPUB_REGISTRY_ENTRY).
 * No second catalogue/registry; #7600/domainBridge not copied
 * (transitional bridge for legacy iaaa handlers, not touched here).
 */
import { z } from "zod";
import { SUPRAPUB_CHANNELS } from "../core/channels";

export {
  SupraPubEmailChannelSchema,
  supraPubEmailChannel,
  type SupraPubEmailChannel,
  type SupraPubEmailChannelEnv,
} from "./emailDoors";

export const SupraPubDoorCatalogueSchema = z.object({
  ok: z.literal(true),
  capability: z.literal("SupraPub"),
  channels: z.array(z.enum(["slack", "email", "webhook"])),
  doors: z.array(
    z.object({
      name: z.string(),
      surface: z.enum(["api", "mcp", "edge"]),
      path: z.string(),
      description: z.string(),
    }),
  ),
});

export type SupraPubDoorCatalogue = z.infer<
  typeof SupraPubDoorCatalogueSchema
>;

export function supraPubDoorCatalogue(): SupraPubDoorCatalogue {
  return {
    ok: true,
    capability: "SupraPub",
    channels: [...SUPRAPUB_CHANNELS],
    doors: [
      {
        name: "pub_door_catalogue",
        surface: "api",
        path: "/api/v2/pub/door",
        description: "SupraPub delivery door catalogue (channels, API + MCP surfaces).",
      },
      {
        name: "pub_door_catalogue",
        surface: "mcp",
        path: "/mcp/v2",
        description: "SupraPub delivery door catalogue (channels, API + MCP surfaces).",
      },
      {
        name: "pub_email_channel",
        surface: "api",
        path: "/api/v2/pub/email",
        description: "SupraPub email channel descriptor (configured transports, API + MCP surfaces).",
      },
      {
        name: "pub_email_channel",
        surface: "mcp",
        path: "/mcp/v2",
        description: "SupraPub email channel descriptor (configured transports, API + MCP surfaces).",
      },
      {
        name: "managed_webhook_ingress",
        surface: "edge",
        path: "/api/webhooks/:endpointId",
        description: "Managed webhook ingress door (HMAC credential, SupraVia core).",
      },
      {
        name: "schedule_webhook_followup",
        surface: "edge",
        path: "/api/schedules/webhook/followup",
        description: "Schedule webhook followup ingress door (HMAC credential).",
      },
    ],
  };
}
