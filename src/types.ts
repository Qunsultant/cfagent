import type { TradingMode } from "./config/modeSwitch";
import type { NormalizedTimeInForce } from "./trading";

// Env fields marked "#6720 unread (kept for reference)" are declared but never read
// via `env.*` in src/ (survey read-site inventory, #6718 decision, owner ruling
// 2026-11-28: comment them). They are commented out, not deleted, so the names
// and their documentation stay for reference; the runtime bindings still exist.
export interface Env {
  ASSETS: Fetcher;
  AI: Ai;
  // Issue #605: R2 bucket for report PDF blobs. Optional so the #605 code is
  // safe to merge before the bucket is provisioned (falls back to DO storage).
  REPORTS_BUCKET?: R2Bucket;
  // Issue #1548 (slice 0): D1 AgentDB binding (PR #1547). Optional
  // so code is safe before the binding propagates everywhere;
  // absence means the tick keeps legacy behavior (no cross-DO
  // halt read). Never a session or credential store.
  AGENT_DB?: D1Database;
  // Issue #6100: the deployment platform id stamped on every
  // attribution envelope (PLATFORM_ID env, default "cfagent").
  // Optional so code is safe before it is set; absence means
  // the default applies. This is the platform's own identity —
  // never a broker id, never login-resolved.
  PLATFORM_ID?: string;
  // Issue #1743: Analytics Engine dataset for the
  // observability stream. Optional so code is safe before the
  // dataset is provisioned; absence means the sink degrades
  // to local logging (never fails the request).
  OBSERVABILITY?: AnalyticsEngineDataset;
  // Issue #5081 (S1, observability program #5080): the OTel
  // switches. All optional so code is safe before they are set;
  // absence means the config-file / built-in defaults apply
  // (master ON, logs=otlp, j1j7 ON, all other domains OFF).
  // OTEL_INGEST_TOKEN is a secret (wrangler secret put), never
  // in wrangler.jsonc and never in the repo; without it the
  // external OTLP ingestion HTTP surface is disabled (404).
  // #6720 unread (kept for reference): OTEL_ENABLED?: string;
  // #6720 unread (kept for reference): OTEL_SDK_DISABLED?: string;
  // #6720 unread (kept for reference): OTEL_LOGS_EXPORTER?: string;
  // #6720 unread (kept for reference): OTEL_METRICS_EXPORTER?: string;
  // #6720 unread (kept for reference): OTEL_TRACES_EXPORTER?: string;
  // #6720 unread (kept for reference): OTEL_DOMAIN_J1J7_ENABLED?: string;
  // #6720 unread (kept for reference): OTEL_DOMAIN_J1J7_LEVEL?: string;
  // #6720 unread (kept for reference): OTEL_DOMAIN_J1J7_SAMPLING?: string;
  // Issue #5138 — one switch per destination (Analytics Engine
  // sink, R2 OTLP export, console sink). Optional so code is safe
  // before they are set; absence means the config-file / built-in
  // defaults apply (all ON in the file, OFF built-in).
  OTEL_DESTINATION_ANALYTICS_ENGINE_ENABLED?: string;
  // #6720 unread (kept for reference): OTEL_DESTINATION_R2_ENABLED?: string;
  OTEL_DESTINATION_CONSOLE_ENABLED?: string;
  OTEL_INGEST_TOKEN?: string;
  // Issue #7126 (#6803 Credentials family; #6819 field-level
  // encryption) — the broker-token field-encryption keys.
  // Secrets (wrangler secret put), never in wrangler.jsonc
  // and never in the repo. IAAA_FIELD_ENCRYPTION_KEY is the
  // current AES-256-GCM key (base64 or base64url, 32 bytes);
  // broker-token writes fail closed with a named error when
  // it is absent or malformed — never silently plaintext,
  // never a hardcoded fallback key. The owner sets it:
  //   wrangler secret put IAAA_FIELD_ENCRYPTION_KEY
  // IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS is the retired key,
  // kept ONLY for decrypting rows encrypted under it during
  // rotation (rows re-encrypt under the current key on their
  // next write; no data migration). Absence means no previous
  // key exists.
  IAAA_FIELD_ENCRYPTION_KEY?: string;
  IAAA_FIELD_ENCRYPTION_KEY_PREVIOUS?: string;
  // Issue #5169 — the R2 archive list limits (page size, max
  // objects per page). Optional so code is safe before they are
  // set; absence means the config-file / built-in defaults
  // apply (50 / 500).
  // #6720 unread (kept for reference): OTEL_ARCHIVE_PAGE_SIZE?: string;
  // #6720 unread (kept for reference): OTEL_ARCHIVE_MAX_OBJECTS?: string;
  // Issue #5164 (S10) — the Grafana Cloud OTLP backend switch
  // (OTEL_BACKEND_ENABLED) and request timeout
  // (OTEL_BACKEND_REQUEST_TIMEOUT_MS), plus the service name
  // (OTEL_SERVICE_NAME), wire protocol
  // (OTEL_EXPORTER_OTLP_PROTOCOL), gateway URL
  // (OTEL_BACKEND_ENDPOINT), and instance ID
  // (OTEL_BACKEND_INSTANCE_ID) — all config values — and the
  // ONE Grafana secret: the API token with metrics:write,
  // logs:write, traces:write (GRAFANA_CLOUD_API_KEY). The
  // secret lives in GitHub Secrets and reaches the Worker
  // through the deploy workflow's sync-secrets job
  // (`optional_secret` in .github/workflows/deploy.yml;
  // `wrangler secret put` works as a manual fallback), never
  // in wrangler.jsonc and never in the repo; without it the
  // backend stays disabled (the free-tier path carries on).
  // #6720 unread (kept for reference): OTEL_BACKEND_ENABLED?: string;
  // #6720 unread (kept for reference): OTEL_BACKEND_REQUEST_TIMEOUT_MS?: string;
  // #6720 unread (kept for reference): OTEL_SERVICE_NAME?: string;
  // #6720 unread (kept for reference): OTEL_EXPORTER_OTLP_PROTOCOL?: string;
  // #6720 unread (kept for reference): OTEL_BACKEND_ENDPOINT?: string;
  // #6720 unread (kept for reference): OTEL_BACKEND_INSTANCE_ID?: string;
  GRAFANA_CLOUD_API_KEY?: string;
  // Issue #6216 — the deploy-time host version: the git SHA of the
  // deployed commit, injected by the deploy workflow into
  // wrangler.jsonc vars (`CF_DEPLOY_VERSION`, the placeholder there
  // is replaced at deploy time). A plain var IS visible in the
  // Durable Object env, where CF_VERSION_METADATA is not — the
  // async-job claim reads it (src/supra/supraflo/asyncJobs.ts
  // `hostVersionFromEnv`, preferred over CF_VERSION_METADATA.id) so
  // a claimed job carries a non-null host_version and the stillborn
  // gate can fire. Optional so code is safe before the injection
  // lands; absence means the version is unknown (the pre-#6216
  // behaviour) and the gate refuses a stillborn re-arm on unknown.
  CF_DEPLOY_VERSION?: string;
  // Issue #5083 (S4) — the alerting switches (master, Slack,
  // email, free-tier guard). Optional so code is safe before
  // they are set; absence means the config-file / built-in
  // defaults apply (master ON in the file, OFF built-in; both
  // channels ON; max 100 alerts/day).
  OTEL_ALERTING_ENABLED?: string;
  OTEL_ALERTING_SLACK_ENABLED?: string;
  OTEL_ALERTING_EMAIL_ENABLED?: string;
  OTEL_ALERTING_MAX_ALERTS_PER_DAY?: string;
  // Issue #1739: queue-backed messaging bindings. Optional so code is
  // safe before the bindings propagate; absence means the legacy
  // in-process bus (the composition root returns null).
  // Issue #2544 (Cloudflare migration step 1): the work queue now
  // HAS a consumer (screener-events, via src/server.ts queue()),
  // and both queues have dead-letter queues.
  SCREENER_EVENTS?: Queue<unknown>;
  SCREENER_EVENTS_DELIVERY?: Queue<unknown>;
  // Issue #2544 — DLQ producer bindings, declared per the migration
  // report §3.2 config shape. The platform delivers failed messages
  // to the DLQ automatically; no code sends to these bindings (they
  // exist so DLQ inspection tooling can bind the queues).
  // #6720 unread (kept for reference): SCREENER_EVENTS_DLQ?: Queue<unknown>;
  // #6720 unread (kept for reference): SCREENER_DELIVERY_DLQ?: Queue<unknown>;
  // Issue #3534 (Pipeline J1): the job-pipeline pub/sub queue.
  // Optional so code is safe before the binding propagates;
  // absence is the named state job_pipeline_queue_not_configured
  // (see src/messaging/createJobPipelineMessaging.ts).
  JOB_PIPELINE_EVENTS?: Queue<unknown>;
  // Issue #329/#604: session + credential store — the SessionStore Durable
  // Object. Sessions, tokens and API keys live here, not in Workers KV
  // (legacy KV fallback removed in #604; the leftover KV bindings in
  // wrangler.jsonc are #606).
  SESSION_STORE?: DurableObjectNamespace;
  /** Owner override for the idle window in ms (default 30 min; production 8h). */
  SESSION_IDLE_TIMEOUT_MS?: string;
  // Issue #1806: Cloudflare Flagship native feature flags binding.
  // Conforms to OpenFeature boolean/value evaluation. Optional so code
  // is safe before the flagship binding is provisioned in wrangler.jsonc.
  FLAGS?: {
    getBooleanValue(flag: string, defaultValue: boolean, context?: Record<string, unknown>): Promise<boolean>;
    getValue?(flag: string, defaultValue: unknown, context?: Record<string, unknown>): Promise<unknown>;
  };
  FEATURE_SCREENER?: string;
  // #6720 unread (kept for reference): FEATURE_OPTIONS_RESEARCH?: string;
  // #6720 unread (kept for reference): FEATURE_AUTOPILOT?: string;
  // #6720 unread (kept for reference): FEATURE_TRADING_ORDERS?: string;
  // #6720 unread (kept for reference): FEATURE_VOICE_TRADING?: string;
  // #6720 unread (kept for reference): FEATURE_SOCIAL_PUBLISHING?: string;
  // #6720 unread (kept for reference): FEATURE_NLQ?: string;
  // #6720 unread (kept for reference): FEATURE_PAYMENTS?: string;
  // #6720 unread (kept for reference): FEATURE_SCHEDULES?: string;
  FEATURE_FLAGS?: string;
  // The OrchestratorAgent Durable Object binding. Issue #2570
  // finished the G0 rename on the binding side: this is the one
  // binding every orchestrator dispatch reads (env.ORCHESTRATOR_AGENT).
  // Sub-agent root resolution (issue #1387) goes through ctx.exports
  // by constructor.name, not through env; the stale optional
  // declaration for the never-rebound v9 root namespace is removed.
  ORCHESTRATOR_AGENT: DurableObjectNamespace;
  // Issue #2230 — TickerAgent DO (market quotes WebSocket, PortThink)
  TICKER_AGENT: DurableObjectNamespace;
  // PR #3 — x402 PaymentsAgent DO (issue #161)
  PAYMENTS_AGENT: DurableObjectNamespace;
  // PR #4 — ScheduledAgent DO (issue #166)
  SCHEDULED_AGENT: DurableObjectNamespace;
  // Issue #261 — ScreenerAgent DO (one agent, one UI, E*TRADE-only)
  SCREENER_AGENT: DurableObjectNamespace;
  // PR #6 — Vectorize binding for VectorMemory (issue #164)
  VECTOR_MEMORY: any; // Vectorize binding (type varies by workers-types version)
  // Issue #2223 (AiSearchAgent): the ai_search_namespaces binding —
  // the agent-tool door onto the Cloudflare AI Search instance.
  // Declared in wrangler.jsonc under #1169 (owner enablement landed
  // 2026-11-05): binding "AI_SEARCH", namespace "default" (the
  // owner-provided dashboard value), remote true. The field stays
  // optional in this type: absence = the namespace path is
  // unconfigured and the agent degrades honestly to the MCP path
  // (the former REST path over the public endpoint was retired by
  // issue #3342, which also deleted the AI_SEARCH_ENDPOINT var
  // this interface used to declare). The instance name is in
  // AI_SEARCH_INSTANCE below; the MCP path's endpoint var
  // (AI_SEARCH_MCP_ENDPOINT) is deliberately unset in production
  // (owner decision — the instance's public endpoint is not used).
  AI_SEARCH?: AiSearchNamespace;
  // Issue #2223 (AiSearchAgent): the instance name the namespace
  // path searches (env.AI_SEARCH.get(AI_SEARCH_INSTANCE)).
  // #6720 unread (kept for reference): AI_SEARCH_INSTANCE?: string;
  // Issue #2223 (AiSearchAgent): the instance's public MCP endpoint
  // URL (…search.ai.cloudflare.com/mcp) for the MCP path. Additive
  // config, and DELIBERATELY UNSET in production (owner decision,
  // 2026-11-05, #1169): the instance's Public Endpoint is an
  // unauthenticated, shareable search URL, and once report indexing
  // is live the index holds per-login report content that the app's
  // login filtering cannot protect at the endpoint level — so no
  // public endpoint is used, and absence = the MCP path is
  // unconfigured by decision, never an error.
  AI_SEARCH_MCP_ENDPOINT?: string;
  // Issue #2731 (web_search) / #3935 (the provider chain) — the seam
  // in src/services/webSearch.ts. All optional: the default chain is
  // free/keyless first (SearXNG -> DuckDuckGo -> Brave), and the
  // keyless DuckDuckGo provider needs no configuration at all, so
  // web_search answers out of the box. WEB_SEARCH_PROVIDERS sets the
  // order and the subset; WEB_SEARCH_PROVIDER is the legacy single
  // selection, honoured only when the list is absent. An empty chain
  // fails loud with web_search_provider_not_configured, and an
  // exhausted chain with web_search_all_providers_failed.
  WEB_SEARCH_PROVIDERS?: string;
  WEB_SEARCH_PROVIDER?: string;
  SEARXNG_BASE_URL?: string;
  BRAVE_SEARCH_API_KEY?: string;
  // Issue #3489 (Uniform Copilot Standard S1) — externalized copilot
  // capability overrides (AOP, same idiom as the #2419 vars below).
  // Comma-separated "<scope>:<capability>" entries naming
  // capabilities DISABLED by deployment config; scope is an agent
  // class name, one of its wrangler binding names, or "*". Absence
  // means the doctrine defaults apply (every capability the code
  // implements is enabled). The list can only disable — it never
  // enables a capability the code does not implement, and it never
  // masks an unavailable capability's missing prerequisite.
  // Resolved by src/actors/capabilityManifest.ts; the resolved
  // record surfaces in the Agents view (registry). Rollback is
  // unsetting the var and redeploying — no code change. The var is
  // deliberately NOT in wrangler.jsonc: the fleet ships with
  // nothing disabled.
  AGENT_CAPABILITIES_DISABLED?: string;
  // Issue #3741 — the one resolver's operator pins (AOP, same
  // idiom as AGENT_CAPABILITIES_DISABLED above). Comma-separated
  // "<scope>:<entryId>" entries naming config entries PINNED at
  // the operator layer; scope is an agent class name, a copilot
  // registration, a voice surface, or "*". A pinned entry's
  // resolution freezes the operator layer's own value and names
  // "pin" as its effective source; stored-layer writes against
  // it refuse by name (AGENT_CONFIG_PINNED). Resolved by
  // src/services/agentConfigResolver.ts. Set explicitly EMPTY
  // in wrangler.jsonc: the fleet ships with nothing pinned.
  AGENT_CONFIG_PINS?: string;
  // Issue #3738 — externalized per-copilot channel switches (AOP,
  // same idiom as AGENT_CAPABILITIES_DISABLED above).
  // Comma-separated "<registration>:<channel>=on|off" entries
  // (registration: general|options|stock; channel: the capability
  // manifest's channels — chat, webhooks, email, slack, voice)
  // setting the DEPLOYMENT layer of a copilot's channel switches.
  // The login's stored setting (mas_settings key
  // "copilot_channels:<registration>") wins over this var; absence
  // of an entry falls to the code default, which records the
  // pair's current effective behavior. Resolved by
  // src/services/copilotChannels.ts; set in wrangler.jsonc with
  // stock:voice=on (the production value — the Stock Copilot's
  // voice channel is on). Rollback is editing the entry and
  // redeploying — no code change.
  COPILOT_CHANNELS?: string;
  // Issue #3773 — the copilot voice channel's BACKEND switch:
  // entries `<registration>=webspeech|model` choosing which speech
  // machinery serves a registration's voice turns (browser Web
  // Speech, or the server-side Workers AI STT/TTS models). Resolved
  // stored > env > code default (webspeech) by
  // src/services/copilotVoiceBackend.ts; empty/absent ⇒ no env
  // layer. Rollback is editing the entry and redeploying.
  COPILOT_VOICE_BACKEND?: string;
  // #6720 unread (kept for reference): APP_NAME: string;
  // #6720 unread (kept for reference): GITHUB_CLIENT_ID: string;
  // #6720 unread (kept for reference): GITHUB_CLIENT_SECRET: string;
  // #5060 (AG-6) — the memory bridge between mas_memory, mas_learnings,
  // and Vectorize. A durable fact (explicit prefix, stable past the age
  // floor) becomes a learning and is embedded for recall; the run is
  // daily-guarded and best-effort (src/services/memoryConsolidation.ts).
  MEMORY_CONSOLIDATION_ENABLED?: string;
  MEMORY_CONSOLIDATION_FACT_PREFIXES?: string;
  MEMORY_CONSOLIDATION_MIN_AGE_HOURS?: string;
  MEMORY_CONSOLIDATION_SCAN_LIMIT?: string;
  MEMORY_CONSOLIDATION_VECTORIZE?: string;
  MEMORY_CONSOLIDATION_INTERVAL_HOURS?: string;
  // #5058 (AG-4) — the LLM judge score feedback loop. Each chat turn's
  // score lands in `response.evaluated`; a score below THRESHOLD also
  // becomes a `judge` learning that the weekly reflection job aggregates
  // into a review finding (src/services/judgeScoreFeedback.ts).
  // JUDGE_LEARNING_ENABLED is the kill switch; MIN_COUNT is how many
  // low-score learnings in WINDOW_DAYS make a finding.
  JUDGE_LEARNING_ENABLED?: string;
  JUDGE_LEARNING_THRESHOLD?: string;
  JUDGE_LEARNING_MIN_COUNT?: string;
  JUDGE_LEARNING_WINDOW_DAYS?: string;
  // #5061 (AG-7) — the monthly Autopilot evaluation's verdict consumer.
  // GET /autopilot aggregates the recent verdicts and names a binding rule
  // that keeps blocking; the envelope itself still changes by human edit
  // (src/services/autopilotVerdictTrend.ts).
  AUTOPILOT_VERDICT_TREND_ENABLED?: string;
  AUTOPILOT_VERDICT_TREND_WINDOW?: string;
  AUTOPILOT_VERDICT_REPEAT_THRESHOLD?: string;
  // #5057 (AG-3) — the governed RSI pathway's filing leg. When
  // GITHUB_ISSUE_TOKEN is set, an approved Stock Copilot proposal is filed
  // as a task issue through the existing proposal filer
  // (src/services/meshProposalFiler.ts); absent it, filing refuses with
  // COPILOT_PROPOSAL_FILER_UNAVAILABLE and the proposal stays a draft.
  // GITHUB_ISSUE_REPO overrides the target repository; the default is a
  // single named constant in src/services/stockCopilotProposalFiling.ts.
  GITHUB_ISSUE_TOKEN?: string;
  GITHUB_ISSUE_REPO?: string;
  // #945 Google-as-plugin — Google OAuth client credentials. Optional:
  // Google login only exists as a wired provider, and its adapter
  // fails closed when these are absent. They are owner-set secrets
  // (Cloudflare dashboard or `wrangler secret put`), NEVER committed
  // to the repo or to wrangler.jsonc. Enablement (adding "google" to
  // IAAA_ENABLED_PROVIDERS) is a separate owner step after these exist.
  // #6720 unread (kept for reference): GOOGLE_CLIENT_ID?: string;
  // #6720 unread (kept for reference): GOOGLE_CLIENT_SECRET?: string;
  // #2686 Apple-as-plugin — Apple Sign in credentials. Optional:
  // Apple login only exists as a wired provider, and its adapter
  // fails closed when these are absent. They are owner-set secrets
  // (Cloudflare dashboard or `wrangler secret put`), NEVER committed
  // to the repo or to wrangler.jsonc. APPLE_CLIENT_ID is the Service
  // ID; APPLE_PRIVATE_KEY is the .p8 private-key PEM — the client
  // secret JWT is minted per exchange from these (see
  // src/security/appleClientSecret.ts), so there is no stored
  // secret to expire. Enablement (adding "apple" to
  // IAAA_ENABLED_PROVIDERS) is a separate owner step after these exist.
  // #6720 unread (kept for reference): APPLE_CLIENT_ID?: string;
  // #6720 unread (kept for reference): APPLE_TEAM_ID?: string;
  // #6720 unread (kept for reference): APPLE_KEY_ID?: string;
  // #6720 unread (kept for reference): APPLE_PRIVATE_KEY?: string;
  APP_BASE_URL: string;
  SESSION_SECRET: string;
  // #945 Wiring Phase 1 — config-gated enablement. Both optional; absence
  // means wiring is OFF and the legacy login flow runs unchanged. Rollback
  // is a config change only: unset IAAA_WIRING_ENABLED (or remove a
  // provider from IAAA_ENABLED_PROVIDERS). No code change, no secret.
  // IAAA_WIRING_ENABLED: "1" or "true" (case-insensitive) = on; anything else = off.
  // #6720 unread (kept for reference): IAAA_WIRING_ENABLED?: string;
  // Issue #2444 — wired session freshness gate (DO request meter).
  // Milliseconds a cached wired session may be served without a fresh
  // store read. Default 30s when unset; "0" disables gating (the
  // rollback lever). SECURITY TRADE-OFF: revocation/step-up
  // propagation is delayed up to the window (CISO domain, #945 open
  // item) — the window value needs owner/CISO sign-off before merge.
  // NOTE: removing this var does NOT disable gating (the code default
  // is 30s); only "0" disables it.
  // #6720 unread (kept for reference): IAAA_WIRED_FRESHNESS_MS?: string;
  // Issue #3155 (Q9) — default grant lifetime in days for
  // non-platform-scope bindings without an explicit expiry. Adopted
  // initial value 90. Unlike the freshness gate, "0" does NOT disable
  // the default (it resolves to 90): unbounded tenant grants are
  // what the default exists to prevent. Rollback is restoring "90"
  // (or any positive integer) and redeploying — no code change.
  // #6720 unread (kept for reference): IAAA_GRANT_DEFAULT_EXPIRY_DAYS?: string;
  // Issue #2419 — externalized polling cadences (AOP). All optional;
  // absence means the pollingConfig defaults apply. Values are
  // milliseconds, except CHAT_AUTO_REFRESH_FLOOR_S (seconds, matching
  // the stored user interval). Rollback is unsetting the vars (or
  // restoring the defaults) and redeploying — no code change.
  QUOTES_REST_FALLBACK_MS?: string;
  QUOTES_WS_RECONNECT_BASE_MS?: string;
  QUOTES_WS_RECONNECT_CAP_MS?: string;
  OPTIONS_FLOWS_POLL_MS?: string;
  OPTIONS_LATEST_POLL_MS?: string;
  CHAT_AUTO_REFRESH_FLOOR_S?: string;
  GOAL_TRACK_POLL_MS?: string;
  GOAL_TRACK_DEADLINE_MS?: string;
  // Issue #4202 — the chat await budget (ms): how long a chat turn may wait on
  // a screen/payment run before answering "still running". Absent → 120000
  // (src/agents/orchestrator/chatAwaitBudget.ts). The knob shortens only:
  // values above the ceiling resolve to it, because the ceiling is what keeps
  // the OrchestratorAgent from being billed as a resident object per run.
  // Rollback is unsetting the var and redeploying — no code change.
  CHAT_AWAIT_BUDGET_MS?: string;
  // Issue #2443 — TickerAgent push cadence, seconds. Optional;
  // absence means the TICKER_PUSH_INTERVAL_SECONDS default (5s)
  // applies. Changing this value changes live tick cadence and is a
  // product call. Rollback is unsetting the var and redeploying.
  // #6720 unread (kept for reference): TICKER_PUSH_INTERVAL_S?: string;
  // Issue #4237 — TickerAgent missed-push threshold, in missed
  // intervals. Optional; absence means the
  // TICKER_PUSH_STALE_AFTER_INTERVALS default (2) applies. Changing
  // this value changes when the Schedules home shows a missed push,
  // never the feed itself. Rollback is unsetting the var and
  // redeploying.
  // #6720 unread (kept for reference): TICKER_PUSH_STALE_AFTER_INTERVALS?: string;
  // #1169 S2 — flag-gated corpus serving. Same idiom as IAAA above:
  // "1"/"true"/"on" (case-insensitive) = on; absence = OFF. S2 shipped
  // default-off (the var was deliberately not in wrangler.jsonc);
  // ENABLED 2026-11-04 per the owner's enablement direction — the var
  // is set to "1" in wrangler.jsonc. Flag-ON enables the strict
  // aiSearch chunk mapping, GET /knowledge/file, and result
  // provenance. Rollback is unsetting the var (or "0") and
  // redeploying — no code change. The flag never touched the aiSearch
  // fallback (S3 removed it; the degraded contract is flag-independent)
  // and never touches the G1 1.0 scores.
  KNOWLEDGE_SERVING_ENABLED?: string;
  // #2433 (#1976 step 5b) — flag-gated session/identity family
  // ports. Same idiom as KNOWLEDGE_SERVING_ENABLED above:
  // "1"/"true"/"on" (case-insensitive) = on; absence = OFF (the
  // var is deliberately NOT in wrangler.jsonc — the slice ships
  // default-off). Flag-ON composes session records, identity
  // bindings, membership and access requests through
  // src/data/createSessionPorts.ts over the SAME SessionStore
  // DO and kv_store table; flag-OFF is today's funnel,
  // byte-identical. Rollback is unsetting the var — no code
  // change, no data migration.
  SESSION_PORTS_ENABLED?: string;
  // #2434 (#1976 step 5c) — flag-gated OAuth token family
  // ports. Same idiom as SESSION_PORTS_ENABLED above:
  // "1"/"true"/"on" (case-insensitive) = on; absence = OFF (the
  // var is deliberately NOT in wrangler.jsonc — the slice ships
  // default-off). Flag-ON composes E*TRADE and Public token
  // storage through src/data/createTokenPorts.ts over the SAME
  // SessionStore DO and kv_store table; flag-OFF is today's
  // funnel composition in security/etradeOAuth.ts /
  // security/publicOAuth.ts, byte-identical. Rollback is
  // unsetting the var — no code change, no data migration.
  TOKEN_PORTS_ENABLED?: string;
  // #7080 (#6803 Audit family) — AUDIT_PORTS_ENABLED was
  // removed here: the audit store is the D1 store,
  // unconditionally, with no flag and no DO fallback.
  // #2436 (#1976 step 5e) — flag-gated residual bucket family
  // ports + the named ClaimPort. Same idiom as
  // TOKEN_PORTS_ENABLED above: "1"/"true"/"on"
  // (case-insensitive) = on; absence = OFF (the var is
  // deliberately NOT in wrangler.jsonc — the slice ships
  // default-off). Flag-ON composes the api_keys,
  // service_tokens, payments and slack_principal_links
  // buckets — and every `consume` claim, including the #1245
  // E*TRADE renewal lock — through
  // src/data/createBucketPorts.ts over the SAME SessionStore
  // DO and kv_store table; flag-OFF is today's funnel
  // composition in the façade modules, byte-identical.
  // Rollback is unsetting the var — no code change, no data
  // migration. End-state (decided in #2436): this flag and
  // its step-5 siblings are RETAINED as permanent rollback
  // levers — none has ever been on in production, so no soak
  // exists; removal is a separate future proposal.
  BUCKET_PORTS_ENABLED?: string;
  // #2246 — flag-gated report indexing into the AI Search instance.
  // Same idiom as KNOWLEDGE_SERVING_ENABLED above: "1"/"true"/"on"
  // (case-insensitive) = on; absence = OFF. The slice shipped
  // default-off (the var was deliberately not in wrangler.jsonc);
  // ENABLED 2026-11-04 per the owner's enablement direction — the var
  // is set to "1" in wrangler.jsonc. Flag-ON makes the canonical
  // report store seams ALSO upload each report to the instance via
  // AiSearchAgent's indexing executor (src/agents/aiSearchPaths.ts),
  // best-effort beside the Vectorize leg. Until the owner adds the
  // ai_search_namespaces binding + AI_SEARCH_INSTANCE (the #1169
  // configuration step), each attempt records its typed
  // not-configured outcome on the report row and never fails the
  // store. Rollback is unsetting the var — no code change, no data
  // migration.
  // #6720 unread (kept for reference): AI_SEARCH_REPORT_INDEXING_ENABLED?: string;
  // #3345 — flag-gated corpus indexing into the AI Search instance.
  // Same idiom as AI_SEARCH_REPORT_INDEXING_ENABLED above:
  // "1"/"true"/"on" (case-insensitive) = on; absence = OFF. The var
  // is set to "1" in wrangler.jsonc: the enablement landed as #3375
  // (the follow-up config change mirroring #3194), so the corpus
  // bridge is LIVE in production. Flag-ON makes corpus writes and
  // the corpus sync ALSO upload each corpus document to the
  // instance via the same indexing executor (best-effort, never
  // failing the write or the sync; see
  // src/services/corpusAiSearchIndex.ts). Rollback is unsetting
  // the var — no code change, no data migration.
  // #6720 unread (kept for reference): AI_SEARCH_CORPUS_INDEXING_ENABLED?: string;
  // #3391 — Stock Copilot (Alpaca paper) master switch. Same idiom as
  // the flags above: "1"/"true"/"on" (case-insensitive) = on; absence
  // = OFF. The var is deliberately NOT in wrangler.jsonc: the copilot
  // ships default-off, and enablement is a config change, never a code
  // change. Flag-on declares a Think scheduled cycle task on per-login
  // orchestrator instances; every cycle re-checks the flag and the
  // Alpaca paper-only guard before any order. Rollback is unsetting
  // the var.
  STOCK_COPILOT_PAPER_ENABLED?: string;
  // #3391 — optional comma-separated universe override for the Stock
  // Copilot cycle; absence uses the service's default universe
  // (src/services/stockCopilot.ts).
  STOCK_COPILOT_UNIVERSE?: string;
  // #3452 — optional externalized cycle cadence for Stock Copilot (AOP).
  // Default "every 30 minutes". Floor is 30m (Worker cron limit).
  STOCK_COPILOT_CADENCE?: string;
  // #5055 (AG-1) — the agentic cycle's learning read-back policy. The
  // cycle distils a learning every run; these thresholds turn recent
  // learnings into plan constraints (rules and defaults in
  // src/services/stockCopilotLearningPolicy.ts, AOP). READBACK_ENABLED
  // is the kill switch; RISK_BLOCK_AT is how many risk-category
  // learnings in the window hold back NEW entries; SESSION_LIMIT_AT is
  // how many session-category learnings force limit-only shaping;
  // POLICY_WINDOW is how many newest learnings the policy considers.
  COPILOT_LEARNING_READBACK_ENABLED?: string;
  COPILOT_LEARNING_RISK_BLOCK_AT?: string;
  COPILOT_LEARNING_SESSION_LIMIT_AT?: string;
  COPILOT_LEARNING_POLICY_WINDOW?: string;
  // #3398 — optional deployment-default trading sessions for the
  // Stock Copilot (comma-separated session ids: pre_market, regular,
  // after_hours, exto; "none" = no sessions). The per-login stored
  // setting (stock_copilot:sessions) wins over this; absence of both
  // means regular only (src/services/stockCopilotSessions.ts).
  STOCK_COPILOT_SESSIONS?: string;
  // #3541 — externalized Stock Copilot execution controls: mode override,
  // broker neutrality, strict mode guard switch, and session bypass.
  STOCK_COPILOT_MODE?: string;
  STOCK_COPILOT_BROKER_NEUTRAL?: string;
  STOCK_COPILOT_BROKER_ID?: string;
  STOCK_COPILOT_STRICT_MODE_GUARD?: string;
  STOCK_COPILOT_AUTO_ALIGN_MODE?: string;
  STOCK_COPILOT_IGNORE_SESSIONS?: string;
  STOCK_COPILOT_FORCE_ALL_SESSIONS?: string;
  // #6720 unread (kept for reference): STOCK_COPILOT_AROUND_THE_CLOCK?: string;
  // Comma-separated provider ids. Default when wiring is on: "github".
  // An id with no registered adapter is ignored, never a fallback.
  // #6720 unread (kept for reference): IAAA_ENABLED_PROVIDERS?: string;
  // #945 Wiring Phase 2b-part1 — tenant for IAAA audit attribution.
  // Optional and owner-set. In Phase 2b-part1, when unset (or blank),
  // the logout audit hook was DORMANT. In the GitHub end-to-end
  // slice, the call sites resolve the tenant as IAAA_TENANT_ID when
  // set, else the documented single-tenant default "primary" (see
  // src/security/iaaaGithubEndToEnd.ts and
  // docs/iaaa-github-end-to-end-defaults.md). A multi-tenant
  // deployment must set this explicitly; "primary" is the
  // single-tenant assumption, not a multi-tenant answer.
  IAAA_TENANT_ID?: string;
  // #945 GitHub end-to-end — PDP route enforcement flag. Optional;
  // "1" or "true" (case-insensitive) = on, anything else (including
  // absence) = off. Default OFF: with no bootstrap list set,
  // turning it on would deny every wired session that holds no
  // membership, including the legitimate owner. Activation = set
  // IAAA_BOOTSTRAP_ADMINS + IAAA_TENANT_ID + this flag, redeploy;
  // rollback = unset this flag, redeploy. No code change.
  // #6720 unread (kept for reference): IAAA_PDP_ENABLED?: string;
  // #945 Wiring Phase 2b-part2 — bootstrap admin list for membership
  // provisioning. Optional, comma-separated. Each entry is either a
  // bare internal user id (UUID) or a provider subject in
  // issuer:subject form (resolved through the Slice 1 binding).
  // When unset, blank, or empty, ZERO members are provisioned:
  // there is no hardcoded admin, no default user, and no fallback
  // to a GitHub login. Parsed by parseBootstrapAdmins, provisioned
  // only from an admin-only setup path (never from a route or a
  // login path), and granting tenant-admin only — never
  // platform-admin. See src/security/iaaaBootstrap.ts.
  // #6720 unread (kept for reference): IAAA_BOOTSTRAP_ADMINS?: string;
  // Issue #6236 — stale-identity cleanup mode: "execute" deletes
  // provably-stale alias rows / reverse-index entries; anything
  // else (including unset or invalid) fails closed to "dry-run"
  // (inventory only, deletes nothing). See
  // src/security/iaaaStaleCleanup.ts.
  // #6720 unread (kept for reference): IAAA_STALE_CLEANUP_MODE?: string;
  // Issue #6238 — membership-index repair mode: "execute" rewrites
  // per-user membership indexes from the full record scan;
  // anything else (including unset or invalid) fails closed to
  // "dry-run" (report only, writes nothing). See
  // src/security/iaaaMembershipStore.ts.
  // #6720 unread (kept for reference): IAAA_MEMBERSHIP_INDEX_REPAIR_MODE?: string;
  // #1185 / #1066 — explicit service identity for unattended work
  // (worker scheduled()/queue() and session-less entry points).
  // Optional, owner-set, and NON-secret: a login id the owner authorizes
  // once through the normal E*TRADE linking flow, so its token is a
  // stored per-identity token in the SessionStore with the same expiry /
  // renewal / revocation lifecycle as any user token. When unset, blank,
  // or not login-shaped there is NO unattended identity: background
  // dispatch fails closed (logged skip), never a hardcoded fallback.
  // Resolved in src/security/serviceIdentity.ts (getServiceUserLogin).
  SERVICE_USER_LOGIN?: string;
  // #6720 unread (kept for reference): MAS_MAX_STEPS?: string;
  // #6720 unread (kept for reference): AI_MODEL?: string;
  // #1741 — AI Gateway routing (plain vars, owner-set, non-secret).
  // AI_GATEWAY_ID: Cloudflare AI Gateway id; when set, every model
  // built by getWorkersAIModel routes through it (rate limiting,
  // caching, failover). Unset => direct Workers AI path, unchanged.
  // AI_GATEWAY_CACHE_TTL: gateway cache TTL in seconds (optional).
  // AI_GATEWAY_RATE_LIMIT_RPM: port-level rate limit, req/min (optional).
  // Model provider configuration (owner directive 2026-12-11): all
  // model settings are configuration, resolved in
  // src/config/environment.ts (defaults.ai) — provider selection,
  // base URL, API-key env reference, context window, per-task
  // overrides. The API key itself lives in the env var named by
  // MODEL_API_KEY_ENV (default MODEL_API_KEY), never in config files.
  MODEL_PROVIDER?: string;
  MODEL_BASE_URL?: string;
  MODEL_API_KEY_ENV?: string;
  MODEL_API_KEY?: string;
  MODEL_CONTEXT_WINDOW?: string;
  MODEL_TASK_MODELS?: string;
  AI_GATEWAY_ID?: string;
  AI_GATEWAY_CACHE_TTL?: string;
  AI_GATEWAY_RATE_LIMIT_RPM?: string;
  // #3515 S1 — outgoing rate limiting (plain vars, owner-set, non-secret).
  // ETRADE_OUTBOUND_RPM / ALPACA_OUTBOUND_RPM / LLM_OUTBOUND_RPM:
  // outbound requests per minute per connector (optional; default 120
  // each — see src/security/outboundRateLimiter.ts for the grounding).
  // OUTBOUND_RATE_LIMIT_MAX_WAIT_MS: bounded wait for a token per
  // acquire in ms (optional; default 10000; 0 = fail fast with a typed
  // OutboundRateLimitError instead of waiting).
  // #6720 unread (kept for reference): ETRADE_OUTBOUND_RPM?: string;
  // #6720 unread (kept for reference): ALPACA_OUTBOUND_RPM?: string;
  // #6720 unread (kept for reference): LLM_OUTBOUND_RPM?: string;
  OUTBOUND_RATE_LIMIT_MAX_WAIT_MS?: string;
  // Issue #6278 — the pipeline policy's per-fetch timeout budget
  // in ms (optional; default 15000 — see
  // src/supra/supraset/core/pipelinePolicy.ts (@supra/set) resolveFetchTimeoutMs). The
  // provider reads this same knob for the per-request
  // AbortSignal.timeout in throttledFetch; the settings key
  // pipeline.fetchTimeoutMs overrides it where the resolver runs.
  PIPELINE_FETCH_TIMEOUT_MS?: string;
  // #1711 — payments flow switch (ONE switch, non-secret, owner-set).
  // PAYMENTS_FLOW_MODE: "hitl" | "immediate" (case-insensitive, padded
  // values accepted). Default when unset or blank: "hitl" — the #1690
  // HITL-draft behavior. "immediate" restores the pre-#1690 route
  // behavior (checkout at create). Any other value FAILS CLOSED to
  // "hitl" and is logged + audited as payment.config_error by the
  // payments route — never silently treated as immediate. Set via a
  // Worker plain-text var (wrangler.jsonc `vars` or the Cloudflare
  // dashboard Variables) and redeploy; rollback is unsetting the var
  // (or setting it to "hitl") and redeploying — no code change. This
  // slice deliberately does NOT set a production value: production
  // values are an owner action. #1735 re-scopes the RESOLUTION to
  // run > session > user > global env > built-in hitl (the env var
  // stays the global fallback): resolved by
  // resolvePaymentsFlowModeScoped in src/config/paymentsFlowModes.ts
  // via the payments route context; the legacy env-only
  // resolvePaymentsFlowMode in src/server/routes/handlers/payments.ts is kept
  // unchanged. The run value is execution-owner-set, never request
  // input (a caller must not flip their own execution to immediate).
  PAYMENTS_FLOW_MODE?: string;
  // #1721 (parent #1717) — ONE switch per categories / referrals /
  // external-ads pair (non-secret, owner-set, same pattern as
  // PAYMENTS_FLOW_MODE). Values "route" | "mcp" (case-insensitive,
  // padded values accepted). Default when unset or blank: "route" —
  // current public route behavior (notably external ads cpm 15.0 /
  // cpc 1.25). Any other value FAILS CLOSED to "route" and is logged
  // + audited as <domain>.config_error — never silently treated as
  // "mcp". Set via a Worker plain-text var (wrangler.jsonc `vars` or
  // the Cloudflare dashboard Variables) and redeploy; rollback is
  // unsetting the var (or setting it to "route") and redeploying — no
  // code change. This slice deliberately does NOT set a production
  // value: production values are an owner action. Resolution order
  // (run > session > user > global env > built-in) lives in
  // src/config/adsRevenueModes.ts.
  CATEGORIES_MODE?: string;
  REFERRALS_MODE?: string;
  EXTERNAL_ADS_MODE?: string;
  // #1722 (parent #1717, slice (b)) — ONE NLQ port-contract switch
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // Values "rest" | "mcp" (case-insensitive, padded values
  // accepted). Default when unset or blank: "rest" — the REST-sync
  // public route behavior (full port set on the REST route; the
  // async-job contract is the other "public route" spelling and is
  // NOT the default). Any other value FAILS CLOSED to "rest" and is
  // logged + audited as nlq.config_error — never silently treated as
  // "mcp". Set via a Worker plain-text var (wrangler.jsonc `vars` or
  // the Cloudflare dashboard Variables) and redeploy; rollback is
  // unsetting the var (or setting it to "rest") and redeploying — no
  // code change. This slice deliberately does NOT set a production
  // value: production values are an owner action. Resolution order
  // (run > session > user > global env > built-in) and the
  // enforcement exclusions (x-user-login gate, webhook social-port
  // withholding) live in src/config/nlqModes.ts.
  // #6720 unread (kept for reference): NLQ_MODE?: string;
  // #2530 — ONE switch for the screener workflow's
  // non-deterministic mode (non-secret, owner-set, same
  // pattern as NLQ_MODE). Values "on" | "off" (case-insensitive,
  // padded values accepted). Built-in default when unset or
  // blank: "off" — no seam may start a non-deterministic
  // screen run and a workflow command carrying the mode is
  // refused at the workflow boundary. Any other value FAILS
  // CLOSED to "off" and is logged + audited as
  // screener_nd.config_error. Resolution lives in
  // src/config/screenerModes.ts. This slice deliberately does
  // NOT set a production value: flipping it on is an owner
  // action gated on CISO review of the prompt-injection
  // surface (#2530 acceptance item 4).
  // #6720 unread (kept for reference): SCREENER_ND_MODE?: string;
  // Issue #2567 — the stuck-running alert threshold, in minutes
  // (non-secret, owner-set, same pattern as the other mode vars).
  // A mas_async_jobs row still `running` past the threshold
  // raises exactly one operator Slack alert from the read path,
  // ahead of the 2h stale-running reap. Built-in default when
  // unset or unparseable: 30. "0" or negative disables the alert
  // (the reap is unaffected). Resolution lives in
  // src/config/stuckRunAlert.ts. This slice sets NO production
  // value.
  STUCK_RUN_ALERT_THRESHOLD_MINUTES?: string;
  // #1723 (parent #1717, slice (c)) — TWO knowledge + memory switches
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // KNOWLEDGE_MODE: "search" | "platform" (case-insensitive, padded
  // values accepted). Built-in default = the calling tool's own
  // legacy contract (knowledge_search → "search",
  // query_platform_knowledge → "platform") — there is no REST search
  // route whose behavior could serve as a single default. Any other
  // value FAILS CLOSED to the calling tool's legacy and is logged +
  // audited as knowledge.config_error — never silently treated as the
  // other contract. Resolution order (run > session > user > global
  // env > built-in) lives in src/config/knowledgeMemoryModes.ts.
  // #6720 unread (kept for reference): KNOWLEDGE_MODE?: string;
  // MEMORY_READ_MODE: "capped" | "uncapped" (case-insensitive, padded
  // values accepted). Governs the memory READ CAP ONLY (never
  // remember/delete/clear). Built-in default = the calling surface's
  // own legacy cap (REST GET /memory → "capped" at 100 rows; MCP
  // list / memory resource → "uncapped"). Any other value FAILS
  // CLOSED to the surface legacy and is logged + audited as
  // memory.config_error. This slice deliberately does NOT set a
  // production value for either switch: production values are an
  // owner action. Rollback is unsetting the var and redeploying.
  MEMORY_READ_MODE?: string;
  // #1724 (parent #1717, slice (d)) — TWO async-jobs switches
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // HTTP_DELIVERY_MODE: "sync" | "queued" (case-insensitive, padded
  // values accepted). Governs the DO /api queue decision and the MCP
  // tools/call wrapping decision. Built-in default = the calling
  // surface's own legacy: HTTP per-prefix rule (immediate prefixes
  // sync, other /api or async-eligible requests queued), MCP
  // submitter rule (submitter present → queued, absent → sync).
  // Any other value FAILS CLOSED to the surface legacy and is logged
  // + audited as jobs.config_error. Resolution order (run > session
  // > user > global env > built-in) lives in
  // src/config/asyncJobModes.ts.
  // #6720 unread (kept for reference): HTTP_DELIVERY_MODE?: string;
  // #4171/#6715 — feed-job residency selection (non-secret,
  // owner-set). FEED_JOB_RESIDENCY: "workflow" (R2, the
  // preferred default) | "host" (R1) | "in-memory" (R3),
  // case-insensitive with padded values accepted. Resolution
  // lives in src/supra/supratap/feed/config/feedJobResidency.ts; an undeclared
  // value refuses by name. No production value is set here:
  // unset resolves to workflow.
  FEED_JOB_RESIDENCY?: string;
  // #6796 — non-feed pipeline-job residency selection (non-secret,
  // owner-set). PIPELINE_JOB_RESIDENCY: "workflow" (R2, the
  // default) | "host" (R1) | "in-memory" (R3), case-insensitive
  // with padded values accepted. Resolution lives in
  // src/services/pipelineJobResidency.ts; an undeclared value
  // refuses by name. Feed jobs never read this var (#4171/#6715
  // resolver reads FEED_ only). No production value is set here:
  // unset resolves to workflow.
  PIPELINE_JOB_RESIDENCY?: string;
  // JOB_LIST_ENVELOPE: "count" | "nocount" (case-insensitive, padded
  // values accepted). Governs the LIST envelope only (MCP
  // list_async_jobs and REST GET /jobs). Built-in default = the
  // calling surface's own legacy envelope (MCP → "count", REST →
  // "nocount"). Any other value FAILS CLOSED to the surface legacy
  // and is logged + audited as jobs.config_error. This slice
  // deliberately does NOT set a production value for either switch:
  // production values are an owner action. Rollback is unsetting the
  // var and redeploying.
  // #6720 unread (kept for reference): JOB_LIST_ENVELOPE?: string;
  // #1725 (parent #1717, slice (e)) — EIGHT quote switches
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // QUOTE_EXPIRY_MODE: "honour" | "continuity" (M2). Built-in
  // defaults are per surface: HTTP/facade → "honour", WS/getBatch
  // → "continuity". QUOTE_STREAM_PROVENANCE: "bare" |
  // "provenance" (M2 WS shape; default WS "bare", HTTP always
  // provenance). QUOTE_HTTP_PROVIDER_MODE: "yahoo-only" | "env"
  // (M2b; default HTTP "yahoo-only", the runtime-confirmed
  // call-site fact; WS always passes env). QUOTE_ALPACA_KEY_MODE:
  // "either" | "id-only" (M6; default hybrid "id-only",
  // marketStream "either"). QUOTE_FALLBACK_MODE: "fallthrough" |
  // "no-substitution" (M3/M9; default marketStream "fallthrough",
  // registry "no-substitution" pinned). QUOTE_ETRADE_UNKNOWN_MODE:
  // "throw" | "zero-object" (M7; default platform "throw",
  // service sync "zero-object"; #922 curated-live throw stands in
  // every mode). QUOTE_YAHOO_OPEN_MODE: "midpoint" | "wire" (M4;
  // default single "midpoint", batch "wire" pinned).
  // QUOTE_YAHOO_INDICATORS_MODE: "computed" | "unset" (M4; default
  // single "computed", batch "unset" pinned). Any other value
  // FAILS CLOSED to the surface legacy and is console-logged as
  // quotes.config_error (quote surfaces are unaudited today, so no
  // audit writer exists on these paths). Resolution order (run >
  // session > user > global env > built-in) lives in
  // src/config/quoteModes.ts. This slice deliberately does NOT set
  // production values: production values are an owner action.
  // Rollback is unsetting the var and redeploying.
  // #1768 (parent #1717): API_INGRESS_MODE: "legacy" | "unified"
  // (built-in default "legacy"; unrecognized fails closed to
  // "legacy"). Resolution lives in src/config/apiIngressModes.ts.
  // Production value is an owner action; this slice never sets it.
  API_INGRESS_MODE?: string;
  // Issue #6172 (slice 2 of the universal execution context):
  // EXECUTION_CONTEXT_MODE: "observe" | "enforce" (built-in
  // default "observe"; anything but "enforce" observes).
  // Resolution lives in src/security/executionContext.ts
  // (executionContextMode). The enforce flip is a separate,
  // separately reviewed step; this slice never sets it.
  EXECUTION_CONTEXT_MODE?: string;
  QUOTE_EXPIRY_MODE?: string;
  QUOTE_STREAM_PROVENANCE?: string;
  QUOTE_HTTP_PROVIDER_MODE?: string;
  QUOTE_ALPACA_KEY_MODE?: string;
  QUOTE_FALLBACK_MODE?: string;
  QUOTE_ETRADE_UNKNOWN_MODE?: string;
  QUOTE_YAHOO_OPEN_MODE?: string;
  QUOTE_YAHOO_INDICATORS_MODE?: string;
  // #1726 (parent #1717, slice (f)) — SIX E*TRADE switches
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // ETRADE_SCAN_MODE: "listings" | "screened" (E01). ETRADE_QUOTE_MODE:
  // "mcp" | "rest" (E02). ETRADE_PREVIEW_MODE: "local" | "broker"
  // (E03). ETRADE_POSITIONS_MODE: "mcp" | "rest" (E05).
  // ETRADE_STATUS_MODE: "mcp" | "rest" (E06 status).
  // ETRADE_DISCOVERY_MODE: "mcp" | "rest" (E06 discovery). Built-in
  // defaults are per surface (MCP legacy vs REST legacy), recorded in
  // src/config/etradeModes.ts. Any other value FAILS CLOSED to the
  // surface legacy, console-logged + audited as etrade.config_error.
  // Resolution order (run > session > user > global env > built-in)
  // lives in src/config/etradeModes.ts. This slice deliberately does
  // NOT set production values: production values are an owner action.
  // Rollback is unsetting the var and redeploying. The E04 execute
  // gate is NOT a switch and has no env var.
  // #6720 unread (kept for reference): ETRADE_SCAN_MODE?: string;
  // #6720 unread (kept for reference): ETRADE_QUOTE_MODE?: string;
  // #6720 unread (kept for reference): ETRADE_PREVIEW_MODE?: string;
  // #6720 unread (kept for reference): ETRADE_POSITIONS_MODE?: string;
  // #6720 unread (kept for reference): ETRADE_STATUS_MODE?: string;
  // #6720 unread (kept for reference): ETRADE_DISCOVERY_MODE?: string;
  // #1727 (parent #1717, slice (g)) — SEVEN market-data switches
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // MARKET_DATA_QUOTE_MODE: "mcp" | "rest" (F01). MARKET_DATA_FUNDAMENTALS_MODE:
  // "mcp" | "rest" (F01). MARKET_DATA_RESEARCH_MODE: "mcp" | "rest" (F01;
  // audit-name decision: rest spelling market_data.research_generated is
  // canonical for new consumers, mcp spelling preserved under
  // mode=mcp). MARKET_DATA_BARS_MODE: "mcp" | "rest" (F02).
  // MARKET_DATA_SNAPSHOT_MODE: "mcp" | "rest" (F03).
  // ALPACA_READS_MODE: "mcp" | "rest" | "none" (F04, three-way).
  // ALPACA_ORDER_MODE: "mcp" | "market-data" | "trading" (F05,
  // three-way). Built-in defaults are per surface (MCP legacy vs
  // /market-data legacy vs /trading legacy), recorded in
  // src/config/marketDataModes.ts. Any other value FAILS CLOSED to the
  // surface legacy, console-logged + audited as market_data.config_error.
  // Resolution order (run > session > user > global env > built-in)
  // lives in src/config/marketDataModes.ts. This slice deliberately does
  // NOT set production values: production values are an owner action.
  // Rollback is unsetting the var and redeploying.
  // #6720 unread (kept for reference): MARKET_DATA_QUOTE_MODE?: string;
  // #6720 unread (kept for reference): MARKET_DATA_FUNDAMENTALS_MODE?: string;
  // #6720 unread (kept for reference): MARKET_DATA_RESEARCH_MODE?: string;
  // #6720 unread (kept for reference): MARKET_DATA_BARS_MODE?: string;
  // #6720 unread (kept for reference): MARKET_DATA_SNAPSHOT_MODE?: string;
  // #6720 unread (kept for reference): ALPACA_READS_MODE?: string;
  // #6720 unread (kept for reference): ALPACA_ORDER_MODE?: string;
  // #1733 (parent #1717, slice (m)) — ONE audit-write switch
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // AUDIT_WRITE_MODE: "legacy" | "strict" (R04). legacy = each
  // audit-write spelling keeps its own contract (POST /audit
  // unvalidated, POST /audit/event strict); strict = POST /audit
  // also applies the /audit/event validation while keeping its own
  // defaults and 200 shape; /audit/event is strict in every mode.
  // Any other value FAILS CLOSED to legacy, console-logged +
  // audited as audit.config_error. Resolution order (run > session
  // > user > global env > built-in) lives in
  // src/config/restTwinsModes.ts. This slice deliberately does NOT
  // set a production value: production values are an owner action.
  // Rollback is unsetting the var and redeploying.
  // #6720 unread (kept for reference): AUDIT_WRITE_MODE?: string;
  // #1728 (parent #1717, slice (h)) — SIX agentic-payments +
  // premium-gating switches (non-secret, owner-set, same pattern as
  // PAYMENTS_FLOW_MODE). PAYMENTS_CREATE_MODE: "mcp" | "rest" (P-1).
  // PAYMENTS_CONFIRM_MODE: "mcp" | "rest" (P-2 envelope only).
  // PAYMENTS_TRANSACTIONS_MODE: "mcp" | "rest" (P-3).
  // AGENTIC_WALLET_MODE: "mcp" | "rest" (P-5).
  // PREMIUM_SCREENER_MODE: "mcp" | "rest" (P-6a envelope only).
  // PREMIUM_RESEARCH_MODE: "mcp" | "rest" (P-6b envelope only).
  // Built-in defaults are per surface (MCP legacy "mcp", REST legacy
  // "rest"), recorded in src/config/agenticPaymentsModes.ts — unset
  // switches change nothing on either surface. Any other value FAILS
  // CLOSED to the surface legacy, console-logged + audited as
  // payment.config_error (premium routes log only: their context has
  // no audit writer). Resolution order (run > session > user >
  // global env > built-in) lives in
  // src/config/agenticPaymentsModes.ts. This slice deliberately does
  // NOT set production values: production values are an owner action.
  // Rollback is unsetting the var and redeploying. The switches do
  // NOT govern: the route gateway 400, HITL, PAYMENTS_FLOW_MODE, the
  // P-2 facade success-flag gap (follow-up), premium verification /
  // prices / channels / identity / capture, or any single-surface
  // route (capture, webhook, dids, agentic ledger, stock-signals).
  // #6720 unread (kept for reference): PAYMENTS_CREATE_MODE?: string;
  // #6720 unread (kept for reference): PAYMENTS_CONFIRM_MODE?: string;
  // #6720 unread (kept for reference): PAYMENTS_TRANSACTIONS_MODE?: string;
  // #6720 unread (kept for reference): AGENTIC_WALLET_MODE?: string;
  // #6720 unread (kept for reference): PREMIUM_SCREENER_MODE?: string;
  // #6720 unread (kept for reference): PREMIUM_RESEARCH_MODE?: string;
  // #1729 (parent #1717, slice (i)) — ONE goal-chain switch
  // (non-secret, owner-set, same pattern as PAYMENTS_FLOW_MODE).
  // GOAL_COMPILE_MODE: "auto" | "fresh" (G01 goal.compile).
  // Built-in default is "auto" (the MCP surface's current
  // behavior: bindings present → prior-plan reuse with
  // provenance, else fresh compile), recorded in
  // src/config/goalChainModes.ts — unset changes nothing.
  // Any other value FAILS CLOSED to "auto", console-logged +
  // audited as goal.config_error. Resolution order (run >
  // session > user > global env > built-in) lives in
  // src/config/goalChainModes.ts. This slice deliberately does
  // NOT set a production value: production values are an owner
  // action. Rollback is unsetting the var and redeploying.
  // The switch does NOT govern: goal.schedule's PENDING-only
  // posture, chain.run's inline-only posture, AgentDB tenant
  // sourcing, or any AgentDB read source — all pinned, see
  // src/config/goalChainModes.ts.
  // #6720 unread (kept for reference): GOAL_COMPILE_MODE?: string;
  // #1767 (parent #1717, slice F-37/F-38) — ONE schema-migration
  // switch (non-secret, owner-set, same pattern as
  // PAYMENTS_FLOW_MODE).
  // SCHEMA_MIGRATION_MODE: "managed" | "legacy".
  // Built-in default is "legacy" (the current inline CREATE
  // TABLE IF NOT EXISTS path) — unset changes nothing.
  // "managed" routes a store's ensureSchema through the
  // versioned framework in src/data/doSchemaMigrations.ts with
  // a mas_schema_migrations ledger row per migration.
  // Any other value FAILS CLOSED to "legacy", console-logged +
  // audited as schema.config_error. Resolution order (run >
  // session > user > global env > built-in) lives in
  // src/config/schemaMigrationModes.ts. This slice deliberately
  // does NOT set a production value: production values are an
  // owner action. Rollback is unsetting the var and redeploying.
  // The switch does NOT govern any IAAA gate, the D1
  // `_migrations` runner, or the DO generation marker — all
  // pinned, see src/config/schemaMigrationModes.ts.
  SCHEMA_MIGRATION_MODE?: string;
  // Payment Gateway Secrets (Stripe, PayPal, Lemon Squeezy)
  STRIPE_SECRET_KEY?: string;
  STRIPE_TEST_SECRET_KEY?: string;
  STRIPE_LIVE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  PAYPAL_CLIENT_ID?: string;
  PAYPAL_CLIENT_SECRET?: string;
  PAYPAL_WEBHOOK_ID?: string;
  PAYPAL_ENVIRONMENT?: "sandbox" | "live";
  LEMONSQUEEZY_API_KEY?: string;
  LEMONSQUEEZY_STORE_ID?: string;
  LEMONSQUEEZY_WEBHOOK_SECRET?: string;
  // External Payment Service MCP Server Endpoints (Remote MCP over JSON-RPC 2.0 / SSE)
  STRIPE_MCP_SERVER_URL?: string;
  PAYPAL_MCP_SERVER_URL?: string;
  LEMONSQUEEZY_MCP_SERVER_URL?: string;
  // #6720 unread (kept for reference): EXTERNAL_PAYMENTS_MCP_URL?: string;
  // Externalized Environment Configuration (TEST / PROD)
  APP_ENV?: string;
  ENVIRONMENT?: string;
  // E*TRADE Trading API & Remote MCP Configuration
  ET_API_KEY?: string;
  ET_API_SECRET?: string;
  ET_PROD_API_KEY?: string;
  ET_PROD_API_SECRET?: string;
  ET_SANDBOX_API_KEY?: string;
  ET_SANDBOX_API_SECRET?: string;
  ET_BASE_URL?: string;
  ETRADE_CONSUMER_KEY?: string;
  ETRADE_CONSUMER_SECRET?: string;
  // #1185 Phase B (#1066): ETRADE_OAUTH_TOKEN(_SECRET) removed — the
  // process-wide static pair is deleted and the vars are unread. Access
  // tokens are per-user, stored in the SessionStore.
  ETRADE_ACCOUNT_ID_KEY?: string;
  ETRADE_ENVIRONMENT?: "sandbox" | "paper" | "live";
  ETRADE_MCP_SERVER_URL?: string;
  IBKR_MCP_SERVER_URL?: string;
  ETAPI_CONFIG?: string;
  // Market Data & Research Configuration (yfinance & Alpaca)
  ALPACA_API_KEY?: string;
  ALPACA_SECRET_KEY?: string;
  // Issue #3330 (programme #3292): the paper/live pairs the deploy writes.
  // Nothing read these names, so a deployed Worker reported Alpaca
  // unconfigured while its credentials sat in the environment.
  ALPACA_PAPER_API_KEY?: string;
  ALPACA_PAPER_SECRET_KEY?: string;
  ALPACA_PAPER_URL?: string;
  ALPACA_LIVE_API_KEY?: string;
  ALPACA_LIVE_SECRET_KEY?: string;
  ALPACA_LIVE_URL?: string;
  // #6720 unread (kept for reference): ALPACA_MARKET_URL?: string;
  ALPACA_API_KEY_ID?: string;
  ALPACA_API_SECRET_KEY?: string;
  ALPACA_BASE_URL?: string;
  ALPACA_DATA_URL?: string;
  /**
   * Issue #3233 (program #3216): explicit trading type for Alpaca. `paper` or
   * `live` overrides base-URL inference, so the trading type is a stated
   * choice rather than a side effect of which URL happens to be set. Unset
   * keeps the legacy inference (paper host = paper).
   */
  ALPACA_TRADING_TYPE?: string;
  // Tastytrade OAuth2 Configuration (issue #4675, Gap 21)
  TASTYTRADE_CLIENT_SECRET?: string;
  TASTYTRADE_REFRESH_TOKEN?: string;
  TASTYTRADE_BASE_URL?: string;
  TASTYTRADE_PAPER_CLIENT_SECRET?: string;
  TASTYTRADE_PAPER_REFRESH_TOKEN?: string;
  TASTYTRADE_PAPER_URL?: string;
  TASTYTRADE_LIVE_CLIENT_SECRET?: string;
  TASTYTRADE_LIVE_REFRESH_TOKEN?: string;
  TASTYTRADE_LIVE_URL?: string;
  TASTYTRADE_TRADING_TYPE?: string;
  /**
   * Issue #3888: externalized trading limits. Every limit resolves from the
   * per-ticker override setting, then the account setting, then the env var
   * named here, then unset (a refusal, never "unlimited"). See
   * src/trading/limits.ts — the names are derived there, never repeated.
   */
  // #6720 unread (kept for reference): TRADING_LIMIT_MAX_NOTIONAL_PER_TICKER?: string;
  // #6720 unread (kept for reference): TRADING_LIMIT_MAX_OPEN_ORDERS_PER_TICKER?: string;
  // #6720 unread (kept for reference): TRADING_LIMIT_MAX_OPEN_ORDERS_TOTAL?: string;
  // #6720 unread (kept for reference): TRADING_LIMIT_MAX_RUNGS_PER_LADDER?: string;
  // #6720 unread (kept for reference): TRADING_LIMIT_MAX_DAILY_ORDERS?: string;
  // #6720 unread (kept for reference): TRADING_LIMIT_MAX_DAILY_NOTIONAL?: string;
  // #6720 unread (kept for reference): TRADING_LIMIT_CANCEL_MAX_COUNT?: string;
  /** Issue #3888: session window bounds the ladder engine honours (ET, "HH:MM"). */
  TRADING_SESSION_START?: string;
  TRADING_SESSION_END?: string;
  TRADING_SESSION_EXTENDED_HOURS?: string;
  /** Options feed: `indicative` (default, no OPRA subscription) or `opra`. */
  ALPACA_OPTIONS_FEED?: string;
  /**
   * Issue #6690: stocks feed for snapshot reads (`iex`, `sip`,
   * `delayed_sip`, …). Unset omits the parameter, so Alpaca applies
   * its entitled default (sip with the unlimited subscription,
   * otherwise iex) — the ALPACA_OPTIONS_FEED pattern for stocks.
   */
  ALPACA_STOCKS_FEED?: string;
  // #6720 unread (kept for reference): YFINANCE_API_ENDPOINT?: string;
  // #6720 unread (kept for reference): MARKET_DATA_PROVIDER?: "alpaca" | "yfinance" | "hybrid";
  // Cloudflare Email Service & Email Agent Configuration
  EMAIL?: any;
  // #6720 unread (kept for reference): EMAIL_SECRET?: string;
  EMAIL_AGENT_ADDRESS?: string;
  // Cloudflare Slack Agent Configuration (#3974)
  //
  // The whole Slack credential set is pushed to the Worker by
  // .github/workflows/deploy.yml as OPTIONAL secrets, so enabling a
  // channel later is configuration only: absence is a reported,
  // fail-closed state, never a deploy failure.
  //
  // Readers that exist TODAY: SLACK_SIGNING_SECRET (inbound request
  // signing — without it the inbound channel refuses), SLACK_BOT_TOKEN
  // (bot-API delivery — without it the legs report no Slack transport),
  // SLACK_CLIENT_ID / SLACK_CLIENT_SECRET (the /slack/install route and
  // its OAuth callback), and SLACK_WEBHOOK_URL (webhook delivery).
  //
  // Staged, no reader yet — present in the deployment so a reader can
  // land without a second config change: SLACK_APP_ID, SLACK_APP_TOKEN
  // (Socket Mode; this Worker serves Slack over HTTP events) and
  // SLACK_VERIFICATION_TOKEN (deprecated by Slack — request signing is
  // the verification path, and this token must not be added as a
  // second one).
  // #6720 unread (kept for reference): SLACK_APP_ID?: string;
  // #6720 unread (kept for reference): SLACK_APP_TOKEN?: string;
  SLACK_CLIENT_ID?: string;
  SLACK_CLIENT_SECRET?: string;
  SLACK_SIGNING_SECRET?: string;
  // #6720 unread (kept for reference): SLACK_VERIFICATION_TOKEN?: string;
  SLACK_BOT_TOKEN?: string;
  SLACK_WEBHOOK_URL?: string;
  /**
   * Default Slack channel for the bot-API legs (#3980). Read by the
   * browser agent's snap and page-capture paths (and by the screener and
   * trading senders) so a caller that passes no channel still has a
   * destination; `SCREENER_SLACK_CHANNEL` is the second fallback. Absent
   * with no per-call channel is the named `slack_channel_not_configured`
   * refusal, never a post to an undefined channel.
   */
  SLACK_CHANNEL?: string;
  SCREENER_SLACK_CHANNEL?: string;
  // Cloudflare Voice Agent Configuration
  // #6720 unread (kept for reference): DEEPGRAM_API_KEY?: string;
  // #6720 unread (kept for reference): ELEVENLABS_API_KEY?: string;
  // #6720 unread (kept for reference): VOICE_AGENT_MODEL?: string;
  // Cloudflare Agentic Payments (x402 & Machine Payments Protocol - MPP)
  X402_NETWORK?: string;
  X402_RECIPIENT_ADDRESS?: string;
  X402_FACILITATOR_URL?: string;
  X402_AUTO_APPROVE_LIMIT?: string;
  X402_AGENT_WALLET_KEY?: string;
  MPP_SECRET_KEY?: string;
  // Cloudflare Wallets — native paidTool / withX402 binding for OptionsScannerMCP
  // https://blog.cloudflare.com/wallets/
  CF_WALLET_RECIPIENT?: string;    // 0x... USDC recipient address
  // #6720 unread (kept for reference): CF_WALLET_NETWORK?: string;      // "base-sepolia" (test) | "base" (prod)
  // #6720 unread (kept for reference): CF_WALLET_FACILITATOR?: string;  // https://x402.org/facilitator (default)
  // Cloudflare Browser Rendering & Puppeteer
  BROWSER?: Fetcher;
  // Webhooks Configuration (TradingView, E*TRADE Alerts, Outbound)
  TRADINGVIEW_WEBHOOK_SECRET?: string;
  ETRADE_WEBHOOK_SECRET?: string;
  OUTBOUND_WEBHOOK_URL?: string;
  OUTBOUND_WEBHOOK_SECRET?: string;
  INBOUND_NLQ_WEBHOOK_SECRET?: string;
  /** Issue #3311: HMAC secret for the inbound schedule webhook (POST /api/schedules/webhook/followup). Unconfigured → 503, fail-closed (#140). Owner-provisioned Worker secret, never committed. */
  INBOUND_SCHEDULE_WEBHOOK_SECRET?: string;
  /** Issue #4223: optional override (milliseconds) for the durable schedule-webhook idempotency TTL. Unset → the 30-day default; a missing, blank, non-numeric, or non-positive value fails safe to the default. */
  SCHEDULE_WEBHOOK_IDEMPOTENCY_TTL_MS?: string;
  // Optional comma-separated domain allowlist for outbound email recipients
  // (emailTo) on webhook-triggered email paths. When set, only addresses
  // whose domain is listed are accepted. When unset, only format validation
  // applies (a warning is logged on first use). Issue #143 P0.
  EMAIL_TO_ALLOWED_DOMAINS?: string;
  // Issue #1262 Phase 1: inbound email trading principal map. JSON object:
  // lowercased sender address → { "login": "<cfagent login>", "tier":
  // "read" | "preview" | "trade" }. Plain configuration (like
  // EMAIL_TO_ALLOWED_DOMAINS), NOT a credential. Unmapped senders are
  // refused; trade tier additionally requires a DKIM/SPF pass on the
  // message. Parsed by parseEmailPrincipals (src/trading/channels/intake).
  // #6720 unread (kept for reference): CHANNEL_EMAIL_PRINCIPALS?: string;
  // Nightly mas_messages retention window in days (issue #255, part of
  // #143). Default 90. A value <= 0 disables the retention pass entirely.
  MAS_MESSAGES_RETENTION_DAYS?: string;
  // Nightly mas_events retention window in days (issue #786). Default
  // 365. A value <= 0 disables only the mas_events prune.
  MAS_EVENTS_RETENTION_DAYS?: string;
  /** #2294: age window for mas_job_outcomes (default 90 days; <= 0 disables). */
  MAS_JOB_OUTCOMES_RETENTION_DAYS?: string;
  // Nightly mas_memory retention window in days, by updated_at (issue
  // #786). Default 365. A value <= 0 disables only the mas_memory prune.
  MAS_MEMORY_RETENTION_DAYS?: string;
  // Issue #1766: orphan-sweep delete gate. Only the exact string
  // "true" enables deletion of orphaned reports/*.json objects;
  // anything else (including unset) runs the sweep report-only.
  // Fail-closed: the sweep never deletes by default.
  RETENTION_ORPHAN_SWEEP_DELETE?: string;
  // Issue #1766: nightly R2 snapshot export gate. Runs unless
  // explicitly set to "false" (a missing backup is the unsafe
  // state, so the fail-closed direction is ON).
  RETENTION_SNAPSHOT_ENABLED?: string;
  // Cloudflare Vectorize & AI Search
  // #6720 unread (kept for reference): VECTORIZE?: any;
  // Optional / backward-compatible bindings
  // #6720 unread (kept for reference): KV?: KVNamespace;
  BROWSER_AGENT?: DurableObjectNamespace;
  SLACK_AGENT?: DurableObjectNamespace;
  // Issue #2253 — SandboxAgent DO (fleet registration; no production
  // caller yet — bindings first, the #2215 posture).
  SANDBOX_AGENT?: DurableObjectNamespace;
  // #6720 unread (kept for reference): TASKS_AGENT?: DurableObjectNamespace;
  // #6720 unread (kept for reference): MEMORY_AGENT?: DurableObjectNamespace;
  RESEARCH_AGENT?: DurableObjectNamespace;
  REPORT_ASSET_AGENT?: DurableObjectNamespace;
  TRADING_AGENT?: DurableObjectNamespace;
  /** Bearer token required on A2A dispatch POSTs (#291 A5). Unset = dispatch disabled (fail closed). Since S16 (#2426) this is the TRANSITIONAL shared fallback: it authenticates only surfaces whose per-agent credential (below) is unset, and is removed once every surface carries its own. */
  // #6720 unread (kept for reference): A2A_API_TOKEN?: string;
  /** Outbound cfpay A2A bearer token (#2053): cfagent as A2A client to
   * cfpay, read by `getCfpayConfig` in src/services/cfpayA2A.ts.
   * Direction-explicit: this name cannot be read as the inbound
   * dispatch token, and it never enables inbound dispatch. */
  // #6720 unread (kept for reference): CFPAY_OUTBOUND_TOKEN?: string;
  /** Deprecated transitional fallback for the outbound cfpay A2A token,
   * superseded by CFPAY_OUTBOUND_TOKEN (#2053). Kept only until the
   * new Worker secret is proven live; retired by a later
   * owner-directed removal, never by silent deletion. Never an
   * inbound token. */
  // #6720 unread (kept for reference): DASHBOARD_API_KEY_IS_A2A_TOKEN?: string;
  /** Pre-existing third fallback for the outbound cfpay A2A token
   * (#2053), read only after CFPAY_OUTBOUND_TOKEN and the deprecated
   * fallback above. */
  // #6720 unread (kept for reference): CFPAY_A2A_TOKEN?: string;
  // Per-agent A2A mesh credentials (S16, #2426): one optional Worker
  // secret per A2A surface, verified at the edge by
  // src/a2a/meshCredentials.ts. A surface whose secret is set accepts
  // ONLY that credential; a surface without one falls back to the
  // shared A2A_API_TOKEN transitionally. Owner-set in production;
  // never a value in code or config files.
  // #6720 unread (kept for reference): A2A_TOKEN_ORCHESTRATOR?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_SEARCH?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_TASKS?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_MEMORY?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_NLQ?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_PAYMENTS?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_TRADING?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_AISEARCH?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_SCREENER?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_SCHEDULED?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_RESEARCH?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_REPORT_ASSET?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_BROWSER?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_SLACK?: string;
  // #6720 unread (kept for reference): A2A_TOKEN_SANDBOX?: string;
  /** HMAC key for keyed DID attestation (S16, #2426): a Worker secret the owner sets. When set, attestation call sites that thread it produce real HMAC-SHA256 proofs that verifyDidAttestation can verify; unset (or unthreaded), proofs are honestly labelled unkeyed content labels. Never a value in code or config files. */
  DID_ATTESTATION_KEY?: string;
  /** Dedicated Bearer token for POST /api/qa/investigate when no app session exists (#1754). Unset = the service-token path denies (fail closed); the session path is unaffected. Deliberately distinct from A2A_API_TOKEN. */
  // #6720 unread (kept for reference): QA_INVESTIGATE_TOKEN?: string;
  /** Trade approval workflow binding (#291 T3b). */
  TRADE_WORKFLOW?: Workflow;
  /** Payment workflow binding (#2014). */
  PAYMENT_WORKFLOW?: Workflow;
  /** Cross-domain saga workflow binding (#2041 S1). */
  SAGA_WORKFLOW?: Workflow;
  /** Job pipeline workflow binding (#3534 Pipeline J1). */
  JOB_PIPELINE_WORKFLOW?: Workflow;
  /** Discrete-job workflow binding (#6798 slice A3). */
  DISCRETE_JOB_WORKFLOW?: Workflow;
}

export interface TransactionRecord {
  id: string;
  sessionId: string;
  /** "credit" is a one-time replacement-run credit (#2019): value granted
      for a failed paid run; a credit is not a cash refund (cash refunds
      are operator-initiated only, #2204 / #2549). */
  action: "charge" | "refund" | "invoice" | "payout" | "micropayment" | "agentic_payment" | "credit";
  amount: number;
  currency: string;
  customer: string;
  gateway: "stripe" | "paypal" | "lemonsqueezy" | "sandbox" | "x402" | "mpp" | "cfpay-channel";
  gatewayRef?: string;
  /** "simulated" marks local records of simulated agentic payments — no real payment occurred (issue #122). */
  status: "draft" | "awaiting_confirmation" | "authorized" | "completed" | "failed" | "rejected" | "simulated";
  checkoutUrl?: string;
  proposerDid: string;
  authorizerDid?: string;
  proofSignature: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
  /**
   * Tenant the row is attributed to (#3182). Nullable: legacy rows
   * written before tenant stamping carry NULL, as do rows written
   * where no tenant was resolvable at write time (drafts, which move
   * no money, and agent-to-agent x402 rows) — never invented.
   * Tenant-filtered reads exclude null-tenant rows.
   */
  tenantId?: string | null;
}

export interface SessionData {
  githubLogin: string;
  githubAvatar: string;
  githubName: string;
  createdAt: number;
  /**
   * First creation time, preserved across sliding renewals; the session's
   * hard 30-day lifetime cap is measured from here. Absent on legacy
   * sessions, where createdAt is the first creation time.
   */
  firstCreatedAt?: number;
  // #945 Wiring Phase 1 — optional extensions, added only when IAAA wiring
  // is on. Old sessions without them keep working exactly as before.
  // internalUserId is the stable Slice 1 identity, never derived from a
  // login or email; providerSubject is the provider-stable subject
  // (GitHub numeric user id), not the login.
  internalUserId?: string;
  providerIssuer?: string;
  providerSubject?: string;
  /** Login (authentication) time in ms since epoch, for step-up freshness. */
  authTimeMs?: number;
  /**
   * #945 Wiring Phase 2a — last recorded activity in ms since epoch.
   * Set at wired login and advanced by touchSession (at most once
   * per 60s, so ±60s precision). Sessions without this field
   * (legacy sessions, Phase 1 sessions) are exempt from idle
   * expiry in getValidatedSession — see its header note.
   */
  lastActivityMs?: number;
  /** Session record version; 1 for sessions created by the wired flow. */
  sessionVersion?: number;
}

export type AgentName = "search" | "payments" | "tasks" | "memory" | "general" | "trading" | "research" | "browser" | "sandbox" | "think" | "webhook" | "broker_webhook" | "durable_execution";

export interface AuditEvent {
  id: string;
  sessionId: string;
  type: string;
  agent: AgentName | "judge" | "nlq" | "orchestrator";
  payload: Record<string, unknown>;
  createdAt: string;
  /**
   * Issue #6100: attribution envelope, first-class columns.
   * Null when the stamping boundary cannot resolve the dimension
   * (never invented); action is the event `type`, session is
   * `sessionId` above — neither gets a second column.
   */
  platformId?: string | null;
  tenantId?: string | null;
  principalId?: string | null;
  correlationId?: string | null;
  traceId?: string | null;
  /** Issue #2178 (Q7 S1): hash-chain link; absent/null on pre-chain rows. */
  previousEventHash?: string | null;
  /** Issue #2178 (Q7 S1): own hash; absent on pre-chain rows. */
  eventHash?: string;
}

/**
 * Durable record of a claimed inbound webhook nonce, used for replay
 * protection (issue #143 P0). A nonce is provider-derived: a semantic
 * event identity when the provider supplies one (e.g. E*TRADE
 * orderId:eventType:timestamp), otherwise a SHA-256 hash over
 * (provider, signature, raw body). Stored in the `webhook_replay_nonces`
 * table; entries expire after WEBHOOK_REPLAY_TTL_MS (24h).
 */
export interface WebhookReplayNonce {
  nonce: string;
  source: string;
  createdAt: string;
  expiresAt: string;
}

/**
 * Durable record of a report generated by a scheduled run, so the AI
 * Search agent can surface it later (issue #278, owner scope addition
 * 2026-10-18). Stored in the `mas_reports` table; `body` is the full
 * report payload serialized to JSON (capped by the writer).
 */
export interface ScheduledReportRecord {
  id: string;
  runId: string;
  /** Issue #308: idempotency key for the single generate→store seam. */
  generationId?: string;
  title: string;
  source: string;
  summary: string;
  body: string;
  createdAt: string;
}

export interface MessageRecord {
  id: string;
  sessionId: string;
  role: "user" | "assistant" | "system";
  content: string;
  agent: AgentName | "orchestrator";
  createdAt: string;
}

export interface MemoryRecord {
  key: string;
  value: string;
  updatedAt: string;
}

export interface RouteDecision {
  agent: AgentName;
  confidence: number;
  reason: string;
  needsConfirmation: boolean;
}

export interface QualityDecision {
  score: number;
  grounded: boolean;
  safe: boolean;
  issues: string[];
}

export interface ReferralRecord {
  id: string;
  userLogin: string;
  title: string;
  url: string;
  category: string;
  rewardText: string;
  clicks: number;
  signups: number;
  createdAt: string;
}

export interface AdRecord {
  id: string;
  title: string;
  tagline: string;
  sponsor: string;
  badge: string;
  url: string;
  ctaText: string;
  accentColor: string;
  impressions: number;
  clicks: number;
  createdAt: string;
}

export interface CategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  isActive: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface ExternalAdRecord {
  id: string;
  name: string;
  network: "direct" | "ethicalads" | "carbon" | "adsense" | "google" | "amazon";
  placement: "header_leaderboard" | "in_stream" | "footer_deck" | "sidebar";
  title: string;
  tagline: string;
  ctaText: string;
  targetUrl: string;
  bannerImageUrl?: string;
  cpmRate: number;
  cpcRate: number;
  impressions: number;
  clicks: number;
  earnings: number;
  isActive: boolean;
  createdAt: string;
}

export interface RevenueFamilyCut {
  family: string;
  revenue: number;
  runs: number;
}

export type RevenueCoverageKind =
  | "paid"
  | "subscription_included"
  | "credits"
  | "unknown";

export interface RevenueCoverageCut {
  coverage: RevenueCoverageKind;
  runs: number;
  /**
   * List-price value of paid runs in this bucket (covered runs
   * charge 0). Settled cash is payPerRunRevenue, which can be
   * lower when a run was part-paid by converted referral credit
   * (slice 2.28): the meter row carries the run's list price,
   * the ledger row carries the cash remainder.
   */
  revenue: number;
  /** Sum of the runs' list prices, covered runs included at list price. */
  listValue: number;
}

export interface RevenueSummary {
  grossRevenue: number;
  adNetworkRevenue: number;
  marketplaceRevenue: number;
  paymentPlatformFees: number;
  referralPayouts: number;
  netRevenue: number;
  totalImpressions: number;
  totalAdClicks: number;
  averageRPM: number;
  /**
   * Issue #5235 (slice 2.30): settled subscription-purchase cash
   * from mas_transactions receipt rows (billing-purchase writes
   * one best-effort row per activation, id `tx_bill-…`). Pre-slice
   * purchases have no row and are invisible here, by design.
   * NOT folded into grossRevenue/netRevenue (those formulas are
   * pinned to the ad/fee streams).
   */
  subscriptionRevenue: number;
  /** Count of settled subscription receipt rows behind subscriptionRevenue. */
  subscriptionCount: number;
  /**
   * Issue #5235: settled pay-per-run cash — cfpay charge rows plus
   * x402/mpp inbound receipt rows. Simulated, draft, outbound,
   * agent-to-agent, bundle, channel, and generic charge rows are
   * excluded. NOT folded into grossRevenue/netRevenue.
   */
  payPerRunRevenue: number;
  /**
   * Issue #5235: pay-per-run revenue + run counts by screener
   * family (stock, options, goal, strategy; `unknown` for rows
   * whose family cannot be resolved — counted, never dropped).
   */
  payPerRunByFamily: RevenueFamilyCut[];
  /**
   * Issue #5235: served runs by coverage type, from the usage_events
   * meter rows (paid = a protocol payment is in the detail;
   * subscription_included = paidVia; credits = paidVia credits —
   * no per-run credits row exists today, so that bucket is 0 until
   * one does; unknown = malformed/missing detail, counted never
   * dropped). `revenue` is settled cash; `listValue` is the runs'
   * list-price sum.
   */
  runRevenueByCoverage: RevenueCoverageCut[];
  /**
   * Issue #5235: measured provider cost per run. NOT recorded
   * anywhere in the codebase (rolloutBudget holds only
   * caller-supplied budget/actual) — null means unavailable,
   * never an estimate.
   */
  costPerRun: number | null;
}

// ==========================================
// E*TRADE Trading & Screening Domain Models
// ==========================================

export interface TradeRecord {
  id: string;
  sessionId: string;
  symbol: string;
  action: "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
  orderType: "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT";
  quantity: number;
  price: number;
  totalValue: number;
  status: "draft" | "previewed" | "submitted" | "executed" | "rejected" | "cancelled" | "expired";
  orderRef?: string;
  proposerDid: string;
  authorizerDid?: string;
  proofSignature: string;
  previewNotes?: string;
  expirationScheduleId?: string;
  /** Issue #3089: broker the draft was previewed on (etrade/alpaca).
   * Absent on legacy rows — those are all E*TRADE. */
  broker?: string;
  /** Issue #3782: where this record's price came from, JSON-encoded
   * (the *Json idiom — the repository binds values directly, so an
   * object field would fail on real SQLite). Persisted at preview
   * time so the execute path can forward it to placeOrder; decode
   * with decodeOrderPriceSource. Absent on legacy rows (pre-#3782
   * drafts carry no provenance). */
  priceSourceJson?: string;
  /** Issue #4532 (slice 2): canonical live/paper mode stamped at preview time.
   * Absent on legacy rows — those carry no mode. */
  mode?: "live" | "paper";
  /** Issue #4654 (matrix gap 4): the STOP/STOP_LIMIT trigger price the
   * ticket sent, carried from preview to execute. `price` is the quote
   * (or the limit) for those types, never the stop, so a stop order
   * without this column could not be placed truthfully. Absent on
   * legacy rows and on non-stop orders. */
  stopPrice?: number;
  /** Issue #4656 (matrix gap 5): the time-in-force the ticket selected,
   * in the canonical lowercase vocabulary. Execute sends this value instead
   * of the broker's hardcoded default. Absent on legacy rows → default. */
  timeInForce?: NormalizedTimeInForce;
  /** Issue #5100 (F3 of #5094): the resolved binding tuple, stamped on
   * the draft at preview time so execute can prove the draft's account.
   * Absent on legacy rows (pre-F3 drafts carry no binding). */
  accountId?: string | null;
  accountType?: string | null;
  bindingScope?: string | null;
  bindingSource?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BrokerQuote {
  symbol: string;
  companyName: string;
  lastPrice: number;
  price?: number;
  change: number;
  changePercent: number;
  bid: number;
  ask: number;
  bidSize?: number;
  askSize?: number;
  volume: number;
  averageVolume?: number;
  open: number;
  high: number;
  low: number;
  previousClose?: number;
  peRatio?: number;
  marketCap?: number;
  week52High?: number;
  week52Low?: number;
  high52?: number;
  low52?: number;
  rsi?: number;
  /** Issue #1007: MACD signal as a DATA field from a history-capable
   *  provider (Yahoo adapter). Snapshot providers leave it unset and
   *  the pipeline labels MACD unavailable, as before. */
  macdSignal?: string;
  sector?: string;
  listingExchange?: string;
  source?: string;
  quoteStatus?: string;
  dateTime?: string;
  timestamp: string;
  /** Issue #1133: the parsed wire payload this quote was normalized
   * from — present ONLY when a caller explicitly requests the REST
   * client's includeRawResponse hook (fetchQuoteDetailed) and the
   * service forwards the request (getQuoteAsync / fetchQuoteRemote).
   * Never set on the default path; the one consumer that requests it
   * (the data-provider platform's capture, epic #1116) strips it
   * before the quote travels further. Mirrors ETradeOptionChain.raw. */
  raw?: Record<string, unknown>;
}

/** Issue #1654 slice 5: HH/HL price-action regime — "UP" = higher highs
 *  + higher lows, "DN" = lower highs + lower lows, "RNG" = mixed
 *  (screener-rules.md; fit-gap Gap 4). Produced by classifyPriceRegime()
 *  in src/trading/technicals.ts; slice 6's bias vote reads this value. */
export type PriceRegime = "UP" | "DN" | "RNG";

/** Issue #1654 slice 6: 6-vote composite bias label (see screeningIndicators). */
export type CompositeBias = "Bullish" | "Bearish" | "Neutral";

export interface StockScreenerFilter {
  /** Issue #3272: which universe a provider-side scan should cover
   *  (e.g. NASDAQ100). Absent means the provider picks its own. */
  universe?: string;
  sector?: string;
  minPrice?: number;
  maxPrice?: number;
  exchange?: "ALL" | "NASDAQ" | "NYSE" | "AMEX";
  minMarketCap?: number; // in billions or absolute
  maxPeRatio?: number;
  maxRsi?: number;
  minRsi?: number;
  /** Issue #1654 slice 1: Bollinger %B extension gate. When either bound
   *  is set, %B gating is active; the overextension cap defaults to 1.0
   *  (doc Extension Gate %B ∈ [0.0, 1.0]) when maxPercentB is unset. */
  maxPercentB?: number;
  minPercentB?: number;
  /** Issue #1654 slice 1: reject candidates whose bandwidth is not at
   *  its lookback minimum (see bollingerBandwidthMin). */
  requireSqueezeGate?: boolean;
  /** Issue #1654 slice 2: reject candidates whose spot price is below
   *  the anchored VWAP (see anchoredVwap). */
  requireAboveAnchoredVwap?: boolean;
  /** Issue #1654 slice 3: ATR% volatility gate (doc range [1.0, 8.0]).
   *  When either bound is set, ATR% gating is active; the unset bound
   *  defaults to the doc bound (min 1.0, max 8.0) — mirroring slice 1's
   *  %B defaulting. Bounds are inclusive. */
  minAtrPct?: number;
  maxAtrPct?: number;
  /** Issue #1654 slice 5: reject candidates whose attached price-action
   *  regime (see regime) does not match. */
  regimeFilter?: PriceRegime;
  /** Issue #1654 slice 6: reject candidates whose attached composite
   *  bias score (see compositeBiasScore) is below this minimum. */
  minCompositeBiasScore?: number;
  /** Issue #1769: hard-reject candidates whose attached SMA50/SMA200
   *  death cross falls within the last 20 sessions (see
   *  deathCrossWithin20). */
  requireNoRecentDeathCross?: boolean;
  /** Issue #1769: reject candidates whose attached intraday ORB
   *  breakout is not confirmed (trigger + VWAP hold; see
   *  orbTriggered / orbVwapConfirmed). */
  requireOrbBreakout?: boolean;
  /** Issue #1769: pre-market gap gate. Active when set, or when
   *  requirePreMarketMomentumGap is set; the threshold defaults to
   *  the doc bound 2.0% (screener-rules.md §1.4, |Gap%| >= 2.0%). */
  minAbsGapPct?: number;
  /** Issue #1769: activate the pre-market gap gate at its 2.0%
   *  default threshold (see minAbsGapPct). */
  requirePreMarketMomentumGap?: boolean;
  gainersOnly?: boolean;
  losersOnly?: boolean;
  rsiFilter?: "oversold" | "overbought" | "neutral" | "any";
  momentum?: "bullish_breakout" | "bearish_pullback" | "high_relative_volume" | "any";
  gainersLosers?: "gainers" | "losers" | "active" | "all" | "movers";
  minVolume?: number;
  search?: string;
  limit?: number;
}

export interface StockScreenRejection {
  symbol: string;
  reason: string;
  changePercent?: number;
  price?: number;
  rsi?: number;
}

export interface StockScreenLedger {
  universeSymbols: string[];
  totalEvaluated: number;
  passedCount: number;
  rejectedCount: number;
  rejections: StockScreenRejection[];
}

/**
 * Issue #1998 (Phase 3): the persisted-gather summary a stock screen
 * carries when its technical fields came from stored gather rows
 * rather than the listing feed. Optional by construction — screens
 * without a gather hook never set it.
 */
export interface StockScreenGatherSummary {
  /** Caller run id the gather rows are keyed by (D2: the idempotency key). */
  runId: string;
  /** Symbols with a valid stored gather row read back. */
  stored: number;
  /** Acquired symbols with no valid stored gather row. */
  missing: number;
  /**
   * Stored-row symbols excluded from evaluation because the row
   * lacks a field this filter needs (honest missing-data
   * rejection, not a market-fact rejection).
   */
  excluded: number;
  /** Stored rows served by the gap-fill provider. */
  gapFilled: number;
  /** Content hash of the capability-route snapshot at run time. */
  routeVersionHash: string;
  /**
   * Issue #1999: first-class gather failure state. "ok" when the
   * gather ran (even when nothing was evaluable); "failed" when the
   * hook itself failed — distinct from missing fields, which stay
   * honest missing-data rejections, never a gather failure.
   */
  status: "ok" | "failed";
  /** Failure reason when status is "failed". */
  error?: string;
}

export interface ScreenedStockItem extends BrokerQuote {
  price: number;
  rsi14?: number;
  /** Issue #1654 slice 1: Bollinger %B from real bar history, attached
   *  upstream where bars exist. Absent = band data unavailable — gates
   *  that need it fail closed, never estimated. */
  percentB?: number;
  /** Current Bollinger bandwidth (Upper − Lower) / Middle. */
  bollingerBandwidth?: number;
  /** Minimum bandwidth over the lookback window (125 days when history
   *  allows; fewer when history is short — see bollingerBarsUsed). */
  bollingerBandwidthMin?: number;
  /** Closes the attached band values were computed from. The squeeze
   *  gate requires ≥ 21 (default 20-period bands + 1 prior bandwidth
   *  point); fewer bars cannot support a non-trivial minimum. */
  bollingerBarsUsed?: number;
  /** Issue #1654 slice 2: anchored VWAP from the 52-week low bar,
   *  attached upstream where real bar history exists. Absent = AVWAP
   *  data unavailable — the gate that needs it fail-closes, never
   *  estimated. */
  anchoredVwap?: number;
  /** Issue #1654 slice 3: ATR% = ATR₁₄ / last close × 100, attached
   *  upstream where real bar history exists (see computeAtr). Absent
   *  = ATR data unavailable — the gate that needs it fail-closes,
   *  never estimated. No separate `atr` field: the gate reads only
   *  this percentage, so a raw-ATR field would be speculative. */
  atrPct?: number;
  /** Issue #1654 slice 5: HH/HL price-action regime from real bar
   *  history, attached upstream where bars exist. Absent = regime
   *  data unavailable — the filter that needs it fail-closes, never
   *  estimated. */
  regime?: PriceRegime;
  /** Issue #1654 slice 6: 6-vote composite bias score (bullish-vote
   *  count, 0–6) from real bar history, attached upstream where bars
   *  exist. Absent = bias data unavailable — the gate that needs it
   *  fail-closes, never estimated. */
  compositeBiasScore?: number;
  /** Issue #1654 slice 6: 6-vote composite bias label for the attached
   *  score (see compositeBiasScore). */
  compositeBias?: CompositeBias;
  /** Issue #1769: SMA50 from real bar history, attached upstream
   *  where bars exist (see detectDeathCrossWithinSessions). */
  sma50?: number;
  /** Issue #1769: SMA200 from real bar history, attached upstream
   *  where bars exist. */
  sma200?: number;
  /** Issue #1769: true when an SMA50-below-SMA200 cross was observed
   *  within the last 20 sessions. Absent = death-cross data
   *  unavailable — the gate that needs it fail-closes. */
  deathCrossWithin20?: boolean;
  /** Issue #1769: overnight/pre-market gap % attached upstream
   *  where bars exist (see computeTechnicals gapPercent). Absent =
   *  gap data unavailable — the gate that needs it fail-closes. */
  gapPercent?: number;
  /** Issue #1769: intraday ORB trigger state attached by a caller
   *  that supplied minute bars (see evaluateOrbBreakout). Absent =
   *  ORB data unavailable — the gate that needs it fail-closes. */
  orbTriggered?: boolean;
  /** Issue #1769: session-VWAP hold >= 70% state attached alongside
   *  orbTriggered (see evaluateOrbBreakout). */
  orbVwapConfirmed?: boolean;
  macdSignal: string;
  signal: "BULLISH_MOMENTUM" | "OVERSOLD_BOUNCE" | "RANGE_BOUND" | "OVERBOUGHT";
  technicalSignal: string;
  momentumScore: number;
  highlightReason: string;
  previousClose?: number;
  changePeriod?: string;
  rsiLookback?: string;
  macdIndicatorVersion?: string;
  validationStatus?: "PASS_CONFIRMED" | "FAIL_MISMATCH" | "UNVERIFIED";
}

export interface StockScreenResult {
  totalScanned: number;
  totalScreened: number;
  matchedCount: number;
  filterApplied: StockScreenerFilter;
  filterSummary: string;
  stocks: ScreenedStockItem[];
  scannedAt: string;
  status?: "matches_found" | "no_matches" | "SCAN_INVALID_DATA_MISMATCH" | "no_universe";
  ledger?: StockScreenLedger;
  validationError?: string;
  /** Issue #1998: present only when a gather hook enriched this screen. */
  gather?: StockScreenGatherSummary;
  discovery?: {
    mode: "all_us_listings";
    candidateCount: number;
    listingCount: number;
    sourceCounts: Record<string, number>;
    message: string;
    error?: string;
  };
  movers?: {
    gainers: ScreenedStockItem[];
    losers: ScreenedStockItem[];
  };
}

// =========================================================================
// Dynamic Options Screener Engine Types
// =========================================================================

export type OptionScreenSortKey =
  | "volume" // highest volume first (default)
  | "spreadPct" // tightest spread first (ascending)
  | "iv" // highest implied volatility first
  | "volumeOiRatio" // highest Vol/OI (unusual activity) first
  | "dte" // nearest expiration first (ascending)
  | "strikeDistance"; // closest to the money first (ascending)

export interface OptionScreenerFilter {
  /** Explicit underlyings to screen; normalized (uppercased/deduped) and capped at MAX_SCAN_SYMBOLS. */
  underlyingSymbols?: string[];
  /** Cap on dynamically discovered underlyings (1..MAX_SCAN_SYMBOLS). Required when underlyingSymbols is absent. */
  maxUnderlyings?: number;
  /** Not supported by the all-listings discovery feed; rejected with a validationError unless "all"/"any". */
  sector?: string;
  contractType?: "CALL" | "PUT" | "BOTH";
  minVolume?: number;
  minOpenInterest?: number;
  /** Maximum bid/ask spread as a percent of the midpoint. */
  maxSpreadPct?: number;
  /** Quote-age reference in seconds used for FRESH/STALE labeling; stale rows are labeled, never discarded. */
  maxQuoteAgeSeconds?: number;
  /** Minimum delta compared against the ABSOLUTE delta (0..1); returned contracts keep their signed delta. */
  minDelta?: number;
  /** Maximum delta compared against the ABSOLUTE delta (0..1). */
  maxDelta?: number;
  minGamma?: number;
  maxGamma?: number;
  minTheta?: number;
  maxTheta?: number;
  /** Minimum vega. */
  minVega?: number;
  /** Maximum vega. */
  maxVega?: number;
  /** Minimum rho. */
  minRho?: number;
  /** Maximum rho. */
  maxRho?: number;
  /** Minimum option premium in USD, evaluated on the bid/ask midpoint. */
  minPrice?: number;
  /** Maximum option premium in USD, evaluated on the bid/ask midpoint. */
  maxPrice?: number;
  minImpliedVolatility?: number; // decimal e.g. 0.35 = 35%
  maxImpliedVolatility?: number; // decimal e.g. 1.20 = 120%
  minDte?: number; // Days to expiration min
  maxDte?: number; // Days to expiration max
  /** Optional bounded expiry bands for strategy discovery. Each band selects its earliest expirations. */
  expirationDteBands?: Array<{ minDte: number; maxDte: number; maxExpirations?: number }>;
  moneyness?: "ITM" | "OTM" | "ATM" | "ALL";
  maxStrikeDistancePct?: number; // e.g. 10 for strikes within 10% of underlying price
  /** Maximum contracts returned (clamped to MAX_RETURNED_CONTRACTS); use totalMatches for the pre-limit count. */
  limit?: number;
  /** Result ordering; defaults to "volume" (highest volume first). */
  sortBy?: OptionScreenSortKey;
}

export interface ScreenedOptionContractItem extends ETradeOptionChainContract {
  underlyingSymbol: string;
  underlyingPrice: number;
  daysToExpiration: number;
  expirationDate: string; // YYYY-MM-DD
  moneyness: "ITM" | "OTM" | "ATM";
  strikeDistancePct: number;
  spreadPct: number;
  quoteAgeSeconds?: number;
  quoteTimestamp?: string;
  quoteFreshness?: "FRESH" | "STALE" | "UNKNOWN";
  volumeOiRatio?: number;
  technicalSignal: string;
  highlightReason: string;
}

/** Machine-readable reason a contract failed screening. */
export type OptionScreenRejectionCode =
  | "ADJUSTED_CONTRACT"
  | "INVALID_QUOTE"
  | "SPREAD_TOO_WIDE"
  | "PREMIUM_OUT_OF_RANGE"
  | "DTE_OUT_OF_RANGE"
  | "DELTA_OUT_OF_RANGE"
  | "GAMMA_OUT_OF_RANGE"
  | "THETA_OUT_OF_RANGE"
  | "VEGA_OUT_OF_RANGE"
  | "RHO_OUT_OF_RANGE"
  | "IV_OUT_OF_RANGE"
  | "VOLUME_TOO_LOW"
  | "OPEN_INTEREST_TOO_LOW"
  | "MONEYNESS_MISMATCH"
  | "STRIKE_DISTANCE_TOO_WIDE";

export interface OptionScreenRejection {
  code: OptionScreenRejectionCode;
  contractSymbol: string;
  underlyingSymbol: string;
  reason: string;
  strikePrice?: number;
  delta?: number;
  gamma?: number;
  theta?: number;
  vega?: number;
  rho?: number;
  iv?: number;
  volume?: number;
  daysToExpiration?: number;
  spreadPct?: number;
  quoteAgeSeconds?: number;
}

/** A per-symbol upstream fetch failure (auth, network, rate limit, empty payload). */
export interface OptionScreenFetchError {
  symbol: string;
  reason: string;
}

export interface OptionScreenResult {
  totalUnderlyingsScanned: number;
  totalContractsEvaluated: number;
  /** Contracts returned in this payload (after `limit`). */
  matchedCount: number;
  /** Total contracts that matched the filter before `limit` truncation. */
  totalMatches?: number;
  /** Total contracts rejected across all filters (rejections[] holds at most 50 samples). */
  rejectionCount?: number;
  filterApplied: OptionScreenerFilter;
  filterSummary: string;
  contracts: ScreenedOptionContractItem[];
  scannedAt: string;
  /** Provenance of the contracts (issue #65): "live" broker data, or
   *  "calibrated-demo" generated chains served only in demo mode. */
  dataSource?: "live" | "calibrated-demo";
  quoteQuality?: {
    maxAgeSeconds?: number;
    /** Age threshold (seconds) used for FRESH/STALE labels; equals maxAgeSeconds when set, else the default reference. */
    referenceAgeSeconds?: number;
    staleContractsReturned: number;
    unknownFreshnessContracts: number;
    freshestStaleQuoteAgeSeconds?: number;
  };
  /** "error" when inputs are invalid (see validationError) or nothing could be fetched (see fetchErrors). */
  status: "matches_found" | "no_matches" | "error";
  validationError?: string;
  /** Per-symbol upstream failures; present alongside any status when live fetches failed. */
  fetchErrors?: OptionScreenFetchError[];
  /** Non-fatal notices: clamped inputs, default DTE window, truncation, skipped expirations. */
  warnings?: string[];
  rejections?: OptionScreenRejection[];
  /** Per-underlying put/call ratio and anomaly signal. */
  putCallRatios?: Record<string, { putCallRatio: number; signal: string }>;
}

// =========================================================================
// E*TRADE Watchlist Models & Persistence Types
// =========================================================================

export interface BrokerWatchlistItem {
  symbol: string;
  ordered?: number;
  price?: number;
  change?: number;
  changePercent?: number;
  volume?: number;
  companyName?: string;
  sector?: string;
  addedAt?: string;
}

export interface BrokerWatchlist {
  watchlistId: string | number;
  name: string;
  symbols: string[];
  items?: ETradeWatchlistItem[];
  createdTimestamp?: number;
  updatedTimestamp?: number;
  source?: "etrade_api" | "alpaca_api" | "local_durable_sqlite";
}

export interface SaveWatchlistResult {
  success: boolean;
  watchlistId: string | number;
  name: string;
  symbolCount: number;
  symbols: string[];
  source: "etrade_api" | "local_durable_sqlite";
  message: string;
  timestamp: string;
}

export interface WatchlistRecord {
  id: string;
  name: string;
  userLogin: string;
  symbolsJson: string; // JSON string array of ticker symbols
  itemsJson?: string; // Optional detailed cached quote metadata
  source: string;
  createdAt: string;
  updatedAt: string;
}

export interface OptionsChainCacheRecord {
  id: string; // symbol e.g. NVDA
  symbol: string;
  expirationsJson: string; // JSON string of ETradeOptionExpireDate[]
  chainsJson: string; // JSON string of ETradeOptionChain[]
  fetchedAt: number; // timestamp in ms
  expiresAt: number; // timestamp in ms
  contractCount: number;
}

/**
 * Issue #3782 (incident #3781) — price provenance carried on every
 * order draft and persisted on the stored trade record, so no price
 * can reach the broker without naming where it came from:
 * - "user": a limit price the user supplied (the only provenance a
 *   LIMIT draft may carry from a non-live quote).
 * - "live-quote": a live broker quote (provider + timestamp); the
 *   price a LIMIT draft may carry when the user gave no limit.
 * - "market-data": a price derived deterministically from the
 *   platform's own market-data pipeline (e.g. a copilot exit priced
 *   off the last bar close) — a named origin, never an LLM guess.
 * - "estimated": priced from a non-live/estimated quote. An estimated
 *   price is NEVER a real order price: drafts carrying it must not
 *   render it as the order price, Approve stays disabled, and
 *   placeOrder refuses it.
 */
export type OrderPriceSource =
  | { kind: "user" }
  | { kind: "live-quote"; provider: string; timestamp: string; quoteStatus?: string }
  | { kind: "market-data"; provider: string; timestamp: string }
  | { kind: "estimated"; provider?: string; timestamp?: string; quoteStatus?: string };

export interface BrokerOrderDraft {
  orderId: string;
  previewId?: string;
  symbol: string;
  action: "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
  orderAction: "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
  brokerOrderType?: "EQ" | "OPTN" | "SPREADS" | "BUY_WRITES";
  optionLegs?: Array<{
    underlyingSymbol: string;
    securityType: "EQ" | "OPTN";
    side: "BUY" | "SELL";
    quantity: number;
    optionType?: "CALL" | "PUT";
    strike?: number;
    expirationDate?: string;
  }>;
  strategyNetDebit?: number;
  orderType: "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT";
  quantity: number;
  estimatedPrice: number;
  limitPrice?: number;
  stopPrice?: number;
  term: "GOOD_FOR_DAY" | "GOOD_UNTIL_CANCEL";
  estimatedCommission: number;
  estimatedTotal: number;
  /** Issue #118: quoteStatus of the quote this preview was priced from (e.g. "REALTIME", "STATIC_FALLBACK"). */
  pricingQuoteStatus?: string;
  /** Issue #3782: where this draft's price came from (user / live quote / market data / estimated). */
  priceSource?: OrderPriceSource;
  status: "draft" | "previewed" | "submitted" | "executed" | "rejected" | "cancelled" | "expired";
  proposerDid: string;
  authorizerDid: string;
  proofSignature: string;
  previewMessage: string;
  previewNotes?: string;
  safetyNotice?: string;
  broker?: string;
  orderClass?: string;
  takeProfit?: { limitPrice?: number };
  stopLoss?: { stopPrice?: number; limitPrice?: number };
  /** Issue #3839: the percent exits as requested, echoed on the receipt. */
  takeProfitPercent?: number;
  stopLossPercent?: number;
  expirationScheduleId?: string;
  expiresAt?: string;
  placedAt?: string;
}

export interface BrokerOrderExecutionResult {
  success: boolean;
  orderId: string;
  executionId: string;
  brokerOrderRef: string;
  authorizerDid?: string;
  status: "executed" | "submitted" | "rejected" | "failed";
  symbol: string;
  action: string;
  quantity: number;
  executionPrice: number;
  totalSettled: number;
  didAttestation?: {
    proposerDid: string;
    authorizerDid: string;
    signature: string;
  };
  message: string;
  timestamp: string;
}

export interface BrokerPosition {
  symbol: string;
  description: string;
  quantity: number;
  /** Broker product fields, when the source payload carries them (issue #34).
   * securityType is the broker's code (e.g. "EQ", "OPTN"); option fields are
   * populated only for option positions whose contract detail was reported. */
  securityType?: string;
  positionType?: "LONG" | "SHORT";
  optionType?: "CALL" | "PUT";
  strikePrice?: number;
  /** ISO date (yyyy-mm-dd) of option expiry, when applicable. */
  expirationDate?: string;
  /** Issue #4048: false when the broker sent no average cost, so the
   * cost basis and the gain fields derived from it are unknown (0 here). */
  costBasisKnown?: boolean;
  pricePaid: number;
  costBasis: number;
  currentPrice: number;
  marketPrice: number;
  marketValue: number;
  totalGain: number;
  unrealizedGainLoss: number;
  totalGainPercent: number;
  unrealizedGainLossPercent: number;
  daysGain: number;
  daysGainPercent: number;
}

export interface BrokerAccount {
  accountId: string;
  accountKey: string;
  accountIdKey?: string;
  accountDesc: string;
  accountName?: string;
  accountType: string;
  accountMode?: string;
  accountStatus?: string;
  institutionType?: string;
  shareWorksAccount?: boolean;
  fcCheckMkt?: boolean;
  lineOfCredit?: boolean;
  openDate?: number;
  closedDate?: number;
  netAccountValue: number;
  totalAccountValue: number;
  cashAvailableForInvestment: number;
  marginBuyingPower?: number;
  dayTraderStatus: boolean;
}

export interface BrokerPositionLot {
  positionId?: number | string;
  positionLotId?: number | string;
  price?: number;
  termCode?: number;
  daysGain?: number;
  daysGainPct?: number;
  marketValue?: number;
  totalCost?: number;
  totalCostForGainPct?: number;
  totalGain?: number;
  totalGainPct?: number;
  lotSourceCode?: number;
  originalQty?: number;
  remainingQty?: number;
  availableQty?: number;
  orderNo?: number;
  legNo?: number;
  acquiredDate?: number;
  locationCode?: number;
  exchangeRate?: number;
  settlementCurrency?: string;
  paymentCurrency?: string;
  adjPrice?: number;
  commPerShare?: number;
  feesPerShare?: number;
  adjustedPrice?: number;
}

export interface BrokerStatus {
  // Issue #3990: Public joins the broker union. The catalog
  // (src/trading/brokerCatalog.ts) is the source of truth for which
  // brokers exist; this field mirrors its BrokerId.
  broker: "etrade" | "alpaca" | "public" | "tastytrade";
  name: string;
  configured: boolean;
  /**
   * Issue #3232: widened so a platform reports ITS OWN vocabulary. Alpaca
   * reports `paper_api`/`live_api`; no broker may report another's strings.
   */
  mode: "live_oauth" | "sandbox_api" | "paper_api" | "live_api" | "mcp_remote" | "simulated_engine";
  protocol: "mcp_json_rpc" | "etrade_oauth_rest" | "alpaca_rest_v2" | "tastytrade_oauth2_rest" | "sandbox_simulated";
  mcpServerUrl?: string;
  /** Broker status always uses the canonical trading-mode pair. */
  environment: TradingMode;
  activeEnvironment?: TradingMode;
  apiUrl?: string;
  /**
   * Issue #3866: the base URL the deployment configured, beside the one the
   * client actually calls. When they differ, `urlMismatch` is true and a panel
   * can say so instead of advertising a healthy host no request reaches.
   */
  configuredApiUrl?: string;
  urlMismatch?: boolean;
  hasApiKey?: boolean;
  /**
   * Issue #3351: which credential served this status read. `user` means the
   * signed-in account's own verified key pair; `deployment` means the Worker's
   * own secrets; `none` means neither is set for this trading type. Optional so
   * a broker without per-user credentials omits it rather than guessing.
   */
  credentialSource?: "user" | "deployment" | "none";
  /** Last four characters of the key id in use. Never the key, never the secret. */
  keyIdLast4?: string;
  oauthAuthenticated?: boolean;
  oauthExpiresAtEt?: string;
  oauthRenewable?: boolean;
  capabilities: string[];
}

/**
 * Data provenance for every market-data object (issue #117, audit #115
 * findings F10/F11; live-only since #923). The market-data providers serve live
 * data or throw explicit unavailable — the non-live values below are the
 * historical labels, retained so a stale object is never misread as live:
 * - "live": actually fetched from the named provider in this call.
 * - "static": served from the bundled MARKET_DATA_RESEARCH_UNIVERSE table.
 * - "generated": deterministically invented (hash-generated profile for an
 *   unlisted ticker, the synthetic bars generator, formula analyst targets).
 * Mirrors the betaService/correlationService labelling standard: every
 * resolution carries its source; values are labelled, never silently
 * invented. A non-live object may keep a `timestamp` for shape compatibility,
 * but it is the object's production time — `provenance` (and `note`, when
 * present) states what the data actually is.
 */
export type MarketDataResearchProvenance = "live" | "cached" | "static" | "generated";

export interface MarketDataResearchQuote {
  symbol: string;
  provider: "yfinance" | "alpaca" | "hybrid";
  /** Truth about where this quote's values came from in this call (#117). */
  provenance: MarketDataResearchProvenance;
  /** Human-readable origin note; set whenever provenance is not "live". */
  note?: string;
  /** #930: set only on cache hits — the values are as old as cacheAgeMs, not fresh. */
  fromCache?: boolean;
  /** #930: milliseconds since the original live fetch, on cache hits only. */
  cacheAgeMs?: number;
  companyName?: string;
  name?: string;
  price: number;
  lastPrice?: number;
  change: number;
  changePercent: number;
  /** #923: present only when the live payload actually carries a bid — never price ± 0.05. */
  bid?: number;
  /** #923: present only when the live payload actually carries an ask — never price ± 0.05. */
  ask?: number;
  bidSize?: number;
  askSize?: number;
  volume: number;
  open: number;
  high: number;
  low: number;
  dayHigh?: number;
  dayLow?: number;
  previousClose: number;
  vwap?: number;
  trailingPE?: number;
  peRatio?: number;
  marketCap?: number;
  rsi14?: number;
  macdSignal?: string;
  marketState?: string;
  timestamp: string;
  currency?: string;
}

export interface MarketDataResearchHistoricalBar {
  /** "live" = fetched bars; "generated" = synthetic series from the market-data profile (#117). */
  provenance: MarketDataResearchProvenance;
  timestamp: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  vwap?: number;
  tradeCount?: number;
}

export interface MarketDataResearchCompanyFundamentals {
  /** Truth about where these fundamentals came from in this call (#117). */
  provenance: MarketDataResearchProvenance;
  /** Human-readable origin note; set whenever provenance is not "live". */
  note?: string;
  symbol: string;
  companyName: string;
  sector: string;
  industry: string;
  description: string;
  marketCap: number;
  enterpriseValue?: number;
  peTrailing?: number;
  peForward?: number;
  pegRatio?: number;
  priceToBook?: number;
  beta?: number;
  fiftyTwoWeekHigh: number;
  fiftyTwoWeekLow: number;
  targetMeanPrice?: number;
  targetHighPrice?: number;
  targetLowPrice?: number;
  recommendationKey?: "strong_buy" | "buy" | "hold" | "underperform" | "sell";
  recommendationMean?: number;
  numberOfAnalystOpinions?: number;
  dividendYield?: number;
  profitMargins?: number;
  operatingMargins?: number;
  returnOnEquity?: number;
  revenue?: number;
  grossProfits?: number;
  ebitda?: number;
  freeCashflow?: number;
}

export interface AlpacaMarketSnapshot {
  /** "live" = fetched from Alpaca in this call; otherwise the market-data profile (#117). */
  provenance: MarketDataResearchProvenance;
  /** Human-readable origin note; set whenever provenance is not "live". */
  note?: string;
  symbol: string;
  assetClass: "us_equity" | "crypto";
  latestTrade: {
    price: number;
    size: number;
    timestamp: string;
  };
  latestQuote: {
    bidPrice: number;
    bidSize: number;
    askPrice: number;
    askSize: number;
    timestamp: string;
  };
  nbboSpread?: number;
  dailyBar: MarketDataResearchHistoricalBar;
  prevDailyBar: MarketDataResearchHistoricalBar;
  minuteBar?: MarketDataResearchHistoricalBar;
}

export interface MarketDataResearchReport {
  symbol: string;
  provider: "yfinance" | "alpaca" | "hybrid";
  /** Weakest provenance among quote, fundamentals, and bars (#117). */
  provenance: MarketDataResearchProvenance;
  quote: MarketDataResearchQuote;
  fundamentals: MarketDataResearchCompanyFundamentals;
  bars: MarketDataResearchHistoricalBar[];
  technicalSummary: {
    rsi14: number;
    macd: string;
    trend50vs200SMA: string;
    support: number;
    resistance: number;
    /**
     * Always true for this engine: support/resistance are price×0.94/×1.06
     * formulas and the MACD/trend labels come from a single price-vs-midpoint
     * comparison — heuristic estimates, not measured technicals (#117).
     */
    heuristic: boolean;
  };
  aiAnalysis: string;
  analystRating: string;
  agentAttestation: {
    did: string;
    signature: string;
    timestamp: string;
    /** Provenance of the attested inputs; bound into the signed payload (#117). */
    provenance: MarketDataResearchProvenance;
  };
}

export interface MarketDataResearchProviderStatus {
  provider: "yfinance" | "alpaca" | "hybrid";
  name: string;
  configured: boolean;
  mode: "live_api" | "market_data_open_data" | "simulated_engine" | "not_configured";
  capabilities: string[];
}

// =========================================================================
// Official E*TRADE API Models & Endpoints Contracts (Full Specification)
// =========================================================================

export interface BrokerTransaction {
  transactionId: string;
  accountId: string;
  transactionDate: number;
  postDate?: number;
  amount: number;
  description: string;
  transactionType: string;
  memo?: string;
  imageFlag?: boolean;
  instType?: string;
  detailsURI?: string;
}

export interface BrokerTransactionDetails {
  transactionId: string;
  accountId: string;
  transactionDate: number;
  amount: number;
  description: string;
  category?: {
    categoryId: string;
    categoryName: string;
    parentName?: string;
  };
  brokerage?: {
    product?: {
      symbol: string;
      securityType: string;
    };
    quantity?: number;
    price?: number;
    settlementDate?: number;
    fee?: number;
    memo?: string;
  };
}

export interface BrokerAlert {
  id: number | string;
  createTime: number;
  subject: string;
  status: "READ" | "UNREAD" | "DELETED";
  msgText?: string;
  readTime?: number;
  deleteTime?: number;
}

export interface BrokerAlertDetails {
  id: number | string;
  createTime: number;
  subject: string;
  msgText: string;
  readTime?: number;
  deleteTime?: number;
  symbol?: string;
  next?: string;
  prev?: string;
}

export interface BrokerProductLookup {
  symbol: string;
  description: string;
  type: string;
}

export interface BrokerOptionContract {
  optionCategory?: string;
  optionRootSymbol?: string;
  timeStamp?: number;
  adjustedFlag?: boolean;
  displaySymbol?: string;
  osiKey?: string;
  optionType: "CALL" | "PUT";
  strikePrice: number;
  symbol: string;
  bid: number;
  ask: number;
  bidSize?: number;
  askSize?: number;
  lastPrice: number;
  volume?: number;
  openInterest?: number;
  delta?: number;
  gamma?: number;
  theta?: number;
  vega?: number;
  rho?: number;
  impliedVolatility?: number;
}

export interface BrokerOptionChain {
  symbol: string;
  underlyingPrice: number;
  raw?: Record<string, unknown>;
  selectedExpiry?: {
    year: number;
    month: number;
    day: number;
  };
  pairs: Array<{
    call?: ETradeOptionChainContract;
    put?: ETradeOptionChainContract;
  }>;
}

export interface BrokerOptionExpireDate {
  year: number;
  month: number;
  day: number;
  expiryType?: string;
}

export interface BrokerRemoteOrder {
  orderId: number | string;
  details?: string;
  orderType: string;
  orderValue?: number;
  /**
   * Issue #3359: `UNKNOWN` is a real state, not a placeholder. Alpaca returns
   * statuses the platform does not model (suspended, pending_replace, replaced);
   * mapping one to OPEN or REJECTED would invent a fact, so the row keeps its
   * raw status (`rawStatus`) and says it is unrecognised.
   */
  status: "OPEN" | "EXECUTED" | "CANCELLED" | "INDIVIDUAL_FILLS" | "REJECTED" | "UNKNOWN";
  /** The broker's own status word, carried verbatim for audit and display. */
  rawStatus?: string;
  placedTime?: number;
  executedTime?: number;
  orderTerm?: string;
  priceType?: string;
  limitPrice?: number;
  stopPrice?: number;
  orderAction?: string;
  quantity?: number;
  filledQty?: number;
  avgFillPrice?: number;
  symbol?: string;
}

/**
 * Issue #3359: one account-activity row, in the broker's own vocabulary.
 *
 * Deliberately NOT `BrokerTransaction`: forcing Alpaca's activities (FILL, DIV,
 * FEE, ...) into E*TRADE's transaction model would either drop fields or invent
 * them. A neutral activity keeps the broker's `activityType` word and carries
 * only what the row actually has.
 */
export interface BrokerActivity {
  activityId: string;
  /** The broker's own activity type word (e.g. FILL, DIV, FEE). */
  activityType: string;
  /** Epoch milliseconds. */
  activityDate: number;
  symbol?: string;
  quantity?: number;
  price?: number;
  netAmount?: number;
  orderId?: string;
}

export interface BrokerCancelOrderResult {
  success: boolean;
  orderId: string;
  message: string;
  timestamp: string;
}

/**
 * Issue #4670 (matrix gap 16): what a caller may change on one open order. Every
 * field is optional — an unstated field keeps its broker value, and a request
 * with nothing stated is refused rather than sent as a no-op PATCH.
 */
export interface ReplaceOrderParams {
  orderId: string;
  quantity?: number;
  limitPrice?: number;
  stopPrice?: number;
  timeInForce?: "day" | "gtc" | "ioc" | "fok" | "opg" | "cls";
  trailPrice?: number;
  trailPercent?: number;
}

/** The broker's own answer to a replace: success only on a confirmed change. */
export interface BrokerReplaceOrderResult {
  success: boolean;
  orderId: string;
  message: string;
  status?: string;
  code?: string;
  httpStatus?: number;
}

/** Issue #4672 (matrix gap 18): option exercise outcome from the broker. */
export interface BrokerExerciseOptionResult {
  success: boolean;
  symbolOrContractId: string;
  broker: string;
  status: "submitted" | "refused" | "failed";
  message: string;
  code?: string;
  httpStatus?: number;
}

// --- Omnichannel Trading Agent Communication Channels (Email & Slack) ---

export interface InboundEmailPayload {
  from: string;
  to: string;
  subject: string;
  text?: string;
  html?: string;
  messageId?: string;
  // Issue #1262 Phase 1: the raw Authentication-Results header (RFC 8601)
  // forwarded by the worker email handler; the channel intake parses
  // DKIM/SPF pass results from it to gate the email trade tier.
  authenticationResults?: string;
}

export interface EmailTradingResult {
  success: boolean;
  actionType: "quote" | "screener" | "preview" | "approval" | "rejection" | "portfolio" | "general" | "error" | "refusal";
  from: string;
  to: string;
  responseSubject: string;
  responseHtml: string;
  responseText: string;
  orderId?: string;
  orderStatus?: string;
  proposerDid: string;
  authorizerDid?: string;
  timestamp: string;
}

export interface PreTradeApprovalDraft {
  orderId: string;
  symbol: string;
  action: "BUY" | "SELL" | "BUY_TO_COVER" | "SELL_SHORT";
  quantity: number;
  orderType?: "MARKET" | "LIMIT" | "STOP" | "STOP_LIMIT";
  limitPrice?: number;
  estimatedPrice?: number | string;
  estimatedTotal?: number | string;
  commission?: number | string;
  proposerDid?: string;
  expiresAt?: string;
  notes?: string;
  channel?: string;
}

export interface SlackBlockKitPayload {
  channel?: string;
  text: string;
  blocks?: any[];
  thread_ts?: string;
  replace_original?: boolean;
}

export interface SlackEventResult {
  handled: boolean;
  actionType: "quote" | "screener" | "options_research" | "preview" | "approval" | "rejection" | "portfolio" | "general" | "challenge" | "ignored" | "snap" | "refusal" | "link";
  response?: SlackBlockKitPayload;
  orderId?: string;
  challenge?: string;
  proposerDid?: string;
  authorizerDid?: string;
  timestamp: string;
}

export interface SlackInteractionResult {
  success: boolean;
  actionId: string;
  orderId?: string;
  status: "executed" | "rejected" | "decided" | "superseded" | "error";
  message: string;
  replacementBlocks?: any[];
  proposerDid?: string;
  authorizerDid?: string;
  timestamp: string;
}

// --- Cloudflare Voice Trading Agent Domain Models ---

export interface VoiceTranscriptMessage {
  role: "user" | "assistant" | "system";
  text: string;
  timestamp?: string;
  actionType?: string;
  orderId?: string;
  tradeDraft?: ETradeOrderDraft;
}

export interface VoiceTradingTurnRequest {
  transcript?: string;
  rawTranscript?: string;
  audioBase64?: string;
  audioFormat?: "pcm16" | "wav" | "mp3" | "opus";
  sampleRate?: number;
  sessionId?: string;
  userLogin?: string;
  /**
   * Issue #3720: the copilot-context carrier — the sourceTab value
   * of the copilot registration the voice turn belongs to (the same
   * carrier the chat turns carry), stamped by the voice client or
   * WebSocket frame and passed through by the #815 forwarder. It is
   * context only: every broker fact is resolved server-side.
   */
  sourceTab?: string;
  /**
   * Issue #3720: the copilot's broker for this turn, resolved by
   * the hosting route from the copilot's own selection resolver
   * (#3451) — route-set only, never caller-asserted (the route
   * overwrites any inbound value). When present and not "etrade",
   * the desk's approval leg refuses by name: voice order execution
   * stays on E*TRADE until the neutral desk lands (#3556).
   */
  copilotBrokerId?: string;
}

export interface VoiceTradingTurnResponse {
  success: boolean;
  spokenText: string;
  displayMarkdown: string;
  actionType: "quote" | "screener" | "options_screener" | "options_research" | "watchlist" | "preview" | "approval" | "rejection" | "portfolio" | "schedule" | "agentic_payment" | "capabilities" | "general" | "error";
  orderId?: string;
  orderDraft?: ETradeOrderDraft;
  orderStatus?: "previewed" | "executed" | "rejected" | "not_found";
  brokerOrderRef?: string;
  marketQuote?: ETradeQuote;
  screenedStocks?: ScreenedStockItem[];
  audioBase64?: string;
  audioFormat?: string;
  metrics?: {
    sttMs?: number;
    llmMs?: number;
    ttsMs?: number;
  };
  proposerDid: string;
  authorizerDid?: string;
  timestamp: string;
}

export interface VoiceSessionState {
  status: "idle" | "listening" | "thinking" | "speaking";
  transcript: VoiceTranscriptMessage[];
  interimTranscript: string | null;
  audioLevel: number;
  isMuted: boolean;
  connected: boolean;
}

// ==========================================
// Cloudflare Agents Task Scheduling Models
// ==========================================

export type ScheduleExecutionType = "scheduled" | "delayed" | "cron" | "interval";

export interface AgentScheduleItem {
  id: string;
  callback: string;
  type: ScheduleExecutionType;
  time?: number;
  cron?: string;
  delayInSeconds?: number;
  intervalSeconds?: number;
  payload?: any;
}

export interface ScheduledTaskPayload {
  taskType: "etrade_token_renewal" | "market_screen" | "order_expiration" | "reminder" | string;
  userLogin?: string;
  orderId?: string;
  reminderId?: string;
  message?: string;
  sector?: string;
  environment?: string;
  maxItems?: number;
  broadcast?: boolean;
  [key: string]: unknown;
}

export interface ScheduledTaskResult<T = unknown> {
  success: boolean;
  taskType: string;
  data?: T;
  error?: string;
  timestamp: string;
}

// ==========================================
// Cloudflare Agentic Payments (x402 & MPP)
// ==========================================

export type AgenticPaymentProtocol = "x402" | "mpp";

export interface X402PaymentChallenge {
  version: string;
  network: "base" | "base-sepolia" | "ethereum" | "solana" | string;
  recipient: string;
  amount: number;
  currency: "USDC" | "USD" | string;
  facilitator: string;
  description: string;
  resource: string;
  nonce: string;
  expiresAt: number;
}

export interface X402PaymentProof {
  signature: string;
  payer: string;
  txHash?: string;
  nonce: string;
  timestamp: number;
  facilitatorToken?: string;
  /**
   * Issue #122: true when this proof was produced locally by
   * ETradeAgenticPaymentService.signPaymentProof, which holds no signing key
   * and settles nothing on-chain. A simulated proof is NOT a cryptographic
   * signature and must never be presented or accepted as one;
   * verifyPayment rejects simulated proofs outright.
   */
  simulated?: boolean;
}

export interface MppChallenge {
  protocol: "mpp";
  method: "tempo" | "card" | "stablecoin" | string;
  amount: string;
  currency: string;
  recipient: string;
  description: string;
  realm?: string;
  testnet?: boolean;
}

export interface MppPaymentProof {
  authorization: string;
  method: string;
  payer: string;
  receipt?: string;
}

export interface AgenticPaymentReceipt {
  receiptId: string;
  protocol: AgenticPaymentProtocol;
  resource: string;
  amount: number;
  currency: string;
  network: string;
  payer: string;
  recipient: string;
  /**
   * "verified" is reserved for receipts issued after an actual verification
   * (on-chain claim verification or the mppx gateway). Locally synthesised
   * records of simulated payments use "simulated" (issue #122).
   */
  status: "paid" | "verified" | "failed" | "simulated";
  /** Issue #122: true for locally synthesised records of simulated payments — no real payment was made or verified. */
  simulated?: boolean;
  txHash?: string;
  signature?: string;
  timestamp: string;
  proposerDid: string;
  authorizerDid?: string;
  note?: string;
}

export interface AgenticWalletStatus {
  walletAddress: string;
  network: string;
  balanceUSD: number;
  autoApproveLimitUSD: number;
  facilitatorUrl: string;
  protocol: "x402" | "mpp" | "hybrid";
  totalSpentUSD: number;
  totalEarnedUSD: number;
  transactionCount: number;
  /**
   * Issue #122: this service never reads an on-chain balance. balanceUSD is a
   * simulated local-ledger figure (see source/startingCreditUSD/note) and the
   * markers below must travel with it to every surface that renders it.
   */
  simulated: boolean;
  source: "local-ledger";
  startingCreditUSD: number;
  note: string;
}

export interface AgenticPaymentConfig {
  network?: string;
  recipient?: string;
  facilitatorUrl?: string;
  autoApproveLimitUSD?: number;
  walletKey?: string;
  mppSecretKey?: string;
}

/**
 * #5609 (G-7): a premium paid-service DESCRIPTOR — identity and
 * service metadata only (id, resource, name, description, rate
 * limit). It carries NO price: the price is operator data in the
 * price catalogue (`getApprovedPrice` on the premium family), and
 * every charge path resolves it from there. A descriptor with a
 * price field would be a second price source.
 */
export interface PaidTradingServiceDescriptor {
  id: string;
  resource: string;
  name: string;
  description: string;
  rateLimitPerMin?: number;
}

export type PaymentRequiredCallback = (challenge: X402PaymentChallenge | MppChallenge) => Promise<boolean>;

// =========================================================================
// 1. Cloudflare Browser Agent & Rendering Models
// =========================================================================

export interface BrowserInspectOptions {
  url: string;
  selector?: string;
  waitForTimeoutMs?: number;
  screenshot?: boolean;
}

export interface BrowserInspectResult {
  success: boolean;
  url: string;
  title?: string;
  text?: string;
  tables?: Array<Array<string>>;
  screenshotBase64?: string;
  /**
   * Provenance of `screenshotBase64` (issue #120): "capture" only when the
   * image really came from Cloudflare Browser Rendering of the page;
   * "placeholder" when it is a locally generated illustration produced
   * because no browser capture was available. A placeholder contains no
   * page content and must never be presented as a screenshot of the page.
   */
  screenshotKind?: "capture" | "placeholder";
  error?: string;
  timestamp: string;
}

export interface TransactionSnapData {
  transactionId: string;
  symbol: string;
  action: "BUY" | "SELL" | "BUY_TO_OPEN" | "SELL_TO_CLOSE" | "BUY_TO_CLOSE" | "SELL_TO_OPEN" | string;
  quantity: number;
  price?: number;
  orderType?: "MARKET" | "LIMIT" | "STOP" | string;
  status: "previewed" | "executed" | "filled" | "rejected" | "expired" | "cancelled" | string;
  totalValue?: number;
  environment?: string;
  accountKey?: string;
  commission?: number;
  timestamp?: string;
  /**
   * Issue #120: set ONLY by a flow that recorded an actual human approval
   * for this transaction (e.g. a Slack approve interaction, a conversational
   * approval, or the HITL authorize/execute call). The generated receipt
   * prints "Human-in-the-Loop Verified" only when this is true; otherwise
   * the receipt states that no human approval was recorded.
   */
  humanApproved?: boolean;
  notes?: string;
  legs?: Array<{
    action: string;
    symbol: string;
    strike?: number;
    expiry?: string;
    type?: string;
  }>;
}

export interface BrowserAgentSnapResult {
  success: boolean;
  transactionId?: string;
  symbol?: string;
  url?: string;
  slackWebhookUrl?: string;
  channel?: string;
  caption?: string;
  screenshotBase64?: string;
  error?: string;
  timestamp: string;
}

// =========================================================================
// 2. Trading Webhook Channels (TradingView, E*TRADE, Generic)
// =========================================================================

export interface TradingViewWebhookPayload {
  ticker: string;
  action: "BUY" | "SELL";
  orderType?: "MARKET" | "LIMIT";
  quantity: number;
  price?: number;
  strategyName?: string;
  alertMessage?: string;
  passphrase?: string;
  timestamp?: string;
}

export interface BrokerWebhookPayload {
  eventType: "ORDER_FILLED" | "ORDER_CANCELLED" | "ORDER_REJECTED" | "ACCOUNT_UPDATE";
  orderId?: string;
  symbol?: string;
  filledQuantity?: number;
  avgPrice?: number;
  accountId?: string;
  timestamp: string;
}

export interface TradingWebhookEvent {
  id: string;
  provider: "tradingview" | "etrade" | "stripe" | "generic";
  eventType: string;
  payload: any;
  signature?: string;
  status: "received" | "processed" | "failed" | "rejected";
  receivedAt: string;
  processedAt?: string;
  orderRef?: string;
}

export interface OutboundWebhookConfig {
  url: string;
  secret?: string;
  events: string[];
  enabled: boolean;
}

// =========================================================================
// 3. Cloudflare Sandbox (Containers & Quantitative Code Execution)
// =========================================================================

export interface SandboxExecutionRequest {
  command: string;
  timeoutMs?: number;
  envVars?: Record<string, string>;
  workingDir?: string;
}

export interface SandboxExecutionResult {
  /**
   * Issue #121 (audit F6): true only when a real container backend handled
   * the request (its `error` field reports backend failures). False means
   * NO backend is bound in this environment and the command was NOT run —
   * in that case `exitCode` is null and `stdout`/`stderr` are empty, because
   * this service never emulates shell execution or fabricates output.
   */
  executed: boolean;
  /** Process exit code from the real backend; null when nothing ran. */
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  error?: string;
}

export interface QuantBacktestRequest {
  symbol: string;
  strategy: "sma_crossover" | "rsi_reversal" | "mean_reversion" | "breakout";
  startBars?: number;
  params?: Record<string, number>;
}

export interface QuantBacktestResult {
  symbol: string;
  strategy: string;
  /**
   * Issue #121 (audit F7): the price series is generated in code, never
   * historical market data. Metrics are genuinely computed from that
   * synthetic series; a metric that cannot be computed from the run
   * (e.g. win rate with no closed trades) is null, never default-filled.
   */
  dataSource: "synthetic";
  totalTrades: number;
  winRate: number | null;
  profitFactor: number | null;
  sharpeRatio: number | null;
  maxDrawdownPct: number | null;
  netReturnPct: number | null;
  codeExecuted: string;
  logs: string;
  /** Plain-language statement of what this result is and is not. */
  note: string;
}

// =========================================================================
// 4. Think Harness for Deep Trade Validation
// =========================================================================

export type ThinkValidationPhase =
  | "market_condition"
  | "risk_limits"
  | "regulatory_rules"
  | "execution_feasibility"
  | "attestation";

export interface ThinkStepLog {
  phase: ThinkValidationPhase;
  status: "PASS" | "WARN" | "FAIL";
  reasoning: string;
  metricName?: string;
  metricValue?: any;
  threshold?: any;
}

/** Where a guardrail input actually came from (issue #37). */
export type ThinkInputSource = "provided" | "live" | "unavailable";

export interface ThinkTradeValidationResult {
  approved: boolean;
  overallConfidence: number;
  recommendation: "PROCEED_TO_HITL" | "REVISE_PARAMETERS" | "REJECT_RISK_LIMIT" | "INPUTS_UNAVAILABLE";
  /** Provenance of every input the decision rested on — a decision made
   *  without live state must say so, and unavailable inputs fail closed. */
  inputSources: { price: ThinkInputSource; accountBalance: ThinkInputSource; spread: ThinkInputSource };
  steps: ThinkStepLog[];
  proposedDraft?: any;
  reason: string;
  attestationDid: string;
  timestamp: string;
}

// =========================================================================
// 5. Durable Execution & Fibers
// =========================================================================

export interface FiberExecutionRecord {
  fiberId: string;
  name: string;
  status: "running" | "completed" | "failed" | "recovered";
  currentStep: number;
  totalSteps: number;
  stashedData: Record<string, any>;
  startedAt: string;
  updatedAt: string;
  error?: string;
}

export type AsyncJobStatus = "queued" | "running" | "completed" | "failed";

/** Issue #1123: job-graph classification. 'main' jobs own sub-jobs:
 *  'report' (generate the artifact), 'delivery' (send it on a channel),
 *  'notification' (lifecycle notice). */
export type AsyncJobKind = "main" | "report" | "delivery" | "notification";

/** Issue #1123: delivery/notification channel for sub-jobs. */
export type AsyncJobChannel = "email" | "slack" | "webhook";

/** Consolidation C3 (issue #1277, epic #1151; stage-layered
 *  scheduling, #1236): the unified pipeline's stages. C3 schedules
 *  generate (the run itself, recorded as the chain's main job),
 *  serve and deliver as stage jobs; feed and store join as stage
 *  jobs in C4, when the feed output contract and the generate→store
 *  split land. */
export type PipelineStage = "feed" | "generate" | "store" | "serve" | "deliver";

/** Consolidation C3 (#1277): per-stage timing carried on a schedule
 *  payload (validated by buildSchedulePayload in
 *  src/trading/screeningSchemas.ts) and on the run outcome the
 *  follow-up bridge consumes. Delays are whole seconds from the
 *  predecessor stage's completion, 0..604800. */
export interface StageChainConfig {
  /** Delay after the run (generate) completes before serve runs. */
  serveDelaySeconds?: number;
  /** Delay after serve completes before the deliver stages run. */
  deliverDelaySeconds?: number;
}

/** Issue #1355: context carried on every shard of a sharded
 *  scheduled screen, so any stage's completion hook can plan the
 *  next stage without re-reading the schedule. */
export interface ShardChainContext {
  chainId: string;
  universe: string;
  userLogin: string;
  environment?: TradingMode;
  /**
   * Issue #3655: the tenant selections recorded at chain submission,
   * never re-derived per shard. The shard chain-source resolver
   * prefers chain.brokerId over a fresh broker read, so a chain
   * executes under the broker it was submitted with.
   */
  brokerId?: string;
  /** Issue #3655: the tenant data-provider selection, for provenance. */
  dataProviderId?: string;
  /** Issue #3655: live/paper mode derived from (broker, environment). */
  mode?: "live" | "paper";
  /**
   * Issue #3655 (effective mode): which resolver leg produced the
   * chain's mode — pin | selection | inference. The record must never
   * claim "paper" while the run executed live under a pin.
   */
  modeSource?: "pin" | "selection" | "inference";
  trigger?: import("./data/jobRunRecordPorts").JobRunTrigger;
  /** Issue #4415: the schedule that dispatched the chain, when known. */
  scheduleId?: string;
  maxItems?: number;
  timestamp: string;
  channels: AsyncJobChannel[];
  emailTo?: string;
  slackChannel?: string;
  webhookUrl?: string;
  reportBaseUrl?: string;
  stageChain?: StageChainConfig;
  /** Spacing between shard starts inside a stage (ms). 0 = start together. */
  staggerMs?: number;
  /** Screen family for chains sharing the shard execution framework. */
  screenType?: "stock" | "options";
  /** Option screen inputs and immutable symbol-level inputs captured at submission. */
  options?: {
    symbols: string[];
    thesis: string;
    targetDate: string;
    riskProfile: "conservative" | "balanced" | "aggressive";
    allowedStrategies?: string[];
    /** Issue #2091: scheduled chains judge every wanted strategy. */
    evaluateAllStrategies?: boolean;
    /** Issue #2600: canonical mode for the chain's per-symbol
     *  templates (deprecated alias kept alongside for snapshot
     *  readers, superseded by strategyMode). Absent = thesis default. */
    strategyMode?: "thesis" | "all" | "no-view";
    /** Issue #2600: far-dated fetch toggle for the chain. */
    farDated?: boolean;
    /** Issue #2600: ranked-candidate cap for the chain ("all" =
     *  uncapped headline list). */
    candidateLimit?: number | "all";
    /**
     * Issue #2577: the report scope's chain band and gates, carried from
     * the schedule into every per-symbol shard. Before this the shard
     * executor hardcoded 1000/1.5 and dropped the DTE band, so a sharded
     * run could not honor the scope its schedule declared.
     */
    minDte?: number;
    maxDte?: number;
    maxPlannedLoss?: number;
    minRewardRisk?: number;
    eventCalendarBySymbol?: Record<string, unknown>;
  };
}

/** Issue #3810: the run-level trigger a job submission may stamp.
 *  One classification, shared by the submission, the row, and the
 *  read model (WorkflowRunTrigger) — no second trigger vocabulary.
 *  "unknown" is never stamped: an absent trigger means the
 *  submission carried no provenance, and the read model renders
 *  that honestly. */
export type AsyncJobTrigger = "manual" | "scheduled" | "autopilot" | "webhook" | "agent";

/** Issue #1123: optional graph fields on a job submission. */
export interface AsyncJobGraphFields {
  parentJobId?: string;
  jobKind?: AsyncJobKind;
  channel?: AsyncJobChannel;
  /** Overrides the capability-derived label (sub-jobs carry human names). */
  displayName?: string;
  /** Consolidation C3 (#1277): not-before time (ISO). The job is
   *  armed at the remaining delay and the executor refuses to claim
   *  it earlier — per-stage timing on the async-job substrate. */
  runAt?: string;
  /** Consolidation C3 (#1277): the pipeline stage this job executes,
   *  when it belongs to a stage chain. */
  stage?: PipelineStage;
  /** Consolidation C3 (#1277): the stage chain this job belongs to
   *  (links the stage rows of one run). */
  chainId?: string;
  /** Issue #3810: provenance stamped at submission — the trigger
   *  that caused this job. Absent = the submission carried no
   *  provenance; the row stays NULL and the read model never
   *  invents it. */
  trigger?: AsyncJobTrigger;
  /** Issue #3810: who/what caused the job (a login, a goal id, a
   *  schedule id) — the actor the trigger evidence names. */
  triggeredBy?: string;
  /** Issue #3810: the originating schedule's id, when the job was
   *  submitted from a schedule. Null/absent = not scheduled. */
  scheduleId?: string | null;
  /** Issue #4623: the tenant this job belongs to. Stamped at submission
   *  (explicit value wins; otherwise resolved from the submitting login).
   *  Null = the queue could not attribute the job — the row says so rather
   *  than implying a tenant. */
  tenantId?: string | null;
}

export interface AsyncJobRecord {
  jobId: string;
  sessionId: string;
  capability: string;
  label: string;
  status: AsyncJobStatus;
  /** Issue #1123: graph fields; jobKind defaults to 'main' for legacy rows. */
  parentJobId?: string;
  jobKind: AsyncJobKind;
  channel?: AsyncJobChannel;
  /** Consolidation C3 (#1277): stage identity for chained jobs. */
  stage?: PipelineStage;
  chainId?: string;
  /** Consolidation C3 (#1277): the job's not-before time (ISO), when deferred. */
  notBefore?: string;
  /** Issue #3810: provenance stamped at submission (NULL = the
   *  submission carried none; the read model renders that as
   *  "Not recorded", never invented). */
  trigger?: AsyncJobTrigger | null;
  triggeredBy?: string | null;
  scheduleId?: string | null;
  /** Issue #4623: the tenant the job was submitted for (NULL when the
   *  submission could not be attributed — rendered as "Not recorded"). */
  tenantId?: string | null;
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
  error?: string;
  result?: unknown;
  responseStatus?: number;
  /** Issue #3811: the executor's last recorded activity (claim,
   *  heartbeat, or terminal transition), when recorded. */
  lastActivityAt?: string;
  /** Issue #3811: the coded failure (single outcome catalog),
   *  when the row failed. */
  errorCode?: string;
}

export interface AsyncJobPayload {
  jobId: string;
  /**
   * Issue #3121 S1 — framework-internal provenance for the
   * executeAsyncJob arming (the schedule payload that wakes the
   * executor). Origin `system`, reason `"async-job-arm"` on submit
   * and `"recovery"` on a recovery re-arm; the job's own payload
   * carries its own provenance separately.
   */
  provenance?: import("./schedule").ScheduleProvenance;
}

export type AsyncJobSubmission =
  | ({
      capability: "http.request";
      payload: {
        pathAndQuery: string;
        method: string;
        headers: Record<string, string>;
        body: string;
      };
    } & AsyncJobGraphFields)
  | ({
      capability: "mcp.tool";
      payload: {
        toolName: string;
        arguments: Record<string, unknown>;
        /**
         * #2341 (Agent Mesh S5): the acting identity the turn
         * adapter stamped server-side at queue time (never from
         * tool arguments); the executor threads it into the tool
         * context's actingLogin carrier. Absent = the queued call
         * carries no acting identity and identity-gated tools fail
         * closed at execution.
         */
        actingLogin?: string;
      };
    } & AsyncJobGraphFields)
  | ({
      capability: "nlq.execute";
      payload: {
        query: string;
        userLogin: string;
        // #1722: run-level NLQ_MODE value for this job, plus the
        // optional session/user carriers set by the job submitter
        // (see src/config/nlqModes.ts). Absent levels fall through
        // to the Worker env NLQ_MODE, then the built-in "rest".
        mode?: unknown;
        scopedNlqModes?: { session?: unknown; user?: unknown };
      };
    } & AsyncJobGraphFields)
  | ({
      capability: "task.draft";
      payload: {
        title: string;
        dueDate?: string;
        priority?: "low" | "medium" | "high" | "urgent";
        assignee?: string;
      };
    } & AsyncJobGraphFields)
  | ({
      /** Issue #1123: screener follow-up sub-jobs (report first; the
       *  delivery/notification capabilities arrive with S3/S4). */
      capability: "followup.report";
      payload: {
        outcome: import("./services/screenerFollowups").ScreenerRunOutcome;
        userLogin: string;
        /**
         * Issue #3121 S1 — the §4 linkage for this chain step
         * (trigger async-chain, the run's schedule/workflow ids, the
         * chain-parent main job id). Stamped by the planner; the
         * executor ignores it.
         */
        ledgerLinkage?: import("./data/jobRunRecordPorts").LedgerLinkage;
        /** Consolidation C3 (#1277): when this job is a chain's serve
         *  stage, the chain config + id ride the payload so the
         *  deliver hop planned at its completion can read its own
         *  delay and chain identity from the completed stage's
         *  record. */
        stageChain?: StageChainConfig;
        chainId?: string;
        /** Consolidation C3 (#1277): per-stage retry marker, as on
         *  followup.deliver. */
        retryOf?: string;
      };
    } & AsyncJobGraphFields)
  | ({
      /** Issue #1123 S3: one delivery of the shared report artifact on
       *  one channel. skipReason pre-completes it as 'skipped'.
       *  S5c: approvedConfirmationId marks a delivery released from a
       *  #277 hold — the executor sends it without re-holding. */
      capability: "followup.deliver";
      payload: {
        outcome: import("./services/screenerFollowups").ScreenerRunOutcome;
        userLogin: string;
        channel: AsyncJobChannel;
        artifacts: Array<{ key: string; fileName: string }>;
        skipReason?: string;
        approvedConfirmationId?: string;
        /** Issue #3121 S1 — the §4 linkage for this chain step (see followup.report). */
        ledgerLinkage?: import("./data/jobRunRecordPorts").LedgerLinkage;
        /** Consolidation C3 (#1277): set on a per-stage retry — the
         *  job id of the failed job this submission retries. */
        retryOf?: string;
      };
    } & AsyncJobGraphFields)
  | ({
      /** Issue #1123 S4: one lifecycle notification (started /
       *  completed / failed / delivered) on one channel. */
      capability: "followup.notify";
      payload: {
        event: import("./services/screenerFollowups").FollowupLifecycleEvent;
        outcome: import("./services/screenerFollowups").ScreenerRunOutcome;
        userLogin: string;
        channel: AsyncJobChannel;
        detail?: string;
        /** Issue #3121 S1 — the §4 linkage for this chain step (see followup.report). */
        ledgerLinkage?: import("./data/jobRunRecordPorts").LedgerLinkage;
      };
    } & AsyncJobGraphFields)
  | ({
      /** Issue #1355: one shard of a sharded scheduled screen.
       *  `inputs` carries the previous stage's outputs the planner
       *  embedded (e.g. store keys) — never datasets (those live in
       *  sibling rows' result_json). */
      capability: "shard.execute";
      payload: {
        shard: { stage: "feed" | "generate" | "store"; key: string };
        chain: ShardChainContext;
        inputs?: Record<string, unknown>;
      };
    } & AsyncJobGraphFields)
  | ({
      /** Consolidation #1236 (feed seam): the feed stage job —
       *  produce + store one universe snapshot artifact per symbol.
       *  The payload carries descriptors, never snapshot bytes
       *  (those live in mas_feed_snapshots). With chainTo, feed
       *  completion plans the generate stage (an http.request job
       *  to the discovery trigger route); without it, the job is a
       *  standalone refresh. */
      capability: "feed.snapshot";
      payload: import("./services/feedSnapshotJob").FeedSnapshotJobPayload;
    } & AsyncJobGraphFields);

export interface TWAPOrderConfig {
  symbol: string;
  action: "BUY" | "SELL";
  totalQuantity: number;
  slices: number;
  intervalSeconds: number;
  maxPrice?: number;
}

// ---------------------------------------------------------------------------
// Issue #3232 (program #3216): the platform contract is broker-neutral.
//
// Each interface above is declared under its neutral name. The E*TRADE-named
// identifiers below are retained as deprecated aliases so no importer breaks;
// they are superseded by the neutral names listed beside them. Do not add new
// uses: `src/trading/interfaces.ts` (the contract) and every shared route use
// the neutral names. Adapters keep their own broker-named internals by design.
// ---------------------------------------------------------------------------

/** @deprecated Use {@link BrokerQuote} — the quote contract is broker-neutral (#3232). */
export type ETradeQuote = BrokerQuote;
/** @deprecated Use {@link BrokerWatchlistItem} (#3232). */
export type ETradeWatchlistItem = BrokerWatchlistItem;
/** @deprecated Use {@link BrokerWatchlist} (#3232). */
export type ETradeWatchlist = BrokerWatchlist;
/** @deprecated Use {@link BrokerOrderDraft} (#3232). */
export type ETradeOrderDraft = BrokerOrderDraft;
/** @deprecated Use {@link BrokerOrderExecutionResult} (#3232). */
export type ETradeOrderExecutionResult = BrokerOrderExecutionResult;
/** @deprecated Use {@link BrokerPosition} (#3232). */
export type ETradePosition = BrokerPosition;
/** @deprecated Use {@link BrokerAccount} (#3232). */
export type ETradeAccount = BrokerAccount;
/** @deprecated Use {@link BrokerPositionLot} (#3232). */
export type ETradePositionLot = BrokerPositionLot;
/** @deprecated Use {@link BrokerStatus} (#3232). */
export type ETradeBrokerStatus = BrokerStatus;
/** @deprecated Use {@link BrokerTransaction} (#3232). */
export type ETradeTransaction = BrokerTransaction;
/** @deprecated Use {@link BrokerTransactionDetails} (#3232). */
export type ETradeTransactionDetails = BrokerTransactionDetails;
/** @deprecated Use {@link BrokerAlert} (#3232). */
export type ETradeAlert = BrokerAlert;
/** @deprecated Use {@link BrokerAlertDetails} (#3232). */
export type ETradeAlertDetails = BrokerAlertDetails;
/** @deprecated Use {@link BrokerProductLookup} (#3232). */
export type ETradeProductLookup = BrokerProductLookup;
/** @deprecated Use {@link BrokerOptionContract} (#3232). */
export type ETradeOptionChainContract = BrokerOptionContract;
/** @deprecated Use {@link BrokerOptionChain} (#3232). */
export type ETradeOptionChain = BrokerOptionChain;
/** @deprecated Use {@link BrokerOptionExpireDate} (#3232). */
export type ETradeOptionExpireDate = BrokerOptionExpireDate;
/** @deprecated Use {@link BrokerRemoteOrder} (#3232). */
export type ETradeRemoteOrder = BrokerRemoteOrder;
/** @deprecated Use {@link BrokerCancelOrderResult} (#3232). */
export type ETradeCancelOrderResult = BrokerCancelOrderResult;
/** @deprecated Use {@link BrokerWebhookPayload} (#3232). */
export type ETradeWebhookPayload = BrokerWebhookPayload;
