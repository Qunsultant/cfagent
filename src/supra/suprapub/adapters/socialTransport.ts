/**
 * Social channel adapter behind the SupraPub transport port
 * (#7579 slice 4, SW-60). The publish itself is the existing
 * per-platform publisher layer moved from
 * `src/agents/social/publisher.ts`, unchanged: posting kill
 * switch, live flag, token/account fail-closed gates and the
 * dry-run default all resolve exactly as before through
 * `resolvePublishTarget`. This adapter only binds that layer to
 * the one transport port so core invokes every channel the same
 * way; it never claims, records, or flips a config flag.
 *
 * A live target with no injected platform transport is a coded
 * failure, never a silent dry-run downgrade (the publisher
 * layer's resolution rule, preserved).
 */
import type { SocialDraft } from "../core/socialDraft";
import type { SocialTransport } from "../ports/socialPorts";
import type {
  DeliverySendResult,
  DeliveryTransportPort,
} from "../ports/transportPorts";
import {
  publishWithPublisher,
  resolvePublishTarget,
  type DryRunSink,
  type PublishEnv,
} from "./socialPublisher";

export interface SocialPublishRequest {
  draft: SocialDraft;
  /** Publish instant (ms) recorded on a dry-run sink entry. */
  nowMs: number;
}

export interface SocialTransportDeps {
  env: PublishEnv;
  /** Platform tokens by env var name; never read from config here. */
  tokens: Record<string, string | undefined>;
  dryRunSink: DryRunSink;
  /** Live platform transport; required only when live publishing resolves. */
  transport?: SocialTransport;
}

export function createSocialTransport(
  deps: SocialTransportDeps,
): DeliveryTransportPort<SocialPublishRequest> {
  return {
    channel: "social",
    async send(request): Promise<DeliverySendResult> {
      const target = resolvePublishTarget(request.draft.channel, {
        env: deps.env,
        tokens: deps.tokens,
        dryRunSink: deps.dryRunSink,
      });
      if (target.kind === "unavailable") {
        return { ok: false, error: target.error };
      }
      if (target.kind === "dry-run") {
        const result = target.publisher.publish(request.draft, request.nowMs);
        return { ok: true, platformPostId: result.platformPostId };
      }
      if (!deps.transport) {
        return { ok: false, error: "no transport provided for live publish" };
      }
      const result = await publishWithPublisher(target.def, {
        token: deps.tokens[target.def.tokenEnvVar],
        accountId: target.def.accountEnvVar
          ? deps.tokens[target.def.accountEnvVar]
          : undefined,
        text: request.draft.text,
        transport: deps.transport,
      });
      return result.ok
        ? { ok: true, platformPostId: result.platformPostId }
        : { ok: false, error: result.error };
    },
  };
}
