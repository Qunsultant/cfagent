/**
 * SupraPub social gateway operation (#7579 slice 4): one strict
 * per-field Zod schema shared by REST + MCP (supravia-SW-2) —
 * MCP inputSchema and OpenAPI generated from it, never
 * hand-written. Short capability slug standard (owner ruling
 * 2026-12-12): REST `/api/v2/pub/social`, MCP
 * `pub_social_channel`. Registered in the one gateway catalogue
 * (src/supra/supravia/gateway/operations.ts SUPRAPUB_REGISTRY_ENTRY).
 *
 * Read-only channel descriptor: posting/live flags and, per
 * platform, the configured disposition and token/account
 * presence (booleans only — never a secret value). Posting
 * stays on the delivery path (SW-59); this gateway posts nothing.
 * Config resolves through the existing settings/env path behind
 * the port; SupraSet convergence is slice 6 (#7629 not merged).
 */
import { z } from "zod";
import {
  KNOWN_SOCIAL_CHANNELS,
  parseSocialConfig,
  resolveChannelDisposition,
  type SocialEnv,
} from "../core/socialConfig";
import { CHANNEL_PUBLISHERS } from "../adapters/socialPublisher";
import { resolveEnvironmentConfig } from "../../../config/environment";
import type { Env } from "../../../types";

/** The one gateway definition; registry, catalogue and descriptor derive from it. */
export const SUPRAPUB_SOCIAL_GATEWAY = {
  name: "pub_social_channel",
  path: "/api/v2/pub/social",
  description:
    "SupraPub social channel descriptor (posting flags, platform disposition and token presence, API + MCP surfaces).",
} as const;

export const SupraPubSocialChannelSchema = z
  .object({
  ok: z.literal(true),
  capability: z.literal("SupraPub"),
  channel: z.literal("social"),
  postingEnabled: z.boolean(),
  livePublishing: z.boolean(),
  platforms: z.array(
    z.object({
      platform: z.enum(["threads", "x", "facebook", "instagram", "linkedin"]),
      disposition: z.enum(["autonomous", "approval"]),
      tokenConfigured: z.boolean(),
      accountConfigured: z.boolean().optional(),
    }),
  ),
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

export type SupraPubSocialChannel = z.infer<
  typeof SupraPubSocialChannelSchema
>;

/** Env half the descriptor reads — presence only, never values. */
export type SupraPubSocialChannelEnv = SocialEnv & {
  SOCIAL_LIVE_PUBLISHING?: string;
  THREADS_ACCESS_TOKEN?: string;
  X_ACCESS_TOKEN?: string;
  FACEBOOK_PAGE_ACCESS_TOKEN?: string;
  INSTAGRAM_ACCESS_TOKEN?: string;
  LINKEDIN_ACCESS_TOKEN?: string;
  LINKEDIN_AUTHOR_URN?: string;
};

function configured(value: string | undefined): boolean {
  return typeof value === "string" && value.trim() !== "";
}

export function supraPubSocialChannel(
  env: SupraPubSocialChannelEnv | undefined | null,
): SupraPubSocialChannel {
  const config = parseSocialConfig(env);
  const livePublishing = resolveEnvironmentConfig(
    env as Partial<Env> | undefined,
  ).workerSettings.social.livePublishing;
  return {
    ok: true,
    capability: "SupraPub",
    channel: "social",
    postingEnabled: config.postingEnabled,
    livePublishing,
    platforms: KNOWN_SOCIAL_CHANNELS.map((platform) => {
      const def = CHANNEL_PUBLISHERS[platform];
      const record = env as Record<string, string | undefined> | null | undefined;
      return {
        platform,
        disposition: resolveChannelDisposition(platform, config),
        tokenConfigured: configured(record?.[def.tokenEnvVar]),
        ...(def.accountEnvVar
          ? { accountConfigured: configured(record?.[def.accountEnvVar]) }
          : {}),
      };
    }),
    gateway: [
      { ...SUPRAPUB_SOCIAL_GATEWAY, surface: "api" as const },
      {
        name: SUPRAPUB_SOCIAL_GATEWAY.name,
        surface: "mcp" as const,
        path: "/mcp/v2",
        description: SUPRAPUB_SOCIAL_GATEWAY.description,
      },
    ],
  };
}
