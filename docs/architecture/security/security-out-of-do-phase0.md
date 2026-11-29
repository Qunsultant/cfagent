# Security out of Durable Objects — Phase 0: Inventory + D1 Schema

**Program:** #6803 — Security out of Durable Objects: zero DO dependency (DO is for agent work only).
**Issue:** #6804.
**Status:** Phase 0 deliverable. This document is the inventory and the D1 schema design. It moves no code and migrates no data — the per-family slices do that, one at a time, each browser-verified.
**Baseline:** main `b03630e61` ("docs(security): add Security Hub service catalog (#6809)", 2026-11-29). Line numbers and counts below are from that baseline; re-verify against live main before building on any single line.
**Owner directives (2026-11-29):** DO is for agent work only; all security work exists outside DO with zero DO dependency. D1 is the system of record, not DO. All security logic, APIs, services, MCPs, jobs, and data must not run in or depend on DO. All configuration (file-based or SQLite-based) must be DO-independent. Extract everything out of DO. Security Hub is an independently deployable platform; SupraHub is just one consumer. Fix the duplicates as you move out. **Zero data migration** — everything necessary must be re-creatable through UX; platform-admin and tenant-admin are part of genesis and must NOT be affected. Platform-wide: all APIs, services, MCPs, jobs, and data out of DO. Each platform has one of everything; no overlap across platforms. The program closes only when one hub consumes Security Hub with full independence.

## 1. What Phase 0 establishes

Phase 0 answers three questions, and nothing else:

1. **What security state exists, and where does it live today?** (§2 — the inventory, refreshed to this baseline from the ~70-mechanism pass of 2026-11-29.)
2. **What D1 tables hold that state after the move?** (§3 — the schema design. D1 has NO IAAA security tables today, so the schema is built here.)
3. **In what order do the state families move?** (§4 — the slice order.)

## 2. Inventory (refreshed to `b03630e61`)

The full mechanism inventory (~70 security mechanisms, 13 SecurityHub UI surfaces + ~57 backend services) is in `~/workspace/tmp-issues/security-mechanisms-inventory.md` (baseline `3e516f1ca`). This section refreshes the load-bearing counts and the store map to `b03630e61`.

### 2.1 Counts (current main)

| Fact | Value (baseline `b03630e61`) |
|---|---|
| Files under `src/security/` | **93** (was 88 at `3e516f1ca`) |
| Files under `src/` referencing the `SESSION_STORE` binding | **42** (was 41) |
| Files under `src/` referencing the `SessionStore` class (binding + type imports + config) | **109** |
| DO bindings in `wrangler.jsonc` | **14** |
| D1 tables for IAAA security state (`sessions`, `memberships`, `audit`, `bindings`, `tokens`) | **0** — none exist |
| D1 tables that exist and are security-adjacent | **2** — `agent_chain_audit`, `agent_audit_policy_actions` (audit projections/policy only) |

### 2.2 The DO dependency map

**The SECURITY extraction touches 4 DOs, not 14.** Verified by grep 2026-11-29:

| DO | Security work it carries | Disposition |
|---|---|---|
| `SessionStore` (`src/security/sessionStore.ts:167`) | ALL durable security state: sessions, memberships + per-user indexes, IAAA audit (`iaaa-audit:` keys + `iaaa_audit_events` SQLite table), bindings, aliases, access requests, grant/bootstrap/policy proposals, permission denials, service tokens, MCP API keys, broker OAuth tokens (E*TRADE, IBKR, Public) | **Removed entirely.** All state + logic to D1/Worker. |
| `OrchestratorAgent` | `SESSION_STORE` + audit + `agentAccess` | Relieved of security work; keeps only agent chat. |
| `ScheduledAgent` | `SESSION_STORE` + audit + `agentAccess` (incl. the scheduled security jobs: resource rollup, cap alerts, dashboard comparison, stale-identity cleanup, membership index repair) | Relieved of security work; jobs move to Workflows/Worker. |
| `SlackAgent` | Audit / `mas_events` writes | Relieved of security audit writes; audits through Security Hub. |

The other **9 agent DOs do NO security work** (Research, Screener, Trading, Payments, ReportAsset, Browser, Ticker, AiSearch, Sandbox — verified by grep) and move only under the separate platform-wide rule.

**Platform-wide count: 14 DOs** (2 removed — `SessionStore` + `OptionsScannerMCP` (`src/mcps/scanner/cloudflareWalletsScanner.ts:49`, extends `McpAgent`) — and 12 agents relieved of storage/processing/jobs, keeping only chat). The 5 Cloudflare Workflows are not DOs and are unaffected as a primitive (jobs run there / in the Worker).

**Workflow security at dispatch — a real gap (verified 2026-11-29):** Workflows are NOT secured at the dispatch point. `evaluateDispatchRoute` (`src/agents/routes/etradeOptionsEvaluate.ts`) checks ONLY that the binding is configured; `jobPipelineWorkflow.ts` `run()` does NOT verify caller identity on start (only checks the job has a resolvable tenant, line 111). Real enforcement is at the HTTP route layer before dispatch. Filed as **#6818** (workflow dispatch authorization — PDP check before `workflow.create()`).

### 2.3 Where security state lives today (store map)

| Store | What lives there today | What moves |
|---|---|---|
| **SessionStore DO** (`SESSION_STORE` binding) | Sessions, memberships + per-user indexes, IAAA audit (`iaaa-audit:` keys + `iaaa_audit_events` table), bindings, aliases, access requests, grant/bootstrap/policy proposals, permission denials, service tokens, MCP API keys, broker OAuth tokens (E*TRADE, IBKR, Public), session registry | **Everything** → D1 (§3). The DO is removed. |
| **DO SQLite** (`mas_events`, via `DoSqliteEventLogAdapter`) | Agent-chain audit log (`mas_events`, hash-chained) | → D1 canonical audit (§3, `iaaa_audit_events`). The Audit Vault reads `mas_events` today, not the canonical store (#5264). |
| **D1** (`AGENT_DB`) | `agent_chain_audit`, `agent_audit_policy_actions` (audit projections/policy), store-operator membership rows, report-run quota counters, credits, tenant settings/channels, commercial accounts | Stays. The IAAA security tables are ADDED here (§3). Only 1 security module reads D1 today (`storeOperatorGate.ts`); after the move, all security reads go to D1. |
| **Isolate memory** | Rate-limiter buckets, session cache, token cache, breaker state | Stays as cache only — never the system of record. A cache miss re-reads D1; a cache loss loses nothing durable. |
| **Config file / env** | `IAAA_BOOTSTRAP_ADMINS` (wrangler.jsonc), `session-limits.json`, `CHANNEL_EMAIL_PRINCIPALS`, A2A tokens, `DID_ATTESTATION_KEY`, `IAAA_AGENT_ACCESS_MODE`, `IAAA_STALE_CLEANUP_MODE`, `IAAA_MEMBERSHIP_INDEX_REPAIR_MODE` | Config stays file/env-based but must be DO-independent (it already is — no config value is read from a DO). `src/config/sessionStoreConfig.ts` reads SessionStore today and must be re-pointed at D1/file config. |
| **Cookie (client)** | Session cookie, CSRF cookie | Unchanged (client-side). |
| **Secret (Worker/GitHub secret)** | Apple .p8 / client-secret, `DID_ATTESTATION_KEY`, A2A tokens, broker client secrets | Unchanged (secrets stay in the secret store). |

**The #6803 implication, in one line:** essentially ALL durable security state is in the SessionStore DO (or DO SQLite); D1 holds only audit projections and the store-operator rows. Moving security out of DO means building the IAAA security tables in D1 and re-pointing ~42 files + the auth routes + the service-user route at D1.

### 2.4 The 10 duplicates / overlaps to fix (as part of the move)

From the ~70-mechanism inventory (verified in code). Each is fixed AS PART of the move, not as a separate program:

1. **Two audit stores / three audit surfaces** — canonical IAAA audit (SessionStore DO) vs agent-chain audit on `mas_events` (DO SQLite) vs D1 projection `agent_chain_audit`. The Audit Vault reads `mas_events`, not canonical (#5264). Consolidate to ONE audit store (D1) with ONE read path.
2. **Two audit-chain schemes** — `iaaaAudit.ts` and `auditChain.ts` are the same SHA-256 hash-chain pattern twice. One chain implementation serves both.
3. **Three credential types, three stores** — service tokens (`svc_token`), per-user MCP API keys, A2A bearer tokens. Distinct services (different callers) but one shared credential-issuance/verification shape (hash-only storage, shown-once, expiry, revocation).
4. **Two PDP/policy representations** — TypeScript policy tables (`authorization.ts`, `obligations.ts`) vs portable PolicySnapshot (`pdpPorts.ts`). One policy source (the PAP-owned snapshot); the other is its projection.
5. **Legacy store-operator gate alongside IAAA** — a second admin gate outside IAAA. Being migrated into IAAA; do not build new consumers on it.
6. **Two DID identity systems** — custom `did:agent:` label vs provider-neutral login key / `did:user:`. The DID program (#5066) unifies under real did:web/did:key.
7. **Two revocation paths** — run revocation gate (membership-based) vs lifecycle/offboard path (sessions+keys+E*TRADE). They must agree on what "revoked" means (the `revocationTargets.ts` bounds are the shared contract).
8. **Two rate limiters + a third quota** — `rateLimiter.ts` (inbound) and `outboundRateLimiter.ts` (outbound) are the same token-bucket pattern twice. One token-bucket implementation, two directions.
9. **Two audit-policy stores** — `agent_audit_policy_actions` (D1) and the obligation policy (`obligations.ts`, code). One policy source (PAP-owned snapshot) with the D1 table as its projection.
10. **Two per-user limit systems** — per-user session cap (10 sessions, DO) and per-user report-run quota (tiers, D1). Different limits, but one shared quota/limit service shape.

### 2.5 The gaps (services a layer needs that Security Hub does not yet offer)

All five now have issues (filed 2026-11-29 or earlier). They are built as part of this program, after Phase 0:

| Gap | Issue | Status |
|---|---|---|
| Workflow dispatch authorization (PDP before `workflow.create()`) | **#6818** | Filed 2026-11-29, not built |
| MCP rate limiting + TBAC | **#5047**, **#4994** | Filed, not built |
| Threat detection / containment | **#3765** | Filed, not built (slices #4974–#4986 filed) |
| Field-level encryption for security state | **#6819** | Filed 2026-11-29, not built |
| A2A per-agent throttling | **#5048** | Filed, not built |

**Verified absent (do not assume present):** real DIDs (did:web/did:key) + VC 2.0 (`did.ts` is a custom label; only HMAC attestation is real crypto); MCP rate limiting + MCP TBAC; A2A per-agent throttling; field-level encryption for security state; a security MCP referencing SessionStore (none exists — the rule covers any added later).

## 3. The D1 schema (design)

D1 (`AGENT_DB`) holds NO IAAA security tables today. The tables below are the schema Phase 0 designs; the per-family slices create them (one family at a time) and re-point that family's reads/writes at D1. Table names use the `iaaa_` prefix so the security tables are unmistakable in `AGENT_DB` and cannot collide with non-security tables. Every table is tenant-scoped where the record belongs to a tenant (`tenant_id`); the PDP enforces tenant isolation at the boundary.

**Conventions (apply to every table):** `id` is a text primary key (the existing id where one exists, e.g. a membership id, a session id — never a new synthetic id that breaks the UX re-creation path). `created_at_ms` / `updated_at_ms` are integer milliseconds. `event_json` / payload columns are TEXT (JSON) only where the record is genuinely schemaless; prefer typed columns for fields the PDP, the UI, or a query filters on. Sensitive fields are marked **(encrypted)** — they are ciphertext at rest per #6819 (field-level encryption); the encryption is designed into the schema now, not bolted on after. No table stores a plaintext secret, token, or key.

### 3.1 Sessions & identity

| Table | Columns (key fields) | Replaces (DO) |
|---|---|---|
| `iaaa_sessions` | `id` (session id, PK), `internal_user_id` (indexed), `tenant_id`, `provider_issuer`, `provider_subject`, `login` (display login), `created_at_ms`, `expires_at_ms`, `last_activity_at_ms`, `status` (`active`/`revoked`/`expired`), `revoked_at_ms`, `revoked_reason` | Session records in SessionStore DO; the session registry (`iaaaSessionRegistry.ts`); the per-user session cap read path (`sessionCap.ts`) |
| `iaaa_identity_bindings` | `issuer` + `subject` (composite PK), `internal_user_id` (indexed), `created_at_ms` | Identity bindings (`identityBinding.ts` — the (issuer, subject) → `v1:` id map) |
| `iaaa_identity_aliases` | `alias_key` (PK — the old login/alias key), `internal_user_id` (indexed), `kind` (`login`/`user`/`migrated`), `created_at_ms` | Migration aliases (`iaaaMigration.ts` — old login-keyed data resolving to the derived id) |
| `iaaa_user_login_counts` | `internal_user_id` (PK), `total_logins` (historical, cumulative, including the current session), `total_sessions` (historical, cumulative), `active_sessions` (live count — the #2840 cap of 10 bounds this), `last_login_at_ms` | **New** — #6812 (historical login count per user across sessions + session count). Login is an event; session is a state — they are different counts. |

### 3.2 Membership & tenancy

| Table | Columns (key fields) | Replaces (DO) |
|---|---|---|
| `iaaa_memberships` | `id` (PK), `internal_user_id` (indexed), `tenant_id` (indexed), `role` (`platform-admin`/`tenant-admin`), `status` (`active`/`revoked`), `granted_by`, `granted_at_ms`, `expires_at_ms`, `revoked_at_ms`, `revoked_reason` | Membership records (`iaaa-membership:<id>`) + per-user indexes (`iaaa-membership:user:<id>`). In D1 the per-user index is a secondary index on `internal_user_id`, not a separate KV key — the #6238 repair problem (index drift) disappears by construction. |
| `iaaa_genesis_markers` | `tenant_id` + `internal_user_id` (composite PK), `roles` (the roles genesis minted), `claimed_at_ms` | Per-identity genesis markers (`iaaa-bootstrap:platform-genesis:<tenant>:<user>`). **Genesis is preserved, not re-run:** these markers are the proof genesis already ran for that identity. They are carried into D1 so a move never re-mints or drops a genesis grant. Platform-admin and tenant-admin are part of genesis and must NOT be affected. |

### 3.3 Audit (canonical)

| Table | Columns (key fields) | Replaces (DO) |
|---|---|---|
| `iaaa_audit_events` | `seq` (integer PK, append-only sequence), `event_json` (TEXT — the canonical event), `prev_hash`, `event_hash` (SHA-256 hash chain), `created_at_ms`, `tenant_id` (indexed), `actor_id` (indexed), `action` (indexed) | The canonical IAAA audit store — BOTH substrates today (the `iaaa_audit_events` SQLite table inside the SessionStore DO and the `iaaa-audit:` segment keys). One table, one chain, one read path. The `mas_events` agent-chain audit is folded into this table as the single audit store (fixing duplicate #1); the Audit Vault reads this table, not `mas_events` (#5264). |

### 3.4 Proposals, requests & denials

| Table | Columns (key fields) | Replaces (DO) |
|---|---|---|
| `iaaa_access_requests` | `id` (PK), `internal_user_id` (indexed), `tenant_id`, `requested_role`, `status` (`pending`/`approved`/`denied`), `decided_by`, `decided_at_ms`, `created_at_ms` | Access requests (`iaaaAccessRequests.ts`). Requests NEVER auto-grant. |
| `iaaa_grant_proposals` | `id` (PK), `target_user_id` (indexed), `tenant_id`, `role`, `proposer_id`, `approver_id`, `status` (`pending`/`approved`/`denied`), `created_at_ms`, `decided_at_ms` | Grant proposals — the second-approver rule (`grantProposals.ts`). |
| `iaaa_bootstrap_proposals` | `id` (PK), `proposed_list_json` (TEXT), `proposer_id`, `approver_id`, `status`, `created_at_ms`, `decided_at_ms` | Bootstrap proposals (`bootstrapProposals.ts`). The bootstrap list itself stays in env; the proposal is the reviewed change. |
| `iaaa_policy_proposals` | `id` (PK), `snapshot_json` (TEXT — the PolicySnapshot), `snapshot_digest`, `proposer_id`, `approver_id`, `status`, `created_at_ms`, `decided_at_ms` | Policy proposals — the PAP editor (`policyProposals.ts`). ONE policy, ONE validation path. |
| `iaaa_permission_denials` | `internal_user_id` + `permission` (composite PK), `denied_by`, `denied_at_ms`, `reason` | Per-user permission denials (`permissionDenials.ts` / `iaaaPermissionDenialStore.ts`). A denial is durable, manageable, and readable by the PDP. |

### 3.5 Credentials & tokens

| Table | Columns (key fields) | Replaces (DO) |
|---|---|---|
| `iaaa_service_tokens` | `id` (PK), `token_hash` (SHA-256 hash only, indexed — the token itself is shown once and never stored), `tenant_id` (indexed), `service_login`, `expires_at_ms`, `status` (`active`/`revoked`), `revoked_at_ms`, `created_at_ms` | Service tokens (`serviceTokens.ts` — `svc_token`). |
| `iaaa_api_keys` | `id` (PK), `key_hash` (SHA-256 hash only, indexed), `internal_user_id` (indexed), `tenant_id`, `expires_at_ms`, `status`, `created_at_ms` | Per-user MCP API keys (`apiKeys.ts`). |
| `iaaa_broker_tokens` | `id` (PK), `internal_user_id` (indexed), `broker` (`etrade`/`ibkr`/`public`), `token_set_json` **(encrypted)**, `expires_at_ms`, `status`, `created_at_ms`, `updated_at_ms` | Broker OAuth tokens (E*TRADE `etradeOAuth.ts`, IBKR `ibkrOAuth.ts`, Public `publicOAuth.ts`). Tokens live ONLY here — never in logs. |
| `iaaa_agent_access` | `agent_id` (`agent:<kind>:<slug>`, PK), `grants_json` (TEXT — the agent's grants), `delegation_json` (TEXT — bounded delegation: budget, scope, expiry), `status`, `created_at_ms`, `updated_at_ms` | Agent authorization (`agentAccess.ts`) + delegation (`delegation.ts`). Mode `IAAA_AGENT_ACCESS_MODE` (off/audit/enforce) stays config. |

### 3.6 Quotas & limits

| Table | Columns (key fields) | Replaces (DO) |
|---|---|---|
| `iaaa_user_quotas` | `internal_user_id` + `window` (composite PK), `used`, `limit`, `window_start_ms`, `window_end_ms` | Report-run quota counters (already in D1 via the `UserRequestQuotaPort` — consolidated here) and the per-user limit shape. The per-user session cap (10) is a derived count over `iaaa_sessions`, not a counter table. |

**What is NOT a table:** the policy itself (PDP policy tables + PolicySnapshot) stays as the PAP-owned snapshot (code/config), with the D1 `agent_audit_policy_actions` table as its projection — not a second policy store. Rate-limiter buckets stay in isolate memory (cache only). The session cache and token cache stay in isolate memory (cache only). The DID program (#5066) tables are designed by that program, not here.

## 4. State families & slice order

One family at a time, each browser-verified before the next starts. The order is by dependency (a family moves only when the families it reads have moved):

1. **Sessions** (`iaaa_sessions`, `iaaa_user_login_counts`, `iaaa_identity_bindings`, `iaaa_identity_aliases`) — the most-read state (every authenticated request). Includes #6812 (login-count + session-count).
2. **Memberships** (`iaaa_memberships`, `iaaa_genesis_markers`) — the PDP reads these for every authorization decision. Genesis markers move with memberships so genesis is never affected.
3. **Audit** (`iaaa_audit_events`) — the canonical store. Moves once sessions + memberships write to D1, so audit events name D1 ids.
4. **Bindings / aliases** — if not moved with sessions, they move here (they are small and read by login).
5. **Credentials & tokens** (`iaaa_service_tokens`, `iaaa_api_keys`, `iaaa_broker_tokens`, `iaaa_agent_access`) — with field-level encryption (#6819) designed in.
6. **Proposals, requests & denials** (`iaaa_access_requests`, `iaaa_grant_proposals`, `iaaa_bootstrap_proposals`, `iaaa_policy_proposals`, `iaaa_permission_denials`).
7. **Quotas** (`iaaa_user_quotas`) — consolidation of the counters already in D1.
8. **The gaps** (#6818 workflow dispatch authorization, #5047/#4994 MCP rate limiting + TBAC, #3765 threat detection/containment, #6819 field-level encryption, #5048 A2A per-agent throttling) — built as part of the program, in dependency order after the families they need.

**Security Hub platform slice (#6808)** runs alongside: the security folder consolidation + the independently deployable Worker + D1. A family is "done" only when its code lives in the Security Hub platform (not in the main app) AND its state lives in D1 AND SupraHub consumes it over the Security Hub API.

## 5. Migration approach (zero data migration)

**No data is migrated from DO to D1.** This is an owner directive, not a default. The approach for each family:

- **Re-create through UX.** Everything necessary is re-creatable through the SecurityHub / IAAA Admin UX: memberships via the grant form, service tokens via "Create token", MCP/API keys via "Create key", broker tokens via the OAuth connect flow. The UX for each of the 12 services is the re-creation path (the service catalog documents it).
- **Genesis is NOT affected.** Platform-admin and tenant-admin are part of genesis. The `iaaa_genesis_markers` table (§3.2) carries the genesis proof into D1, and the bootstrap list (`IAAA_BOOTSTRAP_ADMINS`) is unchanged. On first login after a family's move, genesis re-provisions the listed identities exactly as it does today — no grant is lost, no grant is double-minted (the atomic `putIfAbsent` claim is preserved).
- **Sessions are transient.** Users sign in again; no session rows are carried over.
- **Audit history is NOT carried over by default.** The canonical audit history in the DO is retained in place (the DO is removed only after its families have moved and the retention decision is recorded). If the owner later decides the audit history must be preserved, that is a named, separate decision — not a silent migration.
- **Bindings / aliases / requests / proposals / denials are re-creatable.** A binding is re-created on next login; an alias is re-created by the login-time migration; a request/proposal/denial is re-created through the UX.
- **Tokens are re-issued, not migrated.** Service tokens and API keys are re-created through the UX (shown once, hash-only). Broker tokens are re-authorized through the OAuth flow (E*TRADE re-authorization is already an owner step).

## 6. What Phase 0 does not do

- **No code moves.** No module is re-pointed at D1 here; the per-family slices do that.
- **No D1 tables are created here.** The schema in §3 is the design; the per-family slices create the tables (Drizzle schema + migration) as they move each family.
- **No data migration.** See §5.
- **No Security Hub deployment.** The independently deployable platform is #6808, built alongside the family slices.
- **No UX changes.** The UX for each service already exists (or is being built per the service catalog); Phase 0 does not change it.
- **No duplicate fixes.** The 10 duplicates (§2.4) are fixed AS PART of each family's move, not here.

## 7. Verification (how Phase 0 is proven)

- The inventory counts (§2.1) are re-verified against live main before any family slice starts (a count that drifts means the inventory is stale).
- Each family slice names the DO state it replaces (§3 table), the D1 table it creates, and the UX re-creation path (§5) — and is browser-verified before the next family starts.
- The program closes only when one hub consumes Security Hub over its API with full independence (no shared DO, no shared data/tables, no shared config, no direct code import) — the close condition from #6803.

## Agent

#CISO-bhdm
