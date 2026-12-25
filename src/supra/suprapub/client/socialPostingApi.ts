/**
 * Client API for the social posting panel (#7884, #7579
 * registry completion slice A).
 *
 * Calls the SupraPub registry doors (`/api/v2/pub/social-*`)
 * through the typed platform client — shapes derive from the
 * generated OpenAPI paths, so they cannot drift from the door
 * schemas. The legacy `/api/social/*` routes are deleted.
 * Same-origin session cookie, exactly as in suprapubApi.
 * The brief editor stores only what the user types; this
 * module never invents content.
 */
import { platformApiClient, type GeneratedPlatformPaths } from "../../../client/v2/apiClient";
import { SupraPubApiError } from "../../../client/suprapubApi";

/** Server cap (src/supra/suprapub/ports/socialBriefStore.ts SOCIAL_BRIEF_MAX_CHARS). */
export const SOCIAL_BRIEF_MAX_CHARS = 4000;

/** The ScheduledAgent goal the panel triggers (never enables/disables). */
export const DAILY_SOCIAL_POST_GOAL_ID = "daily-social-post";

/** Fixed display order for token-health rows, independent of response order. */
export const SOCIAL_CHANNEL_ORDER = ["threads", "x", "facebook", "instagram", "linkedin"] as const;

export type SocialChannelId = (typeof SOCIAL_CHANNEL_ORDER)[number];

type Json200<Path extends keyof GeneratedPlatformPaths, Method extends "get" | "post"> =
  GeneratedPlatformPaths[Path] extends Record<
    Method,
    { responses: { 200: { content: { "application/json": infer Body } } } }
  >
    ? Body
    : never;

export type PendingApproval =
  Json200<"/api/v2/pub/social-approvals", "get">["approvals"][number];

export type ChannelTokenHealth =
  Json200<"/api/v2/pub/social-tokens/health", "get">["channels"][number];

export type SocialPostItem =
  Json200<"/api/v2/pub/social-posts", "get">["posts"][number];

/** Today's wall-clock date in America/New_York, matching the server default. */
export function todayInNewYork(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
}

function throwForFailure(result: { error: unknown; response: Response }): never {
  const data = result.error as { error?: string } | undefined;
  throw new SupraPubApiError(
    result.response.status,
    data?.error || `Request failed (${result.response.status})`,
  );
}

export async function getBrief(date: string = todayInNewYork()) {
  const { data, error, response } = await platformApiClient.GET(
    "/api/v2/pub/social-briefs",
    { params: { query: { date } } },
  );
  if (!response.ok || !data) throwForFailure({ error, response });
  return data;
}

export function saveBrief(text: string, date: string = todayInNewYork()) {
  // Synchronous validation, before any fetch is issued.
  if (typeof text !== "string" || !text.trim()) {
    throw new SupraPubApiError(400, "Brief text must be a non-empty string.");
  }
  if (text.length > SOCIAL_BRIEF_MAX_CHARS) {
    throw new SupraPubApiError(413, `Brief text must be ${SOCIAL_BRIEF_MAX_CHARS} characters or fewer.`);
  }
  return (async () => {
    const { data, error, response } = await platformApiClient.POST(
      "/api/v2/pub/social-briefs",
      { body: { text, date } },
    );
    if (!response.ok || !data) throwForFailure({ error, response });
    return data;
  })();
}

export async function listPendingApprovals(date: string = todayInNewYork()) {
  const { data, error, response } = await platformApiClient.GET(
    "/api/v2/pub/social-approvals",
    { params: { query: { date } } },
  );
  if (!response.ok || !data) throwForFailure({ error, response });
  return data;
}

export async function decideApproval(
  date: string,
  channel: SocialChannelId,
  action: "approve" | "reject",
) {
  const { data, error, response } = await platformApiClient.POST(
    "/api/v2/pub/social-approvals",
    { body: { date, channel, action } },
  );
  if (!response.ok || !data) throwForFailure({ error, response });
  return data;
}

export async function getTokenHealth(): Promise<{
  ok: boolean;
  channels: Record<string, ChannelTokenHealth>;
  rawChannels: ChannelTokenHealth[];
}> {
  const { data, error, response } = await platformApiClient.GET(
    "/api/v2/pub/social-tokens/health",
  );
  if (!response.ok || !data) throwForFailure({ error, response });
  const byChannel: Record<string, ChannelTokenHealth> = {};
  for (const c of data.channels) {
    byChannel[c.channel] = c;
  }
  return { ok: data.ok, channels: byChannel, rawChannels: data.channels };
}

export async function listPosts(date: string = todayInNewYork()) {
  const { data, error, response } = await platformApiClient.GET(
    "/api/v2/pub/social-posts",
    { params: { query: { date } } },
  );
  if (!response.ok || !data) throwForFailure({ error, response });
  return data;
}
