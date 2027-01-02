# SupraSet — the one-configuration capability

**Status:** Capability document, 2026-12-01. Issue: #7013.
**Capability map:** [`supralab.md`](supralab.md). **Consolidation programme:**
#6899 (open). **Reference resolver:** `src/supra/supraset/core/pipelinePolicy.ts` (`@supra/set`, #7627).

Governed by [`supralab.md`](supralab.md) §1 governing rule: every change is full-stack and platform-wide by default, defined and implemented once and only once, and reused without duplication; exceptions require named grounds.

SupraSet owns configuration as a platform capability: one canonical
definition per configurable value, one resolution path per value, and
operator-manageable settings instead of code edits. Executable code contains
logic; configuration values are data. A missing required configuration value
refuses by name rather than falling back to a code default.

That is the target rule. It is not yet fully true on main: SupraFlo's
configuration consolidation is programme #6899, and the pipeline-policy
resolver still carries recorded code defaults today. This document states the
boundary and the current state without claiming the programme is complete.

## Feature-flag residency (#7665 slice 1)

Feature-flag resolution is resident in `src/supra/supraset/` behind
`@supra/set`: the flag port and vocabulary (`ports/featureFlagPorts`),
Flagship/env/in-memory adapters, recorded defaults, and the one
`createFeatureFlagPort` factory. The provider is an adapter — Flagship
is leveraged, no flag engine is built. Pure flag vocabulary is also on
the browser-safe `@supra/set/client` surface. Flag values owned by the
capability they gate stay with that capability: schedule-channel flags
moved to SupraTik (`src/supra/supratik/core/scheduleChannelFlags.ts`).
The former `src/features/` home is archived path-mirrored under
`archive/src/features/*.deprecated.ts`.

## Ownership (owner decision 2026-12-22)

| Owns | Does not own |
|---|---|
| Configuration and the one platform context composition | Catalogue definitions, adapters, data |

Consumption flow: [`../architecture/enterprise/capability-flow.md`](../architecture/enterprise/capability-flow.md). Provider/broker homes and data modes: [`../architecture/solution/supratap-solution.md`](../architecture/solution/supratap-solution.md).

**Foundation home landed (#7627, sub-issue of #7313):**
`src/supra/supraset/{core,ports,adapters,doors,index.ts}` behind the
`@supra/set` barrel; pipeline-policy and quota-policy resolvers moved
there (split by responsibility), old SupraFlo config homes deleted;
one settings-family contract (`core/settingsContract.ts`); V2 doors
`GET/POST /api/v2/set/settings/{family}` + MCP `set_settings_read`/
`set_settings_write` (supravia-SW-2, registered in the SupraVia door
catalogue) over the existing D1 settings store; SupraPub
manual-delivery configuration resolves through SupraSet core.
The `pub` family (#7885, owner SupraPub) joins `pipeline`/`quota`
on the one contract: deliver-job cadence/stale/channels +
destination defaults (`core/pubDeliverJobSettings.ts`), resolved
settings > per-job env > recorded default by the SupraPub
deliver-job resolvers; destination keys carry no recorded default.
Design: [`../architecture/solution/supraset-solution.md`](../architecture/solution/supraset-solution.md).
Still open: #6899 consolidation of remaining families, #7313 matrix,
settings-key registration into SupraReg (after CIO #7625), SupraPub
webhook config (after PR #7623).

## 1. The SupraSet contract

1. **One definition per value.** A configurable value has one canonical key,
   one declared type/range, and one owning resolver. A second literal set for
   the same value is drift, even while the copies agree.
2. **One resolution path.** Consumers ask the resolver; they do not read env,
   settings, files, and literals in different orders at different call sites.
3. **Settings beat env, env beats the recorded default** where the
   settings/env/default resolver applies. A request envelope may beat
   settings only where the capability contract explicitly says so, as manual
   delivery does.
4. **UX-manageable means stored and validated.** An operator setting is read
   through the settings store, validated by name on write, rendered from the
   same key list the resolver reads, and effective without a deploy.
5. **Missing configuration is named.** A required recipient, transport,
   catalogue value, or policy value that cannot resolve produces a coded
   refusal or named skip state. It is never replaced by an invented address,
   channel, threshold, or silent default.
6. **Zero config in code is the end state.** Constants, definitions,
   defaults, and parameters that configure behavior belong in the
   consolidated config directory/data layer seeded to D1 and manageable
   through UX. Code may contain logic and validation bounds that are part of
   the contract; it must not remain the home of operator-tunable values.

## 2. What exists today

### Pipeline policy resolver

`resolvePipelinePolicy` (`src/supra/supraset/core/pipelinePolicy.ts`) is the current
reference implementation for pipeline operational policy. It resolves retry
buckets, notification policy, manual delivery defaults, fetch timeout, wait
and sleep bounds, stuck-unit bound, stage timeout, and parallel-shard cap
through one path:

```text
settings (pipeline.*) > env (PIPELINE_* / carrier env) > recorded default
```

`PIPELINE_POLICY_SETTING_KEYS` is the single list of `pipeline.*` keys the
resolver reads. The settings reader, settings-route validation, and UI all
enumerate that list. `validatePipelinePolicySetting` refuses unknown keys and
out-of-range writes by name; the resolver clamps at read time for safety, but
a write that would read back differently is an error, not a silent clamp.

The Pipeline Policy panel (`src/client/PipelinePolicyPanel.tsx`) reads and
writes through explicit Worker routes
`GET/POST /api/trading/settings/pipeline-policy`
(`src/server/routes/pipelinePolicyWorkerApi.ts`). That is the UX-manageable
pattern SupraSet generalizes: one key list, one validator, one resolver, one
panel.

### User request quota policy

`resolveUserRequestQuota` (`src/security/userRequestQuota.ts`) is the
per-user report-run quota gate (#2842); its values resolve through the
SupraSet layer (`src/supra/supraset/core/quotaPolicy.ts`, #7322, home #7627) on the
same pattern:

```text
settings (quota.*) > env (USER_REQUEST_QUOTA_*) > recorded default
```

`QUOTA_POLICY_SETTING_KEYS` is the single list of `quota.*` keys
(`quota.enabled`, `quota.daily`, `quota.weekly`, `quota.monthly`). The
settings reader, settings-route validation, and UI all enumerate that
list. `validateUserRequestQuotaSetting` refuses unknown keys and
out-of-range writes by name; the resolver falls back at read time for
safety, but a write that would read back differently is an error, not
a silent clamp. A key no layer provides refuses by name
(`Missing quota config: quota.<key>`). Effective limits are unchanged
(daily 10, weekly 70, monthly 300); the tier → quota mapping is pending
deferred decision and is not built here.

The Quota Policy panel (`src/client/QuotaPolicyPanel.tsx`) reads and
writes through explicit Worker routes
`GET/POST /api/trading/settings/quota-policy`
(`src/server/routes/quotaPolicyWorkerApi.ts`), mounted in the Data Hub
pipeline-policy view beside the Pipeline Policy panel. The gate call
sites (engine screen charge, goal-screen charge, premium charge, the
ScreenerAgent, the IAAA usage view) all resolve the same way, so one
stored value governs every entry point; the D1 counter port and the
audited admin override are reused untouched.

### Persona surface compositions

Each persona's surface composition — the ordered availability ids
(surface ids, `surface:view` for sub-surfaces) that persona may see —
is a SupraSet settings family (`persona`, owner SupraExp,
`src/supra/supraset/core/personaSettings.ts`, #7838) on the same
pattern:

```text
settings (persona.*) > recorded default
```

`PERSONA_SETTING_KEYS` is the single list of `persona.*` keys
(`persona.consumer.surfaces`, `persona.tenant.surfaces`,
`persona.platform.surfaces`, `persona.admin.surfaces`). The recorded
defaults are derived from `personaCompositions` in SupraExp's
navigation registry (`src/supra/supraexp/config/nav-config.json`, read
through the `@supra/exp` barrel) and stored as JSON-stringified
surface-id arrays — the registry is the one home, never a second
literal copy. `validatePersonaSetting` refuses unknown keys, empty
values, non-JSON values, values that are not arrays of strings, and
surface ids outside the union of the default compositions, each by
name. `readPersonaSettings` falls back to a persona's recorded
default when its stored value is missing or invalid, so a corrupt
stored value never blanks a persona's surfaces.

Compositions are platform-global configuration; stored values
currently scope per-caller via the existing settings door
(`GET/POST /api/v2/set/settings/persona` + MCP
`set_settings_read`/`set_settings_write`). The scope/write-gate
extension that makes a stored composition govern platform-wide is
Slice 3 enforcement; until then the recorded defaults govern.

### Manual delivery resolution

`resolveManualDelivery` composes the pipeline policy for a manual/panel run:

```text
request envelope > settings > env > default
```

Explicit recipients and an explicit Slack opt-out win over defaults. When no
channel is deliverable, the run still succeeds and records a coded
`deliverSkipReason` such as `email_recipient_not_configured`,
`slack_transport_not_configured`, `delivery_opted_out`, or
`delivery_not_configured`. SupraPub owns the publishing outcome; SupraSet
owns the configuration resolution that made the outcome determinate.

### Configuration data already externalized

Parts of the platform already follow the data-first pattern:

- job definition specs and parameters are data validated on load
  (`src/supra/supraflo/core/jobDefinitionCatalog.ts`);
- the job catalogue and vocabulary are config JSON read through validating
  readers (`src/supra/supratik/config/job-catalogue.json`, `config/vocabulary.json`);
- many mode/default families live under `config/` and `src/config/` rather
  than inside execution logic.

These are inputs to SupraSet's consolidation, not proof that consolidation is
finished.

## 3. What is not done

- **#6899 is open.** SupraFlo configuration still lives across multiple files
  plus D1 settings and env vars. The one config directory, complete
  externalization, optimization of duplicated defaults/parallel knobs, and
  zero-config-in-code census pin are programme work, not landed facts.
- **Code defaults remain.** `DEFAULT_PIPELINE_POLICY` is still a code literal
  set. Under the SupraSet end state, those values move to the consolidated
  config data layer; until then they are recorded defaults, not a second
  configuration system to copy.
- **#6755 is closed by this PR:** shard keys are settable from the Define
  view — each stage has a comma-separated shard-keys input beside the
  checkpoint interval; keys bind through `readStageProcessing` →
  `bindStageOverrides` onto `processing.shards` (refused by name when
  empty or duplicated) and the engine runs one unit per key on the next
  run, pinned in `tests/stage_fanout_retry_4781.test.ts`.
- **#6756 is covered (no code in this cycle):** feed timeout knobs are
  settings/UX-manageable through the feed-job config resolver (#6799,
  landed): env > D1 > file default, validated by name, POST
  `/api/data-providers/feed-jobs/config` + the Feed Job Config panel's
  Timeouts card, pinned in `tests/feed_job_index_refresh_6799.test.ts`
  (D1 override takes effect). The issue text's pipeline-policy route is
  superseded — routing the same knobs through pipeline policy as well
  would be a second resolver for the same values.
- **#6757 is closed by this PR:** the legacy shard timeout is retired onto
  the stage-deadline knob — `DEFAULT_SHARD_TIMEOUT_MS` is now
  `DEFAULT_PIPELINE_POLICY.stageTimeoutMs` (one literal home), pinned in
  `tests/stage_timeout_4775.test.ts`. `DEFAULT_POLL_INTERVAL_MS` is dead
  code whose removal rides with #4776 (frozen deprecated-module removal);
  the screen await deadlines' settings half (today env-only) is the
  follow-up sub-issue #7306, filed under #6757.
- **Deploy-time bindings are not UX settings.** Worker bindings, workflow
  concurrency, secrets, and provider credentials are deployment/platform
  configuration. SupraSet governs their canonical definition and resolution
  discipline; it does not make secrets or bindings editable as ordinary
  operator settings.

## 4. Boundaries

- SupraSet resolves values; it does not execute work. SupraFlo consumes
  resolved policy for retry, timeout, exec-mode, and lifecycle behavior.
- SupraSet does not register definitions or steps. SupraReg owns catalogue,
  vocabulary, and registry identity; SupraSet owns tunable values and their
  resolution.
- SupraSet does not publish outputs. SupraPub consumes resolved delivery
  configuration and records delivered/skipped outcomes.
- SupraSet does not keep run evidence. SupraRec stamps the resolved
  configuration facts that a run actually used where the record contract
  requires them.
- SupraExp renders settings surfaces and gathers operator input. The panel is
  a surface over SupraSet's key list and validator, not a second config home.

## 5. Relationships

- **SupraSet → SupraFlo:** resolved pipeline policy, stage timeout, retry
  buckets, wait bounds, and parallel caps.
- **SupraSet → SupraTik:** schedule/cadence defaults are configuration data;
  SupraTik still owns when a dispatch fires.
- **SupraSet → SupraPub:** delivery toggles, recipients, channels, and
  notification policy resolve before SupraPub publishes or records a named
  skip.
- **SupraSet → SupraSec:** per-user report-run quota limits
  (`quota.enabled`, `quota.daily`, `quota.weekly`, `quota.monthly`)
  resolve before the SupraSec quota gate charges a run; the D1
  counter port and the audited admin override are SupraSec's, reused
  untouched.
- **SupraSet → SupraExp:** per-persona surface compositions
  (`persona.consumer.surfaces`, `persona.tenant.surfaces`,
  `persona.platform.surfaces`, `persona.admin.surfaces`) with
  defaults derived from the navigation registry's
  `personaCompositions`; SupraExp owns the surfaces and the
  registry, SupraSet owns the stored-setting family.
- **SupraSet → SupraRec:** resolved defaults/provenance are stamped into run
  records so a later reader can prove which values governed the run.
- **SupraReg → SupraSet:** registered parameter declarations name which
  values may be supplied; SupraSet resolves their effective values.


## Platform qualities, products, and features

This capability is independently configurable through SupraSet and independently
deployable as a platform in a multi-Worker environment by boundary: its products,
features, configuration, records, and deployment seams are named here so it can be
configured, deployed, scaled, secured, reused, and maintained without duplicating
another capability's implementation. Current deployment state remains as stated in
the landed-vs-open section above.

**Complete enumeration scope:** every product surface in this capability's contract
on main is listed below. Finite code/registry lists are enumerated in full. Registry
data rows remain single-sourced in their code/config reader and are enumerated by
that reader's validation, not copied into this document as a second list.

| Product | Complete features | Evidence |
|---|---|---|
| Pipeline policy resolver (`PipelinePolicy`) | Retry buckets `acquisition`, `delivery`, `report`; each bucket `maxAttempts`, `baseDelayMs`, `maxDelayMs`, `jitterRatio`; notifications `enabled`, `slack`, `email`, `webhook`, events `started`, `completed`, `partial`, `failed`, `blocked`, `held`, `delivered`; delivery `slack`, `email`, `emailTo`, `slackChannel`; `fetchTimeoutMs`, `waitDefaultTimeoutMs`, `sleepMaxDurationMs`, `stuckUnitAfterMs`, `stageTimeoutMs`, `maxParallelShards` | `src/supra/supraset/core/pipelinePolicy.ts` |
| Pipeline settings keys | All 31 keys: `pipeline.retry.attempts`, `pipeline.retry.baseDelayMs`, `pipeline.retry.maxDelayMs`, `pipeline.retry.jitterRatio`, `pipeline.retry.acquisition.attempts`, `pipeline.retry.acquisition.baseDelayMs`, `pipeline.retry.acquisition.maxDelayMs`, `pipeline.retry.acquisition.jitterRatio`, `pipeline.retry.delivery.attempts`, `pipeline.retry.delivery.baseDelayMs`, `pipeline.retry.delivery.maxDelayMs`, `pipeline.retry.delivery.jitterRatio`, `pipeline.retry.report.attempts`, `pipeline.retry.report.baseDelayMs`, `pipeline.retry.report.maxDelayMs`, `pipeline.retry.report.jitterRatio`, `pipeline.notifications.enabled`, `pipeline.notify.slack`, `pipeline.notify.email`, `pipeline.notify.webhook`, `pipeline.notify.events`, `pipeline.delivery.slack`, `pipeline.delivery.email`, `pipeline.delivery.emailTo`, `pipeline.delivery.slackChannel`, `pipeline.fetchTimeoutMs`, `pipeline.waitDefaultTimeoutMs`, `pipeline.sleepMaxDurationMs`, `pipeline.stuckUnitAfterMs`, `pipeline.stageTimeoutMs`, `pipeline.maxParallelShards` | `PIPELINE_POLICY_SETTING_KEYS` |
| Settings validation | Unknown-key refusal; empty-value refusal; attempts whole-number/range; delay whole-ms/range; jitter number/range; `maxParallelShards` 1..64; timeout/range validation by key | `validatePipelinePolicySetting` |
| Settings surface | `GET /api/trading/settings/pipeline-policy`, `POST /api/trading/settings/pipeline-policy`, Pipeline Policy panel enumerating the same key list | `src/server/routes/pipelinePolicyWorkerApi.ts`, `src/client/PipelinePolicyPanel.tsx` |
| User request quota policy (`UserRequestQuotaPolicy`) | `enabled`, `daily`, `weekly`, `monthly` limits; one shared per-user pool for screen + goalScreen runs; UTC calendar windows; fail-closed (unrecognized enabled enforces, invalid numeric falls back to the recorded default, counter-store failure refuses the run, charge at acceptance) | `resolveUserRequestQuota`, `src/supra/supraset/core/quotaPolicy.ts`, #2842, #7322 |
| Quota settings keys | All 4 keys: `quota.enabled`, `quota.daily`, `quota.weekly`, `quota.monthly` | `QUOTA_POLICY_SETTING_KEYS` |
| Quota settings validation | Unknown-key refusal; empty-value refusal; limits whole-number >= 1, no upper bound; enabled true/false; missing key refuses by name (`Missing quota config: quota.<key>`) | `validateUserRequestQuotaSetting` |
| Quota settings surface | `GET /api/trading/settings/quota-policy`, `POST /api/trading/settings/quota-policy`, Quota Policy panel enumerating the same key list, mounted in the Data Hub pipeline-policy view | `src/server/routes/quotaPolicyWorkerApi.ts`, `src/client/QuotaPolicyPanel.tsx` |
| Persona surface compositions | `consumer`, `tenant`, `platform`, `admin` compositions as ordered availability-id lists; defaults derived from the navigation registry's `personaCompositions` (one home, no second literal); invalid stored value falls back to the recorded default | `readPersonaSettings`, `src/supra/supraset/core/personaSettings.ts`, #7838 |
| Persona settings keys | All 4 keys: `persona.consumer.surfaces`, `persona.tenant.surfaces`, `persona.platform.surfaces`, `persona.admin.surfaces` | `PERSONA_SETTING_KEYS` |
| Persona settings validation | Unknown-key refusal; empty-value refusal; non-JSON refusal; non-string-array refusal; unknown surface id refused by name (known ids are the union of the default compositions) | `validatePersonaSetting` |
| Persona settings surface | `GET/POST /api/v2/set/settings/persona` + MCP `set_settings_read`/`set_settings_write` through the settings-family contract; stored values scope per-caller until the Slice 3 scope/write-gate enforcement, recorded defaults govern until then | `SUPRASET_SETTING_FAMILIES` (`persona`, owner SupraExp) |
| Pub deliver-job settings keys | All 6 keys: `pub.deliverJob.cadenceMinutes` (default 60), `pub.deliverJob.staleAfterMinutes` (default 180), `pub.deliverJob.channels` (default `slack,email,webhook,ux`), `pub.deliverJob.slackChannel`, `pub.deliverJob.emailTo`, `pub.deliverJob.webhookUrl` (destinations: no recorded default) | `PUB_DELIVER_JOB_SETTING_KEYS`, #7885 |
| Pub settings validation + surface | Unknown-key/empty refusal; minutes whole-number >= 1; channels subset of `slack,email,webhook,ux`; read/write through the existing settings door (`GET/POST /api/v2/set/settings/pub`, MCP `set_settings_read`/`set_settings_write`, family enum derived from the contract) | `validatePubDeliverJobSetting`, `tests/pub_deliver_job_settings_7885.test.ts` |
| Manual delivery resolution | Precedence request envelope > settings > env > default; independent Slack/email toggles; skip reasons `followups_disabled`, `delivery_opted_out`, `email_recipient_not_configured`, `slack_transport_not_configured`, `delivery_not_configured`, `delivery_not_requested`, `duplicate_suppressed` | `resolveManualDelivery`, #6761 |
| Externalized config data | Job specs, job catalogue JSON, vocabulary JSON, config/service mode families read as data where landed | §2 above |
| Consolidation programme | One config directory landed (#6998 slice 1); #6756 covered by #6799, #6757 landed (shard timeout retired onto the stage-deadline knob); #6755 closed (shard keys settable from the Define view); quota policy externalized (#7322, settings > env > recorded default, UX panel); census pin + duplicated-default removal still open | #6899, #6755, #7322 |

**Qualities:** loosely coupled through named ports/doors/records, highly cohesive
around the one capability boundary above, secure by fail-closed named refusals,
scalable through the Cloudflare mapping in [`supralab.md`](supralab.md), reusable
through the one definition/implementation rule, and maintainable through the
landed-vs-open evidence in this document.

## `pub` family — failed-send retry policy (#7890)

`pub.retry.enabled` (default `true`) and `pub.retry.maxAttempts`
(default `3`, total attempts including the original send) are the
SupraPub failed-send retry policy on the one settings contract
(`pubRetrySettings.ts`), readable/writable through the existing
settings door (family enum derived). B1 (#7885) adds the deliver-job
keys to this same `pub` family; the second slice to merge unions
keys/defaults/validators into the one entry.


**Screener legacy exit (#7949):** Configuration (async job modes, env bindings, feature flags) names only the conforming screener doors and delivery settings (#7949 legacy exit); no retired screener spelling is configurable.

## #8128 6c-0 config retirement (2026-12-23)

`config/pin-registry.json` drops the trigger row for the archived
Orchestrator mesh client (`meshMcpClient.ts`, archived path-mirrored
under `archive/src/agents/orchestrator/`). Config data only: no
setting, default, or limit changes; the pin-registry mechanism itself
is legacy retiring under the generated-census programme.

## Login OOM bounding, minimal (#7916)

Settings store port carries single-key `getSetting(scopeId, key)` beside `listSettings` for bounded one-key reads (#7916).

## #8129 6d-1 Stock Copilot config (2026-12-23)

`config/pin-registry.json` repoints its Stock Copilot trigger row from
the archived agent-folder door to
`src/supra/suprares/doors/stockCopilotDoor.ts`. The door reads no
environment configuration directly: chat execution mode resolves
through the SupraSet per-login settings reader and the autopilot
envelope, and the legacy `STOCK_COPILOT_CHAT_EXECUTION_MODE` env
fallback retired with the move. No setting key, default, or limit
changes.

## #8303 SupraTik move slice C (2026-12-23)

`config/pin-registry.json` repoints its schedule-module row to the
moved SupraTik core home. Config data only: no setting, default, or
limit changes.

Folder-move slice A: SupraTik-owned schedule configuration (job catalogue, built-in goals, system schedules, schedule modes, firing guards) moved from `src/config/` + `config/` into `src/supra/supratik/config/` behind `@supra/tik/config`; SupraSet remains the externalized-configuration capability for platform config, capability data lives with its capability.

DO batch extraction (#8143): `src/config/envBindings.ts` gains `slackWebhookUrl`/`slackSigningSecret` resolvers — the one config port for Slack runtime values, consumed by the Worker Slack dispatch; values still env-sourced, never in code.
Legacy batch #8142 (2026-12-23): canonical-home cutover of the final 20 deprecated-in-src files (import rewires only in this capability's surfaces; bodies unchanged, deprecated copies archived path-mirrored, pin 20 -> 0).

Env binding port (#8479): `scheduledAgentBinding` in
`src/config/envBindings.ts` resolves the SupraTik scheduler host
binding for Worker-side Slack ingress NLQ arming; no direct env
reads outside the port.

## SupraPub conformance (#8446)

Email domain allowlist binding read lives in src/config/emailAllowedDomains.ts (config port, Policy Gate m4); adapters consume it, never env directly.
- #8534: `mcpProtocolVersion` externalized in `defaults.v2Foundation` for the served MCP catalogue. #COO-spr9

Research DO exit (#8468): research execution is the SupraRes Worker executor; this capability consumes it through doors/ports only, no ResearchAgent DO/binding/Think turn.

Env binding port (#8473): `scheduledAgentBinding` resolver deleted — Slack scheduling arms through the Worker SupraTik runtime; `src/config/envBindings.ts` remains the one place runtime bindings resolve from env (AOP).
- #8628: `orchestratorAgentBinding` deleted from envBindings (zero consumers after the residual derefs exit); no configuration surface changes.

- #8042: Tastytrade/IBKR config defaults live in SupraTap seeds
  (`src/supra/supratap/seeds/{tastytradeConfig,ibkrConfig}.ts`);
  `src/config/{tastytrade,ibkr}.ts` are delegate-only re-exports,
  externalized defaults and env overrides unchanged.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 7 file(s) under `src/supra/supraset/`
(adapters/d1SettingsStore.ts, client.ts, doorCatalogue.ts, index.ts, mcp/settingsTools.ts, ports/settingsStore.ts, seeds/index.ts). Seed definitions live in `src/supra/supraset/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.

## Navigation config as configuration (owner 2026-12-30)

The navigation registry `src/supra/supraexp/config/nav-config.json`
is configuration data under SupraSet discipline: one schema-validated
definition (Zod + JSON Schema, fail-closed at load) carrying
hub/product/feature/capability on every route, complete for menus,
sub-menus, tabs, sub-tabs, and deep links. Generated catalogs derive
from it; no second navigation configuration copy exists.

## SupraObs configuration port (#7665)

SupraObs resolves configuration through SupraSet discipline:
the host resolves Worker bindings/settings once and passes them
through `src/supra/supraobs/ports/configPort.ts`; observability
code reads no env directly. Alerting/destination switches keep
the run > session > user > env > file cascade owned by
`src/config/otelModes.ts`.
