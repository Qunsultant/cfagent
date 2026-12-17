/**
 * Client for the SupraPub doors (issue #7858, program #7579
 * slice 6): GET /api/v2/pub/door (catalogue), GET
 * /api/v2/pub/email and GET /api/v2/pub/social (channel
 * descriptors), POST /api/v2/pub/send (one test delivery).
 *
 * All calls go through the typed platform client (#7390) — never
 * the deprecated untyped transport. Every shape derives from
 * the generated OpenAPI paths, so none can drift from the door
 * schemas.
 *
 * The panel owns no store: channel enablement stays on the
 * Channels admin surface, social posting on the Marketing Hub,
 * and this module only reads descriptors and sends one test
 * delivery per explicit submit, each with a fresh deliveryKey
 * so the one delivery claim (deliverOnce) can dedupe it.
 */
import { platformApiClient, type GeneratedPlatformPaths } from "./v2/apiClient";

type Json200<Path extends keyof GeneratedPlatformPaths> =
  GeneratedPlatformPaths[Path] extends {
    get: { responses: { 200: { content: { "application/json": infer Body } } } };
  }
    ? Body
    : never;

export type SupraPubDoorCatalogue = Json200<"/api/v2/pub/door">;
export type SupraPubEmailChannel = Json200<"/api/v2/pub/email">;
export type SupraPubSocialChannel = Json200<"/api/v2/pub/social">;
export type SupraPubDoor = SupraPubDoorCatalogue["doors"][number];

type SendOperation = GeneratedPlatformPaths["/api/v2/pub/send"]["post"];

/** The send door's request body, from the generated spec. */
export type SupraPubSendBody =
  NonNullable<SendOperation["requestBody"]>["content"]["application/json"];

/** Channels the send-test form may target (slack/email deliver;
 *  webhook/social answer not_configured by design, so the form
 *  does not offer them). */
export type SupraPubSendChannel = Extract<SupraPubSendBody["channel"], "slack" | "email">;

export interface SupraPubSendRequest extends Omit<SupraPubSendBody, "channel" | "destination"> {
  channel: SupraPubSendChannel;
  /** Slack channel id/name, or the email recipient. The form
   *  always names one, even though the door can default it. */
  destination: string;
}

/** The send door's 200 body plus the deliveryKey the panel sent
 *  (the door echoes channel/status, not the key). */
export type SupraPubSendResult =
  SendOperation["responses"][200]["content"]["application/json"] & {
    deliveryKey: string;
  };

/** A failed door call, carrying the HTTP status so the panel can
 *  tell unauthenticated (401) from every other failure. */
export class SupraPubApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "SupraPubApiError";
    this.status = status;
  }
}

export function isSupraPubUnauthenticated(err: unknown): boolean {
  return err instanceof SupraPubApiError && err.status === 401;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function throwForFailure(result: { error: unknown; response: Response }): never {
  const data = result.error as { error?: string } | undefined;
  const status = result.response.status;
  throw new SupraPubApiError(
    status,
    data?.error ||
      (status === 401
        ? "Authentication required."
        : `Request failed (${status})`),
  );
}

export async function fetchSupraPubDoorCatalogue(): Promise<SupraPubDoorCatalogue> {
  const { data, error, response } = await platformApiClient.GET("/api/v2/pub/door");
  if (!response.ok) throwForFailure({ error, response });
  if (!data || !Array.isArray(data.channels) || !Array.isArray(data.doors)) {
    throw new SupraPubApiError(0, "Unexpected SupraPub door catalogue response.");
  }
  return data;
}

export async function fetchSupraPubEmailChannel(): Promise<SupraPubEmailChannel> {
  const { data, error, response } = await platformApiClient.GET("/api/v2/pub/email");
  if (!response.ok) throwForFailure({ error, response });
  if (!data || !isRecord(data.transports)) {
    throw new SupraPubApiError(0, "Unexpected SupraPub email channel response.");
  }
  return data;
}

export async function fetchSupraPubSocialChannel(): Promise<SupraPubSocialChannel> {
  const { data, error, response } = await platformApiClient.GET("/api/v2/pub/social");
  if (!response.ok) throwForFailure({ error, response });
  if (!data || !Array.isArray(data.platforms)) {
    throw new SupraPubApiError(0, "Unexpected SupraPub social channel response.");
  }
  return data;
}

/**
 * One fresh delivery identity per test send. The prefix names
 * the origin (this panel) so a claim row is traceable to the
 * UX test that made it; the random suffix makes two submits
 * two deliveries, never a silent dedupe of an intentional
 * second test.
 */
export function newSupraPubTestDeliveryKey(now: number = Date.now()): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2);
  return `ux-test:${now}:${random}`;
}

export async function sendSupraPubTest(
  request: SupraPubSendRequest,
): Promise<SupraPubSendResult> {
  const { data, error, response } = await platformApiClient.POST("/api/v2/pub/send", {
    body: request,
  });
  if (!response.ok) throwForFailure({ error, response });
  if (!data || typeof data.status !== "string") {
    throw new SupraPubApiError(0, "Unexpected SupraPub send response.");
  }
  // A delivery outcome (delivered / already_delivered / failed /
  // not_configured) is a 200 result the panel shows as-is; only
  // auth/validation/transport failures throw above.
  return { ...data, deliveryKey: request.deliveryKey };
}
