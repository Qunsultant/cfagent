/**
 * Issue #3773 — the chat surface's per-registration channel read:
 * GET /api/copilot-channels?registration=<id>.
 *
 * The copilot chat composer renders its voice affordance (the mic)
 * exactly when the ACTIVE registration's voice channel resolves
 * effective. That resolution is the platform's, not the client's:
 * the #3738 switch resolver (src/services/copilotChannels.ts —
 * stored > env > code-default) composed with the #3720 class-level
 * activation, projected through the shared routes-layer helper
 * (copilotChannelProjection.ts) — the same projection the Stock
 * Copilot status read serves (#3738), so the panel and the
 * composer can never disagree about whether voice serves. No
 * second resolver and no client-side precedence live here or in
 * the caller.
 *
 * The read is per-login (the stored layer is the login's own
 * setting), so it carries the copilot route family's fail-closed
 * discipline: without the instance's verified login context there
 * is nothing to resolve (401). An unknown registration is a 400 —
 * never a silent fall-back to another registration's switches.
 *
 * The same family serves the voice channel's MODEL backend
 * endpoints (the backend switch is src/services/
 * copilotVoiceBackend.ts — the channel gates presence, the switch
 * chooses how):
 *
 *   POST /api/copilot-channels/voice/stt?registration=<id>
 *     { audioBase64, contentType? } → { text }
 *     The recorded audio runs through the Workers AI STT model
 *     (resolveAiModelName task key "voiceStt") on env.AI.
 *   POST /api/copilot-channels/voice/tts?registration=<id>
 *     { text } → audio bytes (audio/mpeg)
 *     The reply text runs through the TTS model (task key
 *     "voiceTts").
 *
 * Both carry the family's discipline (401 without a verified
 * login, 400 for an unknown registration), then the channel gate
 * (voice not effective ⇒ 403 COPILOT_CHANNEL_DISABLED), then the
 * backend gate: the endpoints serve the MODEL backend only — a
 * registration resolving to webspeech, or a missing AI binding,
 * is refused by name (503 voice_backend_unavailable), never a
 * silent fallback. Model failures are named too (502
 * voice_stt_model_failed / voice_tts_model_failed).
 *
 * Issue #3796 — ONE voice implementation, keyed by SURFACE: the
 * same handler also serves the surface-parameterized routes,
 *
 *   GET  /api/voice/backend?surface=<id>
 *     → { surface, voiceBackend: { backend, source } }
 *   POST /api/voice/stt?surface=<id>   (same contract as above)
 *   POST /api/voice/tts?surface=<id>   (same contract as above)
 *
 * where a surface is a copilot registration or the trading desk
 * (`trading-desk`). The copilot paths above are the compatibility
 * form of the same routes (surface = the registration) and keep
 * working unchanged. Each surface passes through ITS OWN
 * availability gate before the shared backend gate: a copilot
 * surface keeps the channel gate (403 COPILOT_CHANNEL_DISABLED);
 * the desk surface composes with the desk's own gate — the #3429
 * broker gate the desk turn route enforces (a tenant whose
 * selected broker is not the desk's broker gets the 501
 * BROKER_CHANNEL_UNAVAILABLE refusal, before any model runs).
 * The desk's turn route and its gates are untouched: reuse here
 * is at the voice layer (capture/playback backends, models),
 * never the conversation layer.
 *
 * Issue #3741 — the ONE resolver's read + write door lives in
 * this route family (it is the stored layer's settings family):
 *
 *   GET  /api/copilot-channels/config?entry=<id>[&registration=][&surface=][&className=]
 *     → { entry, identity, value, source, pinned, issues, refusals }
 *     The entry's resolution for the named identity, through
 *     the one resolver (src/services/agentConfigRegistry.ts),
 *     with the effective source and pin state named.
 *   POST /api/copilot-channels/config
 *     { entry, value, registration?, surface?, className? }
 *     → { ok, entry, key, value, resolution }
 *     A stored-layer write through the resolver's write core:
 *     the write lands in the login's own mas_settings (the
 *     platform's settings machinery — no parallel store), is
 *     audited (agent_config.write: who, key, old → new, layer),
 *     and refuses BY NAME — 403 AGENT_CONFIG_PINNED for an
 *     operator-pinned entry, 400 AGENT_CONFIG_INVALID_VALUE /
 *     AGENT_CONFIG_WRITE_UNSUPPORTED / AGENT_CONFIG_UNKNOWN_ENTRY,
 *     500 AGENT_CONFIG_WRITE_UNAVAILABLE when the host has no
 *     settings writer. This door is what gives the #3796
 *     voice-backend surface keys (copilot_voice_backend:<surface>)
 *     their first write path. The family's discipline holds:
 *     401 without a verified login; tenant writes are per-login,
 *     as the stored layer already is.
 */

import {
  COPILOT_CHANNEL_DISABLED,
  isCopilotRegistrationId,
  type CopilotRegistrationId,
} from "../../../services/copilotChannels";
import {
  AGENT_CONFIG_INVALID_VALUE,
  AGENT_CONFIG_PINNED,
  AGENT_CONFIG_UNKNOWN_ENTRY,
  AGENT_CONFIG_WRITE_UNAVAILABLE,
  getAgentConfigEntry,
  resolveAgentConfig,
  resolveAgentConfigAsync,
  writeAgentConfigValue,
  writeAgentConfigValueAsync,
  type AgentConfigIdentity,
} from "../../../services/agentConfigRegistry";
import "../../../services/agentScheduleLoopSettings";
import { SCREENER_ND_AGENT_CLASS } from "../../../config/screenerModes";
import {
  isVoiceSurfaceId,
  resolveVoiceBackend,
  VOICE_BACKEND_UNAVAILABLE,
  VOICE_STT_MODEL_FAILED,
  VOICE_TTS_MODEL_FAILED,
  type VoiceSurfaceId,
} from "../../../services/copilotVoiceBackend";
import { base64ToBytes } from "../../../services/reportBlobStore";
import { resolveTenantBroker } from "../../../services/tenantProviders";
import { resolveAiModelName } from "../../../agents/model";
import {
  projectCopilotChannelStatuses,
  projectCopilotVoiceBackend,
  projectVoiceBackend,
} from "./copilotChannelProjection";
import { channelBrokerRefusal } from "./tradingIntegrations";
import type { Env } from "../../../types";
import type { ScreenerExecutionContext } from "../../../agents/orchestrator/scheduleMaintenance";
import type { UniversalEnvContext } from "../../../config/environment";
import type { ExecutionContext } from "../../../security/executionContext";

/** The subset of OrchestratorAgent surface this handler needs. */
export interface CopilotChannelsRouteDeps {
  env: Env;
  /** The instance's acting identity (settings are per-login). */
  getScreenerExecutionContext: () => Promise<ScreenerExecutionContext | undefined>;
  /** The instance's settings reader (the resolver's stored layer). */
  readSettingRaw: (key: string) => string | null;
  /** The instance's settings writer (#3741 config write door).
   *  Optional because read-only hosts omit it; a config write
   *  without it fails closed (500) rather than reporting
   *  success while storing nothing (the #2482 discipline). */
  writeSetting?: (key: string, value: string) => void;
  /**
   * Issue #7481 — the async D1-backed reader/writer for entries
   * whose `storedBackend` is "d1" (the agentic-loop settings).
   * The closures are login-scoped by the caller (the D1 table is
   * one row per login). A "d1" entry served without these fails
   * closed by name — never a silent fall-back to the DO store.
   */
  readSettingRawAsync?: (key: string) => Promise<string | null>;
  writeSettingAsync?: (key: string, value: string) => Promise<void>;
  /** Config writes are audited (optional: read-only hosts omit it). */
  audit?: (
    type: string,
    agent: "orchestrator",
    payload: Record<string, unknown>,
  ) => void;
}

/**
 * The voice endpoints' availability gate for ONE surface
 * (#3796): each surface is gated by its own semantics, composed
 * here — never silently widened or narrowed.
 *
 * - A copilot surface keeps the #3738 channel gate: the voice
 *   channel must resolve effective (switch + class activation),
 *   else the family's 403 COPILOT_CHANNEL_DISABLED.
 * - The trading-desk surface composes with the desk's own #3429
 *   gate — the same broker gate the desk turn route enforces
 *   before it builds its service: a tenant whose selected broker
 *   is not the desk's broker gets the 501
 *   BROKER_CHANNEL_UNAVAILABLE refusal (the ONE refusal
 *   implementation, routes/tradingIntegrations.ts). The #3720
 *   copilot-context lift belongs to copilot-context turns on the
 *   turn route; a desk-surface voice call carries no copilot
 *   context, so no lift applies here.
 *
 * Returns the refusal Response, or null when the surface serves.
 */
async function voiceSurfaceGate(
  surfaceId: VoiceSurfaceId,
  deps: CopilotChannelsRouteDeps,
): Promise<Response | null> {
  if (isCopilotRegistrationId(surfaceId)) {
    const channels = await projectCopilotChannelStatuses({
      registrationId: surfaceId,
      readSettingRaw: deps.readSettingRawAsync ?? deps.readSettingRaw,
      env: deps.env,
    });
    if (!channels.voice.effective) {
      return Response.json(
        {
          error: COPILOT_CHANNEL_DISABLED,
          message: `The voice channel is not enabled for the ${surfaceId} copilot.`,
        },
        { status: 403 },
      );
    }
    return null;
  }
  const selectedBroker = await resolveTenantBroker(deps.env);
  if (selectedBroker !== "etrade") {
    return channelBrokerRefusal(selectedBroker);
  }
  return null;
}

/**
 * Handles the copilot channel-projection read, the copilot voice
 * endpoints, and the #3796 surface-parameterized voice routes.
 * Returns a Response on match, null when the path does not match
 * (the orchestrator then continues its sequential matching).
 */
/**
 * Assemble the #3741 identity a config call names: a copilot
 * registration, a voice surface, and/or an agent class. The two
 * migrated choices carry class defaults when the caller names
 * none (the chat/NLQ choice belongs to the orchestrator class;
 * the screener ND choice to the screener class) — every other
 * entry resolves exactly the identity it is given.
 */
function agentConfigIdentity(
  entry: string,
  fields: { registration?: unknown; surface?: unknown; className?: unknown },
): { identity: AgentConfigIdentity } | { error: string } {
  const identity: AgentConfigIdentity = {};
  if (fields.registration !== undefined && fields.registration !== null) {
    if (!isCopilotRegistrationId(fields.registration)) {
      return {
        error:
          "Unknown copilot registration (expected one of: general, options, stock)",
      };
    }
    identity.registrationId = fields.registration as CopilotRegistrationId;
  }
  if (fields.surface !== undefined && fields.surface !== null) {
    if (!isVoiceSurfaceId(fields.surface)) {
      return {
        error:
          'Unknown voice surface (expected a copilot registration or "trading-desk")',
      };
    }
    identity.surfaceId = fields.surface;
  }
  if (typeof fields.className === "string" && fields.className.trim()) {
    identity.className = fields.className.trim();
  } else if (entry === "chatNlqMode") {
    identity.className = "OrchestratorAgent";
  } else if (entry === "screenerNdMode") {
    identity.className = SCREENER_ND_AGENT_CLASS;
  }
  return { identity };
}

export async function handleCopilotChannelsRoutes(
  // #6983: the composed pair leads every handler signature.
  execution: ExecutionContext | undefined,
  universal: UniversalEnvContext | undefined,
  deps: CopilotChannelsRouteDeps,
  request: Request,
  url: URL,
  path: string,
  sessionId: string,
): Promise<Response | null> {
  if (
    execution instanceof Request &&
    universal instanceof URL &&
    typeof deps === "string" &&
    typeof request === "string" &&
    url && typeof (url as any) === "object"
  ) {
    const legacyDeps = url as unknown as CopilotChannelsRouteDeps;
    return handleCopilotChannelsRoutes(
      undefined,
      undefined,
      legacyDeps,
      execution,
      universal,
      deps,
      request,
    );
  }
  void execution;
  void universal;
  const isConfigRead =
    path.endsWith("/copilot-channels/config") && request.method === "GET";
  const isConfigWrite =
    path.endsWith("/copilot-channels/config") && request.method === "POST";
  const isChannelsRead =
    path.endsWith("/copilot-channels") && request.method === "GET";
  const isCopilotVoiceStt =
    path.endsWith("/copilot-channels/voice/stt") && request.method === "POST";
  const isCopilotVoiceTts =
    path.endsWith("/copilot-channels/voice/tts") && request.method === "POST";
  const isSurfaceBackendRead =
    path.endsWith("/voice/backend") && request.method === "GET";
  const isSurfaceVoiceStt =
    path.endsWith("/voice/stt") && request.method === "POST" && !isCopilotVoiceStt;
  const isSurfaceVoiceTts =
    path.endsWith("/voice/tts") && request.method === "POST" && !isCopilotVoiceTts;
  const isVoiceStt = isCopilotVoiceStt || isSurfaceVoiceStt;
  const isVoiceTts = isCopilotVoiceTts || isSurfaceVoiceTts;
  if (
    !isChannelsRead &&
    !isVoiceStt &&
    !isVoiceTts &&
    !isSurfaceBackendRead &&
    !isConfigRead &&
    !isConfigWrite
  ) {
    return null;
  }

  // Fail closed: without the instance's verified login context
  // there is no "own instance" whose switches could resolve.
  const executionContext = await deps
    .getScreenerExecutionContext()
    .catch(() => undefined);
  if (!executionContext?.userLogin) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }

  // Issue #3741 — the one resolver's config read + write door.
  if (isConfigRead || isConfigWrite) {
    const body = isConfigWrite
      ? ((await request.json().catch(() => null)) as Record<string, unknown> | null)
      : null;
    const field = (name: string): unknown =>
      isConfigWrite ? body?.[name] : url.searchParams.get(name) ?? undefined;
    const entry = field("entry");
    if (typeof entry !== "string" || !getAgentConfigEntry(entry)) {
      return Response.json(
        {
          error: AGENT_CONFIG_UNKNOWN_ENTRY,
          message: `Unknown agent config entry "${typeof entry === "string" ? entry : ""}".`,
        },
        { status: 400 },
      );
    }
    const assembled = agentConfigIdentity(entry, {
      registration: field("registration"),
      surface: field("surface"),
      className: field("className"),
    });
    if ("error" in assembled) {
      return Response.json({ error: assembled.error }, { status: 400 });
    }
    const { identity } = assembled;
    const def = getAgentConfigEntry(entry)!;
    // Issue #7481 — a D1-backed entry resolves/writes through the
    // async D1 deps. A D1 WRITE without them fails closed by name
    // (503) rather than falling back to the DO store; a D1 READ
    // without them goes through the async resolver, which names
    // the missing reader in `issues` and fails closed to null —
    // the read contract (reads never throw; issues surface). All
    // other entries keep the sync DO-backed path (their move is
    // separate work, not this issue).
    const isD1Entry = def.storedBackend === "d1";
    const hasD1Deps = Boolean(deps.readSettingRawAsync || deps.writeSettingAsync);
    if (isD1Entry && isConfigWrite && !hasD1Deps) {
      return Response.json(
        {
          error: AGENT_CONFIG_WRITE_UNAVAILABLE,
          message: `Agent config entry "${entry}" lives in D1, and this host offers no D1 settings writer — failing closed rather than writing a DO store.`,
        },
        { status: 503 },
      );
    }

    if (isConfigRead) {
      const resolved = isD1Entry
        ? await resolveAgentConfigAsync(entry, identity, {
            readSettingRaw: deps.readSettingRaw,
            readSettingRawAsync: deps.readSettingRawAsync,
            env: deps.env,
          })
        : resolveAgentConfig(entry, identity, {
            readSettingRaw: deps.readSettingRaw,
            env: deps.env,
          });
      return Response.json({
        entry,
        identity,
        value: def.formatValue(resolved.value),
        source: resolved.source,
        pinned: resolved.pinned,
        issues: resolved.issues,
        refusals: resolved.refusals,
      });
    }

    const value = field("value");
    if (typeof value !== "string" || !value.trim()) {
      return Response.json(
        {
          error: AGENT_CONFIG_INVALID_VALUE,
          message: "Field 'value' must be a non-empty string.",
        },
        { status: 400 },
      );
    }
    const result = isD1Entry
      ? await writeAgentConfigValueAsync(
          {
            readSettingRaw: deps.readSettingRaw,
            readSettingRawAsync: deps.readSettingRawAsync,
            writeSetting: deps.writeSetting,
            writeSettingAsync: deps.writeSettingAsync,
            audit: deps.audit
              ? (type, payload) => deps.audit?.(type, "orchestrator", payload)
              : undefined,
            env: deps.env,
            actor: executionContext.userLogin,
          },
          entry,
          identity,
          value,
        )
      : writeAgentConfigValue(
          {
            readSettingRaw: deps.readSettingRaw,
            writeSetting: deps.writeSetting,
            audit: deps.audit
              ? (type, payload) => deps.audit?.(type, "orchestrator", payload)
              : undefined,
            env: deps.env,
            actor: executionContext.userLogin,
          },
          entry,
          identity,
          value,
        );
    if (!result.ok) {
      const status =
        result.error === AGENT_CONFIG_PINNED
          ? 403
          : result.error === AGENT_CONFIG_WRITE_UNAVAILABLE
            ? 500
            : 400;
      return Response.json(
        { error: result.error, message: result.message },
        { status },
      );
    }
    return Response.json({
      ok: true,
      entry,
      key: result.key,
      value: def.formatValue(result.resolution.value),
      resolution: {
        value: def.formatValue(result.resolution.value),
        source: result.resolution.source,
        pinned: result.resolution.pinned,
      },
    });
  }

  // Resolve WHICH surface this call serves: the copilot routes
  // name it by registration (the surface IS the registration);
  // the surface routes name it directly.
  let surfaceId: VoiceSurfaceId;
  if (isChannelsRead || isCopilotVoiceStt || isCopilotVoiceTts) {
    const registration = url.searchParams.get("registration");
    if (!isCopilotRegistrationId(registration)) {
      return Response.json(
        {
          error:
            "Unknown copilot registration (expected one of: general, options, stock)",
        },
        { status: 400 },
      );
    }
    surfaceId = registration;

    if (isChannelsRead) {
      return Response.json({
        registration,
        channels: await projectCopilotChannelStatuses({
          registrationId: registration,
          readSettingRaw: deps.readSettingRawAsync ?? deps.readSettingRaw,
          env: deps.env,
        }),
        voiceBackend: await projectCopilotVoiceBackend({
          registrationId: registration,
          readSettingRaw: deps.readSettingRawAsync ?? deps.readSettingRaw,
          env: deps.env,
        }),
      });
    }
  } else {
    const surface = url.searchParams.get("surface");
    if (!isVoiceSurfaceId(surface)) {
      return Response.json(
        {
          error:
            'Unknown voice surface (expected a copilot registration or "trading-desk")',
        },
        { status: 400 },
      );
    }
    surfaceId = surface;

    if (isSurfaceBackendRead) {
      return Response.json({
        surface,
        voiceBackend: await projectVoiceBackend({
          surfaceId: surface,
          readSettingRaw: deps.readSettingRawAsync ?? deps.readSettingRaw,
          env: deps.env,
        }),
      });
    }
  }

  // The voice endpoints serve the model backend only, and only
  // when the surface itself serves: the surface's availability
  // gate first (named refusal), then the backend gate (503,
  // named — never a silent fallback to webspeech).
  const gateRefusal = await voiceSurfaceGate(surfaceId, deps);
  if (gateRefusal) return gateRefusal;
  const backend = await resolveVoiceBackend({
    surfaceId,
    readSettingRaw: deps.readSettingRawAsync ?? deps.readSettingRaw,
    env: deps.env,
  });
  if (backend.backend !== "model" || !deps.env.AI) {
    return Response.json(
      {
        error: VOICE_BACKEND_UNAVAILABLE,
        message:
          backend.backend !== "model"
            ? isCopilotRegistrationId(surfaceId)
              ? `The ${surfaceId} copilot's voice backend is "${backend.backend}", not "model".`
              : `The ${surfaceId} voice surface's backend is "${backend.backend}", not "model".`
            : "The Workers AI binding is not available in this deployment.",
      },
      { status: 503 },
    );
  }

  const body = (await request.json().catch(() => null)) as Record<
    string,
    unknown
  > | null;
  // The Workers AI binding's run surface, narrowed to the two
  // speech models' input/output shapes.
  const aiRun = (
    deps.env.AI as unknown as {
      run: (
        model: string,
        inputs: Record<string, unknown>,
      ) => Promise<Record<string, unknown>>;
    }
  ).run.bind(deps.env.AI);

  if (isVoiceStt) {
    const audioBase64 =
      typeof body?.audioBase64 === "string" ? body.audioBase64 : "";
    if (!audioBase64) {
      return Response.json(
        { error: "Field 'audioBase64' must be a non-empty base64 string." },
        { status: 400 },
      );
    }
    let audioBytes: Uint8Array;
    try {
      audioBytes = base64ToBytes(audioBase64);
    } catch {
      return Response.json(
        { error: "Field 'audioBase64' must be a non-empty base64 string." },
        { status: 400 },
      );
    }
    const model = resolveAiModelName(deps.env, "voiceStt");
    try {
      const result = await aiRun(model, { audio: Array.from(audioBytes) });
      const text = typeof result?.text === "string" ? result.text.trim() : "";
      if (!text) throw new Error("the STT model returned no transcript");
      return Response.json({ text });
    } catch {
      return Response.json(
        {
          error: VOICE_STT_MODEL_FAILED,
          message: `Speech transcription failed on the configured STT model (${model}).`,
        },
        { status: 502 },
      );
    }
  }

  // isVoiceTts
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) {
    return Response.json(
      { error: "Field 'text' must be a non-empty string." },
      { status: 400 },
    );
  }
  const model = resolveAiModelName(deps.env, "voiceTts");
  try {
    const result = await aiRun(model, { prompt: text });
    const audioBase64 =
      typeof result?.audio === "string" ? result.audio : "";
    if (!audioBase64) throw new Error("the TTS model returned no audio");
    return new Response(base64ToBytes(audioBase64) as unknown as BodyInit, {
      headers: {
        "Content-Type": "audio/mpeg",
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return Response.json(
      {
        error: VOICE_TTS_MODEL_FAILED,
        message: `Speech synthesis failed on the configured TTS model (${model}).`,
      },
      { status: 502 },
    );
  }
}
