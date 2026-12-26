/**
 * SupraPub social operations (#7884, #7579 registry completion
 * slice A): brief read/write, approval decide, approvals,
 * posts, and token-health as registry operations — one strict
 * field-level Zod input + output schema each, generating REST
 * `/api/v2/pub/social-*` and MCP `pub_social_*` from
 * SUPRAPUB_DOOR_OPERATIONS. These replace the legacy
 * `/api/social/*` hand dispatch (deleted, no alias): same
 * stores, same publish path, same status semantics, now
 * carried by SupraPubDoorError instead of hand-built
 * Responses. Caller identity is threaded from the surface;
 * no caller, no operation. No feature gate on these doors:
 * the panel reads brief/approvals/posts/token-health while
 * posting is disabled (legacy semantics); the posting switch
 * itself gates approval-publish inside the handler (409).
 *
 * Heavy adapters (D1 stores, publish path, token health) load
 * lazily inside handlers so the doors barrel stays light for
 * catalogue/OpenAPI generation and the tekhub composition.
 */
import { z } from "zod";
import { SupraPubDoorError } from "./doorError";
import type { SupraPubOperationCaller } from "./sendDoors";
import { SOCIAL_BRIEF_MAX_CHARS } from "../ports/socialBriefStore";
import { isBriefDate } from "../core/socialDraft";

export const SupraPubSocialDateInputSchema = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD.")
      .optional(),
  })
  .strict();

export const SupraPubSocialBriefWriteInputSchema = z
  .object({
    // Cap enforced in the handler as 413 (legacy semantics);
    // schema bounds shape only.
    text: z.string().min(1),
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD.")
      .optional(),
  })
  .strict();

export const SupraPubSocialApprovalDecideInputSchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD."),
    channel: z.enum(["threads", "x", "facebook", "instagram", "linkedin"]),
    action: z.enum(["approve", "reject"]),
  })
  .strict();

const SocialChannelSchema = z.enum([
  "threads",
  "x",
  "facebook",
  "instagram",
  "linkedin",
]);
const SocialDraftStatusSchema = z.enum([
  "draft",
  "approved",
  "posted",
  "failed",
  "dry-run-posted",
]);

export const SupraPubSocialBriefReadOutputSchema = z
  .object({
    ok: z.literal(true),
    date: z.string(),
    brief: z.string().nullable(),
  })
  .strict();

export const SupraPubSocialBriefWriteOutputSchema = z
  .object({ ok: z.literal(true), date: z.string() })
  .strict();

export const SupraPubSocialApprovalDecideOutputSchema = z
  .object({
    ok: z.literal(true),
    approved: z.literal(true).optional(),
    rejected: z.literal(true).optional(),
    date: z.string(),
    channel: SocialChannelSchema,
    publish: z
      .object({
        channel: z.string(),
        disposition: z.enum(["autonomous", "approval"]),
        draftId: z.string().nullable(),
        outcome: z.enum(["posted", "skipped", "error"]),
        platformPostId: z.string().optional(),
        reason: z.string().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const SupraPubSocialApprovalsOutputSchema = z
  .object({
    ok: z.literal(true),
    date: z.string(),
    approvals: z.array(
      z
        .object({
          date: z.string(),
          channel: SocialChannelSchema,
          draftId: z.string(),
          requestedAtMs: z.number(),
          text: z.string(),
          status: SocialDraftStatusSchema,
        })
        .strict(),
    ),
  })
  .strict();

export const SupraPubSocialPostsOutputSchema = z
  .object({
    ok: z.literal(true),
    date: z.string(),
    posts: z.array(
      z
        .object({
          channel: SocialChannelSchema,
          draftId: z.string(),
          date: z.string(),
          status: SocialDraftStatusSchema,
          text: z.string(),
          platformPostId: z.string().nullable(),
          submissionEndpoint: z.string(),
          postUrl: z.string().nullable(),
          createdAtMs: z.number(),
          approval: z
            .object({
              approver: z.string(),
              approvedAtMs: z.number(),
            })
            .strict()
            .optional(),
        })
        .strict(),
    ),
  })
  .strict();

export const SupraPubSocialTokenHealthOutputSchema = z
  .object({
    ok: z.literal(true),
    channels: z.array(
      z
        .object({
          channel: SocialChannelSchema,
          tokenEnvVar: z.string(),
          accountEnvVar: z.string().optional(),
          presence: z.enum(["configured", "unconfigured"]),
          accountPresence: z
            .enum(["configured", "unconfigured"])
            .optional(),
          validity: z.enum(["valid", "invalid", "unknown"]),
          validated: z.boolean(),
          validationEndpoint: z.string().nullable(),
          validationEndpointConfirmed: z.boolean(),
          validationDetail: z
            .enum(["unexpected-status", "transport-error"])
            .optional(),
          validationStatus: z.number().optional(),
        })
        .strict(),
    ),
  })
  .strict();

type DateInput = z.infer<typeof SupraPubSocialDateInputSchema>;
type BriefWriteInput = z.infer<typeof SupraPubSocialBriefWriteInputSchema>;
type ApprovalDecideInput = z.infer<
  typeof SupraPubSocialApprovalDecideInputSchema
>;

function requireCaller(
  caller: SupraPubOperationCaller | null | undefined,
): SupraPubOperationCaller {
  if (!caller) {
    throw new SupraPubDoorError(
      401,
      "unauthenticated",
      "Unauthorized: Please log in.",
    );
  }
  return caller;
}

async function socialDateOrToday(date: string | undefined): Promise<string> {
  const { zonedDateParts } = await import("../../../schedule");
  const resolved =
    date ?? zonedDateParts(Date.now(), "America/New_York").date;
  if (!isBriefDate(resolved)) {
    throw new SupraPubDoorError(400, "invalid_date", "date must be YYYY-MM-DD.");
  }
  return resolved;
}

export async function supraPubSocialBriefRead(
  env: unknown,
  input: DateInput,
  caller?: SupraPubOperationCaller | null,
) {
  requireCaller(caller);
  const date = await socialDateOrToday(input.date);
  const { createSocialBriefStoreFromEnv } = await import(
    "../adapters/d1SocialAdapter"
  );
  const briefStore = createSocialBriefStoreFromEnv(env as never);
  if (!briefStore) {
    throw new SupraPubDoorError(
      500,
      "social_brief_store_unavailable",
      "Social brief store unavailable.",
    );
  }
  try {
    const brief = await briefStore.getBrief(date);
    return { ok: true as const, date, brief };
  } catch {
    throw new SupraPubDoorError(
      500,
      "social_brief_store_unavailable",
      "Social brief store unavailable.",
    );
  }
}

export async function supraPubSocialBriefWrite(
  env: unknown,
  input: BriefWriteInput,
  caller?: SupraPubOperationCaller | null,
) {
  requireCaller(caller);
  if (!input.text.trim()) {
    throw new SupraPubDoorError(
      400,
      "invalid_text",
      "text must be a non-empty string.",
    );
  }
  if (input.text.length > SOCIAL_BRIEF_MAX_CHARS) {
    throw new SupraPubDoorError(
      413,
      "brief_too_long",
      `text must be ${SOCIAL_BRIEF_MAX_CHARS} characters or fewer.`,
    );
  }
  const date = await socialDateOrToday(input.date);
  const { createSocialBriefStoreFromEnv } = await import(
    "../adapters/d1SocialAdapter"
  );
  const briefStore = createSocialBriefStoreFromEnv(env as never);
  if (!briefStore) {
    throw new SupraPubDoorError(
      500,
      "social_brief_store_unavailable",
      "Social brief store unavailable.",
    );
  }
  try {
    await briefStore.putBrief(date, input.text);
  } catch {
    throw new SupraPubDoorError(
      500,
      "social_brief_store_unavailable",
      "Social brief store unavailable.",
    );
  }
  return { ok: true as const, date };
}

async function socialStores(env: unknown) {
  const { createSocialStoresFromEnv } = await import(
    "../adapters/d1SocialAdapter"
  );
  const stores = createSocialStoresFromEnv(env as never);
  if (!stores) {
    throw new SupraPubDoorError(
      500,
      "social_stores_unavailable",
      "Social stores unavailable.",
    );
  }
  return stores;
}

export async function supraPubSocialApprovals(
  env: unknown,
  input: DateInput,
  caller?: SupraPubOperationCaller | null,
) {
  requireCaller(caller);
  const date = await socialDateOrToday(input.date);
  const stores = await socialStores(env);
  try {
    const pending = await stores.approvals.listPending(date);
    const approvals = [];
    for (const record of pending) {
      const draft = await stores.ledger.getDraft(date, record.channel);
      if (!draft) continue;
      approvals.push({
        date,
        channel: record.channel as z.infer<typeof SocialChannelSchema>,
        draftId: record.draftId,
        requestedAtMs: record.requestedAtMs,
        text: draft.text,
        status: draft.status,
      });
    }
    return { ok: true as const, date, approvals };
  } catch (err) {
    if (err instanceof SupraPubDoorError) throw err;
    throw new SupraPubDoorError(
      500,
      "social_stores_unavailable",
      "Social stores unavailable.",
    );
  }
}

export async function supraPubSocialApprovalDecide(
  env: unknown,
  input: ApprovalDecideInput,
  caller?: SupraPubOperationCaller | null,
) {
  const who = requireCaller(caller);
  const { date, channel, action } = input;
  if (!isBriefDate(date)) {
    throw new SupraPubDoorError(400, "invalid_date", "date must be YYYY-MM-DD.");
  }
  const stores = await socialStores(env);
  const draft = await stores.ledger.getDraft(date, channel);
  if (!draft) {
    throw new SupraPubDoorError(
      404,
      "draft_not_found",
      `no draft for ${channel} on ${date}`,
    );
  }
  if (draft.status === "posted" || draft.status === "failed") {
    throw new SupraPubDoorError(
      409,
      "draft_already_decided",
      `draft for ${channel} on ${date} is already ${draft.status}`,
    );
  }
  const rawEnv = env as Record<string, string | undefined>;
  const [{ buildSocialEnv, parseSocialConfig }, approvalActions, publisher, liveTransport] =
    await Promise.all([
      import("../core/socialConfig"),
      import("../adapters/socialApprovalActions"),
      import("../adapters/socialPublisher"),
      import("../adapters/socialLiveTransport"),
    ]);
  // Rendered from environment.config.json via buildSocialEnv; a
  // still-set env var wins (legacy route semantics preserved).
  const socialEnv = buildSocialEnv(rawEnv);
  if (action === "reject") {
    const rejected = await approvalActions.rejectSocialDraft({
      store: stores.ledger,
      approvals: stores.approvals,
      date,
      channel,
    });
    if (!rejected.ok) {
      throw new SupraPubDoorError(409, "approval_conflict", rejected.error);
    }
    return { ok: true as const, rejected: true as const, date, channel };
  }
  if (!parseSocialConfig(socialEnv).postingEnabled) {
    throw new SupraPubDoorError(
      409,
      "social_posting_disabled",
      "social posting is not enabled",
    );
  }
  const approved = await approvalActions.approveAndPublish({
    env: socialEnv,
    tokens: {
      X_ACCESS_TOKEN: rawEnv.X_ACCESS_TOKEN,
      THREADS_ACCESS_TOKEN: rawEnv.THREADS_ACCESS_TOKEN,
      FACEBOOK_PAGE_ACCESS_TOKEN: rawEnv.FACEBOOK_PAGE_ACCESS_TOKEN,
      INSTAGRAM_ACCESS_TOKEN: rawEnv.INSTAGRAM_ACCESS_TOKEN,
      LINKEDIN_ACCESS_TOKEN: rawEnv.LINKEDIN_ACCESS_TOKEN,
      LINKEDIN_AUTHOR_URN: rawEnv.LINKEDIN_AUTHOR_URN,
    },
    store: stores.ledger,
    approvals: stores.approvals,
    transport: liveTransport.createFetchSocialTransport(),
    dryRunSink: publisher.createMemoryDryRunSink(),
    nowMs: Date.now(),
    date,
    channel,
    approver: who.userLogin,
  });
  if (!approved.ok) {
    throw new SupraPubDoorError(409, "approval_conflict", approved.error);
  }
  const publish = approved.channelResult
    ? {
        channel: approved.channelResult.channel,
        disposition: approved.channelResult.disposition,
        draftId: approved.channelResult.draftId,
        outcome: approved.channelResult.outcome,
        ...(approved.channelResult.platformPostId !== undefined
          ? { platformPostId: approved.channelResult.platformPostId }
          : {}),
        ...(approved.channelResult.reason !== undefined
          ? { reason: approved.channelResult.reason }
          : {}),
      }
    : undefined;
  return {
    ok: true as const,
    approved: true as const,
    date,
    channel,
    ...(publish ? { publish } : {}),
  };
}

export async function supraPubSocialPosts(
  env: unknown,
  input: DateInput,
  caller?: SupraPubOperationCaller | null,
) {
  requireCaller(caller);
  const date = await socialDateOrToday(input.date);
  const stores = await socialStores(env);
  const { resolvePostUrl, resolveSubmissionEndpoint } = await import(
    "../adapters/socialPublisher"
  );
  try {
    const drafts = await stores.ledger.listDrafts(date);
    const posts = drafts.map((draft) => ({
      channel: draft.channel as z.infer<typeof SocialChannelSchema>,
      draftId: draft.id,
      date: draft.date,
      status: draft.status,
      text: draft.text,
      platformPostId: draft.platformPostId ?? null,
      submissionEndpoint: resolveSubmissionEndpoint(draft.channel),
      postUrl: resolvePostUrl(draft.channel, draft.platformPostId),
      createdAtMs: draft.createdAtMs,
      ...(draft.approval ? { approval: draft.approval } : {}),
    }));
    return { ok: true as const, date, posts };
  } catch (err) {
    if (err instanceof SupraPubDoorError) throw err;
    throw new SupraPubDoorError(
      500,
      "social_stores_unavailable",
      "Social stores unavailable.",
    );
  }
}

export async function supraPubSocialTokenHealth(
  env: unknown,
  _input: Record<string, never>,
  caller?: SupraPubOperationCaller | null,
) {
  requireCaller(caller);
  const rawEnv = env as Record<string, string | undefined>;
  const { checkAllTokenHealth } = await import(
    "../adapters/socialTokenHealth"
  );
  // Status only: configured/unconfigured + validity per channel,
  // never a token value. No live transport is wired, so validity
  // is unknown by design — never assumed valid.
  const channels = await checkAllTokenHealth({
    X_ACCESS_TOKEN: rawEnv.X_ACCESS_TOKEN,
    THREADS_ACCESS_TOKEN: rawEnv.THREADS_ACCESS_TOKEN,
    FACEBOOK_PAGE_ACCESS_TOKEN: rawEnv.FACEBOOK_PAGE_ACCESS_TOKEN,
    INSTAGRAM_ACCESS_TOKEN: rawEnv.INSTAGRAM_ACCESS_TOKEN,
    LINKEDIN_ACCESS_TOKEN: rawEnv.LINKEDIN_ACCESS_TOKEN,
    LINKEDIN_AUTHOR_URN: rawEnv.LINKEDIN_AUTHOR_URN,
  });
  return { ok: true as const, channels };
}
