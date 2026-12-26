---
type: plans
hub: sechub
owner: CISO-bhdm
status: active
version: 1.0.0
date: 2026-12-20
standards: [TOGAF-10]
links:
  master-entry: ../index.md
  architecture: ../architecture/domains/security/sechub-architecture.md
  design: ../architecture/solution/sechub-solution.md
  hub: ../supra/hubs/sechub.md
  adr: ../architecture/adr/security/
issue: "#8003"
---

# SecHub — Plans

This is the plans document for SecHub, the security and trust hub of
SupraHub. It was created first in the hub-document sequence (plans →
architecture → design), lists the documents to be created, and carries the
complete census of the security documentation it consolidates. Architecture
and design are separate documents: [sechub-architecture.md](../architecture/domains/security/sechub-architecture.md)
states what exists, its boundaries, ownership, and principles;
[sechub-design.md](../architecture/solution/sechub-solution.md) states how it is
realized. Capability documents (`docs/supra/suprasec.md`, `supraaud.md`,
`suprawho.md`, `supraivv.md`, and the hub document `docs/supra/hubs/sechub.md`)
are linked, never absorbed.

## 1. Goal — problem, solutions, recommendation

### Problem

Business terms: security knowledge for the platform was spread across 69
documents in `docs/architecture/domains/security/` plus 2 plan documents in
`docs/plans/`, written at different times against different states of the
system. Several described a deployment and a storage mechanism that no
longer exist (a Durable-Object SessionStore, an independently running
SecHub), so a reader could not tell what is true today, who owns what, or
which document to update when something changes. A rule or fact stated in
many places drifts in all but one of them.

Technical terms: there was no single hub-level plans/architecture/solution
set for SecHub, no census classifying every security document, no
source → target mapping proving nothing was dropped, and no mechanical
rule for which documents a PR must update. Consolidated sources were not
archived path-mirrored, records/measurements/other-lane documents sat in
the architecture folder as if they were architecture, and decision records
sat outside `docs/architecture/adr/security/`.

### Solutions considered

1. **Leave the folder as-is and add an index.** Rejected: an index over
   stale, overlapping documents preserves every contradiction; the next
   reader still cannot tell current truth from history. A bridge, not a
   permanent solution.
2. **Delete superseded documents.** Rejected: deletion destroys the
   evidence trail (decisions, RCAs, measurements) and violates the
   deprecation lifecycle — extract ownership, prove zero callers,
   deprecate, archive path-mirrored; never simply delete.
3. **Consolidate into the three hub documents, archive sources
   path-mirrored, re-home non-architecture documents, and index once**
   (this plan). Architecture content from 16 sources into
   `sechub-architecture.md`; design content from 19 sources into
   `sechub-design.md`; the 2 prior plan sources into this document's
   lineage; records, measurements, and other-lane documents into
   `docs/architecture/domains/security/todo/` subfolders; the RCA into the
   archive (evidence belongs on its issue); the decision record into
   `docs/architecture/adr/security/`. Every source is itemized below with
   its target, so completeness is checkable, not asserted.

### Recommendation

Adopt solution 3, permanently and platform-wide: every hub gets exactly
three hub-level documents — `docs/plans/<hub>-plans.md`,
`docs/architecture/<domain>/<hub>-architecture.md`,
`docs/architecture/solution/<hub>-design.md` — created plans-first, with a
census, itemized source → target mapping, path-mirrored archive of
consolidated sources, a reference sweep proving zero stale pointers, and
one index entry from `docs/index.md`. SecHub is the first instance; the
template and process live in `docs/documentation/` and the rules in
`docs/agents/document-index.md`.

- **Specialization:** SecHub's security truth — identity, sessions,
  membership, authorization, audit, secrets, quotas — becomes one
  architecture and one design document, corrected to current truth
  (§2), with every consolidated section citing its archived source.
- **Generalization:** the same mechanism (plans-first, census,
  consolidation, archive, sweep, index, PR update matrix) applies to
  every hub and lane, so an improvement to the documentation mechanism
  propagates to all consumers without changing any of them. Build once,
  consume uniformly; no bridges, no fallbacks, no temporary solutions.

Conformance: `docs/supra/` (SupraHub as platform boundary, SecHub as a
composable sub-platform consumed through doors, one owner per table),
the deprecation lifecycle (archive path-mirrored, never delete), and
documentation promotion (documents merge with the code PR, same day; no
local-only documents).

## 2. Current truth (binding on all three documents)

These facts override any contrary statement in a consolidated source.
Where a source and this section disagree, this section — and the
architecture/solution documents written from it — is correct, and the
source is retained in the archive as history.

1. **SecHub is not deployed.** It was built before its consumption
   boundary (no per-request verdict door; consumers still imported
   SupraSec / read `agentdb`; standalone deployment would split sign-ins
   from platform checks). It is profile-gated off (#7914): a plain
   Docker Compose stack runs SupraHub + ollama. SupraHub is the only
   running hub. SecHub is wanted in future, configurable.
2. **No SecHub extraction or extraction work until the owner authorizes
   it**, and its issues are fixed inside SupraHub first: "We don't need
   to create SecHub first and then fix these issues." Ask the owner how
   a hub will be built before building it. A configuration-change request
   is never expanded into design work or approval questions.
3. **Fix SupraHub first.** Consumption, table ownership, and one
   platform context are proven inside the one running SupraHub before
   any authorized hub extraction.
4. **One owner per table; no projections** (#7911). The same information
   never lives in multiple places. Non-owners reach data through doors
   only. All 36 SecHub tables were shared copies of SupraHub tables;
   duplicated copies are not an end state. Multiple hub schemas must be
   built the same way.
5. **SessionStore Durable Object is removed** (PR #7705, 2026-12-13) and
   its deprecated files archived. SupraSec is deterministic only: no
   agent classes, no Durable Objects, no SessionStore, no chat/turn
   logic. Deterministic work never runs in a Durable Object. State lives
   in D1 behind ports/adapters (Drizzle is the schema truth;
   drizzle-kit generate only; no hand-written migrations; no runtime
   DDL; no DO-to-D1 data migration was performed).
6. **Registry and doors:** 72 routes = 70 operations + 2 deprecated
   aliases (registry #7881; exit #6165). API and MCP names carry the
   exact same operation string after the door prefix:
   `api_sec_<operation>` / `mcp_sec_<operation>` (underscores, slug
   `sec`). Consumers bind by immutable `operationId` through the
   generated typed client/catalogue, never by literal path or tool name,
   so renaming either surface affects no consumer. No aliases,
   intermediaries, or command layer in the end state; MCP never wraps
   HTTP — both doors sit over shared services with one field-level zod
   schema per operation.
7. **One platform context.** Not platform/execution/environment
   contexts: overlaps and duplicates dissolve into one context everyone
   uses (`ExecutionContext` / `resolvePlatformContext`, resolved once,
   carried). Domain bundles stay with their domain (e.g.
   JobStepContext is SupraFlo's). Known adoption gaps are recorded in
   the architecture document, not hidden.
8. **#7924 is file-only.** Five settings operations documented in Scalar
   returned 404 at runtime (`registerV2SupraSecRoutes` mounted only on
   the OpenAPI app, never in platformApp dispatch) and the MCP Explorer
   catalogue payload was invalid. The owner chose file-only
   (2026-12-17): defect filed under SupraSec #7666, no build. Documented
   is not working; doors are claimed only from runtime evidence.
9. **#7925 is design only.** API paths inherited legacy verb-terminal
   forms (72 routes, 1 parameterized) and path/operation names derive
   separately with exceptions. Owner direction: one spec-based registry
   (typed resource/action/method/access + zod payloads, and beyond
   payload: errors, auth scope, pagination, idempotency,
   versioning/deprecation, examples/content-types, audit/rate-limit/
   quota, MCP annotations/outputSchema/structuredContent) generating
   path, operation, OpenAPI, MCP tool, client, and catalogue — standards
   OpenAPI 3.1, MCP 2025-11-25, Google AIP, RFC 9110. No build is
   authorized by this plan.
10. **Discuss after each PR.** After a PR merges, pause and discuss with
    the owner before starting the next slice — for #6803 and all work.
    Verify live state before reporting; merged is not live (Cloudflare
    Deploy paused, PR #7432; deployment framing is Docker Compose +
    Miniflare, #7433).
11. **Never either/or — always configurable.** Both paths stay behind a
    config switch, default fail-closed; a caller never disables its own
    enforcement. Cloud-native but cloud-agnostic: layered adapters, no
    direct Cloudflare infrastructure in application code.
12. **Agents are thin think wrappers** delegating to deterministic
    APIs/MCPs, owning no data, logic, config, or doors. Every security
    operation must be drivable by a future thin SecAgent (#7721, medium
    priority, not built) over MCP with no code change.

## 3. Documents to create

| Document | Home | Status | Tracking issue |
|---|---|---|---|
| `sechub-plans.md` (this file) | `docs/plans/` | active | #8003 |
| `sechub-architecture.md` | `docs/architecture/domains/security/` | created with this plan | #8003 |
| `sechub-design.md` | `docs/architecture/solution/` | created with this plan | #8003 |
| Capability chapters (SupraSec, SupraAud, SupraWho, SupraIVV) | Inside architecture + design; capability documents linked, not absorbed | created with this plan | #8003 |
| ADRs | `docs/architecture/adr/security/` (never flat) | `iaaa-decisions-1757.md` re-homed; further extraction per §6 | #8003 |

## 4. Census and itemized source → target mapping

The security folder held **69 documents**. The arithmetic is exact and
checkable against the tables below:

**69 = 35 consolidated + 32 to todo + 1 RCA archived + 1 decision to ADR**

- 35 consolidated = 16 architecture sources (§4.1) + 19 design sources
  (§4.2), each archived path-mirrored under
  `archive/docs/architecture/domains/security/` after consolidation.
- 32 to todo = 14 records + 3 measurements + 15 other-lane (§4.4).
- 1 RCA archived (§4.5); 1 decision record to ADR (§4.6).
- Additionally, the 2 prior plan sources in `docs/plans/` (§4.3) are
  consolidated into this document's lineage and archived path-mirrored
  under `archive/docs/plans/`. They are outside the 69-document security
  census and are listed separately so the count stays honest.

Nothing is deleted. "Archived" means moved to the path-mirrored location
under repo-root `archive/` in the same PR, after consolidation, with a
reference sweep proving zero stale pointers.

### 4.1 Architecture sources (16) → `sechub-architecture.md`, then archive

| # | Source (`docs/architecture/domains/security/`) | Target |
|---|---|---|
| 1 | `design.md` | Consolidated → `sechub-architecture.md` §1–§2 (folder map superseded by hub documents); archived → `archive/docs/architecture/domains/security/design.md` |
| 2 | `zero-trust.md` | Consolidated → `sechub-architecture.md` §3, §10; archived → `archive/docs/architecture/domains/security/zero-trust.md` |
| 3 | `authn.md` | Consolidated → `sechub-architecture.md` §7.1; archived → `archive/docs/architecture/domains/security/authn.md` |
| 4 | `authz.md` | Consolidated → `sechub-architecture.md` §7.2; archived → `archive/docs/architecture/domains/security/authz.md` |
| 5 | `identity-lifecycle.md` | Consolidated → `sechub-architecture.md` §7.3; archived → `archive/docs/architecture/domains/security/identity-lifecycle.md` |
| 6 | `iaaa-pdp-architecture-1755.md` | Consolidated → `sechub-architecture.md` §7.2, §11; archived → `archive/docs/architecture/domains/security/iaaa-pdp-architecture-1755.md` |
| 7 | `security-hub-service-catalog.md` | Consolidated → `sechub-architecture.md` §4, §6; archived → `archive/docs/architecture/domains/security/security-hub-service-catalog.md` |
| 8 | `api-security.md` | Consolidated → `sechub-architecture.md` §7.4; archived → `archive/docs/architecture/domains/security/api-security.md` |
| 9 | `mcp-security.md` | Consolidated → `sechub-architecture.md` §7.5; archived → `archive/docs/architecture/domains/security/mcp-security.md` |
| 10 | `workflow-security.md` | Consolidated → `sechub-architecture.md` §7.6; archived → `archive/docs/architecture/domains/security/workflow-security.md` |
| 11 | `security-analysis.md` | Consolidated → `sechub-architecture.md` §10, §12; archived → `archive/docs/architecture/domains/security/security-analysis.md` |
| 12 | `security-workflow.md` | Consolidated → `sechub-architecture.md` §7.7; archived → `archive/docs/architecture/domains/security/security-workflow.md` |
| 13 | `audit-canonical-store-5084.md` | Consolidated → `sechub-architecture.md` §5, §7.8; archived → `archive/docs/architecture/domains/security/audit-canonical-store-5084.md` |
| 14 | `secrets-inventory-and-rotation-policy.md` | Consolidated → `sechub-architecture.md` §7.9; archived → `archive/docs/architecture/domains/security/secrets-inventory-and-rotation-policy.md` |
| 15 | `soc2-controls-1774.md` | Consolidated → `sechub-architecture.md` §10.3; archived → `archive/docs/architecture/domains/security/soc2-controls-1774.md` |
| 16 | `vendor-risk-1774.md` | Consolidated → `sechub-architecture.md` §10.4; archived → `archive/docs/architecture/domains/security/vendor-risk-1774.md` |

### 4.2 Design sources (19) → `sechub-design.md`, then archive

| # | Source (`docs/architecture/domains/security/`) | Target |
|---|---|---|
| 1 | `agent-access-2171.md` | Consolidated → `sechub-design.md` §3.1; archived → `archive/docs/architecture/domains/security/agent-access-2171.md` |
| 2 | `apple-login-2686.md` | Consolidated → `sechub-design.md` §3.2; archived → `archive/docs/architecture/domains/security/apple-login-2686.md` |
| 3 | `iaaa-admin-bootstrap-genesis.md` | Consolidated → `sechub-design.md` §3.3; archived → `archive/docs/architecture/domains/security/iaaa-admin-bootstrap-genesis.md` |
| 4 | `iaaa-admin-ui.md` | Consolidated → `sechub-design.md` §3.4; archived → `archive/docs/architecture/domains/security/iaaa-admin-ui.md` |
| 5 | `iaaa-github-end-to-end-defaults.md` | Consolidated → `sechub-design.md` §3.5; archived → `archive/docs/architecture/domains/security/iaaa-github-end-to-end-defaults.md` |
| 6 | `iaaa-google-defaults.md` | Consolidated → `sechub-design.md` §3.6; archived → `archive/docs/architecture/domains/security/iaaa-google-defaults.md` |
| 7 | `iaaa-lifecycle-wiring-1758.md` | Consolidated → `sechub-design.md` §3.7; archived → `archive/docs/architecture/domains/security/iaaa-lifecycle-wiring-1758.md` |
| 8 | `iaaa-login-key-cutover-1759.md` | Consolidated → `sechub-design.md` §3.8; archived → `archive/docs/architecture/domains/security/iaaa-login-key-cutover-1759.md` |
| 9 | `iaaa-provider-onboarding.md` | Consolidated → `sechub-design.md` §3.9; archived → `archive/docs/architecture/domains/security/iaaa-provider-onboarding.md` |
| 10 | `logged-in-users-2836.md` | Consolidated → `sechub-design.md` §3.10; archived → `archive/docs/architecture/domains/security/logged-in-users-2836.md` |
| 11 | `policy-proposals-2838.md` | Consolidated → `sechub-design.md` §3.11; archived → `archive/docs/architecture/domains/security/policy-proposals-2838.md` |
| 12 | `role-grants-2688.md` | Consolidated → `sechub-design.md` §3.12; archived → `archive/docs/architecture/domains/security/role-grants-2688.md` |
| 13 | `service-tokens-2681.md` | Consolidated → `sechub-design.md` §3.13; archived → `archive/docs/architecture/domains/security/service-tokens-2681.md` |
| 14 | `session-values-3113.md` | Consolidated → `sechub-design.md` §3.14; archived → `archive/docs/architecture/domains/security/session-values-3113.md` |
| 15 | `sessions-runs-quota-2840.md` | Consolidated → `sechub-design.md` §3.15; archived → `archive/docs/architecture/domains/security/sessions-runs-quota-2840.md` |
| 16 | `step-up-windows-3102.md` | Consolidated → `sechub-design.md` §3.16; archived → `archive/docs/architecture/domains/security/step-up-windows-3102.md` |
| 17 | `user-request-quota-2842.md` | Consolidated → `sechub-design.md` §3.17; archived → `archive/docs/architecture/domains/security/user-request-quota-2842.md` |
| 18 | `etrade.md` | Consolidated → `sechub-design.md` §3.18; archived → `archive/docs/architecture/domains/security/etrade.md` |
| 19 | `email-communications.md` | Consolidated → `sechub-design.md` §3.19; archived → `archive/docs/architecture/domains/security/email-communications.md` |

### 4.3 Plans sources (2) → this document, then archive

| # | Source (`docs/plans/`) | Target |
|---|---|---|
| 1 | `IAAA-945-spec.md` | Consolidated → this plan §2, §5 (IAAA #945 lineage); archived → `archive/docs/plans/IAAA-945-spec.md` |
| 2 | `rsi-infosec-plan-2026-10-20.md` | Consolidated → this plan §5 (RSI infosec lineage); archived → `archive/docs/plans/rsi-infosec-plan-2026-10-20.md` |

### 4.4 To todo (32) — records, measurements, other-lane

Non-consolidated documents are not architecture and do not stay in the
architecture folder. They move, unabsorbed, to
`docs/architecture/domains/security/todo/` subfolders, each with a named
successor: consolidation into the hub documents, re-homing to the owning
lane, or closure on its issue. A todo document older than its review
cadence is a governance failure, named in daily governance.

**Records (14) → `docs/architecture/domains/security/todo/records/`**

| # | Source | Target |
|---|---|---|
| 1 | `assessment/assessment-01.md` | `todo/records/assessment-01.md` |
| 2 | `assessment-02.md` | `todo/records/assessment-02.md` |
| 3 | `audit-store-bounded-backend-1760.md` | `todo/records/audit-store-bounded-backend-1760.md` |
| 4 | `bootstrap-review-3077.md` | `todo/records/bootstrap-review-3077.md` |
| 5 | `emergency-authority-register.md` | `todo/records/emergency-authority-register.md` (merged as DRAFT, not in force, #1568; owner decisions D1–D13 pending) |
| 6 | `gate-coverage-inventory-1754.md` | `todo/records/gate-coverage-inventory-1754.md` |
| 7 | `iaaa-945-assurance-review.md` | `todo/records/iaaa-945-assurance-review.md` |
| 8 | `rsi-governance-1774.md` | `todo/records/rsi-governance-1774.md` |
| 9 | `rsi-infosec-764-p0-verification.md` | `todo/records/rsi-infosec-764-p0-verification.md` |
| 10 | `rsi-infosec-764-paired-offerings-verification.md` | `todo/records/rsi-infosec-764-paired-offerings-verification.md` |
| 11 | `rsi-infosec-764-retention-verification.md` | `todo/records/rsi-infosec-764-retention-verification.md` |
| 12 | `security-out-of-do-phase0.md` | `todo/records/security-out-of-do-phase0.md` |
| 13 | `tenancy-isolation-audit-1761.md` | `todo/records/tenancy-isolation-audit-1761.md` |
| 14 | `tool-attribution-audit-1763.md` | `todo/records/tool-attribution-audit-1763.md` |

**Measurements (3) → `docs/architecture/domains/security/todo/measurements/`**

| # | Source | Target |
|---|---|---|
| 1 | `sessionstore-resource-measurement-1819.md` | `todo/measurements/sessionstore-resource-measurement-1819.md` |
| 2 | `sessionstore-resource-process-1819.md` | `todo/measurements/sessionstore-resource-process-1819.md` |
| 3 | `sessionstore-resource-rollup-alert-1819.md` | `todo/measurements/sessionstore-resource-rollup-alert-1819.md` |

**Other-lane (15) → `docs/architecture/domains/security/todo/other-lane/`**
(owned by other lanes; SecHub does not absorb them — each is re-homed to
its owning lane or closed on its issue)

| # | Source | Target |
|---|---|---|
| 1 | `async-job-staleness-sweep-3784.md` | `todo/other-lane/async-job-staleness-sweep-3784.md` |
| 2 | `deep-link-return-3015.md` | `todo/other-lane/deep-link-return-3015.md` |
| 3 | `deploy-vectorize-containers-3789.md` | `todo/other-lane/deploy-vectorize-containers-3789.md` |
| 4 | `index-list-snapshots-1980.md` | `todo/other-lane/index-list-snapshots-1980.md` |
| 5 | `index-membership-universe-2962.md` | `todo/other-lane/index-membership-universe-2962.md` |
| 6 | `job-execution-telemetry-3811.md` | `todo/other-lane/job-execution-telemetry-3811.md` |
| 7 | `model-prompt-registry.md` | `todo/other-lane/model-prompt-registry.md` |
| 8 | `per-user-email-destination-488.md` | `todo/other-lane/per-user-email-destination-488.md` |
| 9 | `schedule-systems-488.md` | `todo/other-lane/schedule-systems-488.md` |
| 10 | `schedule-watchdog-3788.md` | `todo/other-lane/schedule-watchdog-3788.md` |
| 11 | `scheduled-job-outcomes-2037.md` | `todo/other-lane/scheduled-job-outcomes-2037.md` |
| 12 | `screener-chain-stuck-repair-3787.md` | `todo/other-lane/screener-chain-stuck-repair-3787.md` |
| 13 | `screener-event-bus-loss-window-1770.md` | `todo/other-lane/screener-event-bus-loss-window-1770.md` |
| 14 | `unenabled-orchestrations-1771.md` | `todo/other-lane/unenabled-orchestrations-1771.md` |
| 15 | `workflow-runs-provenance-3810.md` | `todo/other-lane/workflow-runs-provenance-3810.md` |

### 4.5 RCA (1) → archive

| # | Source | Target |
|---|---|---|
| 1 | `do-rows-read-rca-2280.md` | Archived → `archive/docs/architecture/domains/security/do-rows-read-rca-2280.md`; RCA evidence belongs on its issue (#2280), linked from there — verification evidence lives on the issue, not in architecture |

### 4.6 Decision record (1) → ADR

| # | Source | Target |
|---|---|---|
| 1 | `iaaa-decisions-1757.md` | `docs/architecture/adr/security/iaaa-decisions-1757.md` (per-domain ADR home, never flat; indexed from `docs/architecture/adr/index.md`) |

### 4.7 Capability documents — linked, not absorbed

| Capability | Owner | Capability document | Chapter status |
|---|---|---|---|
| SupraSec | CISO-bhdm | `docs/supra/suprasec.md` | Architecture §4, §7; design §3 |
| SupraAud | CISO-bhdm (SecHub) | `docs/supra/supraaud.md` | Architecture §7.8; design §3.20 |
| SupraWho | CISO-bhdm (SecHub, owner-ratified 2026-12-15) | `docs/supra/suprawho.md` | Architecture §7.10; design §3.21 |
| SupraIVV | CISO-bhdm (SecHub, #7770) | `docs/supra/supraivv.md` | Architecture §7.11; design §3.22 |
| SecHub (hub) | CISO-bhdm | `docs/supra/hubs/sechub.md` | Linked from all three hub documents |

No capability document is absorbed into the hub documents, and no hub
document duplicates capability detail. One fact, one home.

## 5. Consolidation plan and lineage

Sequence: census → plans first (this document) → architecture →
design → archive consolidated sources path-mirrored → re-home todo/RCA/
ADR documents → reference sweep (zero stale pointers, proof in the PR) →
index once from `docs/index.md`. Documents ride in the code PR as
committed files; no separate documentation PRs, no local-only documents,
promotion to GitHub the same day. After the PR merges, discuss with the
owner before the next slice (§2.10).

Lineage carried from the archived plan sources, stated once here so the
archive is history rather than a second source of truth:

- **IAAA #945** (`archive/docs/plans/IAAA-945-spec.md`): identity,
  federated login/sessions/step-up, membership, RBAC+FGA default-deny,
  bounded delegation, audit, lifecycle/revocation. Store all IDP
  attributes at sign-in, access-controlled (#5160). Agent work is
  session-gated under the acting admin; proposer ≠ approver. #4994:
  subscription → roles, RBAC completeness, TBAC (only paid-for
  services). Settled values live in the design document (§3.14–§3.17);
  decisions live in `docs/architecture/adr/security/`.
- **RSI infosec plan** (`archive/docs/plans/rsi-infosec-plan-2026-10-20.md`):
  the resilience loop — threat/weakness → evidence → root cause →
  candidate → isolated testing/evaluation → approval → adoption →
  outcome — measured on exposure reduced and recurrence prevented;
  closure without verified remediation does not count.
- **#6803 security-out-of-DO / SupraSec** (tracked #7666): SessionStore
  DO removed and deprecated files archived (PR #7705); existing-only
  transformation, nothing new added; core move #7752, doors #7856,
  naming #7863, registry #7881, standalone SecHub #7910 merged then
  profile-gated off #7914 (§2.1). Remaining: #7380/#7381 §15 + close
  (owner approval), #7173 quotas verification/§15/close; then
  #7082/#7083. #6164 is already built (#6188) — only the owner's four
  live checks and approved close remain; onboarding #7289 is paused
  until #6164 is verified/closed.
- **Composable Platform Program #7665:** SupraHub as a composable suite
  of independently deployable/ownable sub-platforms consumed through
  doors; 32 capability programs; daily governance in weekly-availability
  rotation; failures named, root-caused, and mechanism-fixed the same
  day. Duty tasks create tasks only, no build.

## 6. Open decisions

Each decision, when taken, becomes an ADR in
`docs/architecture/adr/security/` and is indexed from
`docs/architecture/adr/index.md`. None is decided by this plan.

| Decision | State |
|---|---|
| SecHub extraction authorization and hub build design (ownership, consumers, doors, test/deploy subset) | Owner decision; no extraction until authorized (§2.2) |
| Table ownership completion — one owner per table, doors only, no projections (#7911) | In progress inside SupraHub |
| #7924 runtime door defect (five documented operations 404; MCP catalogue invalid) | File-only by owner direction; no build |
| #7925 spec-based registry (path/operation/OpenAPI/MCP/client/catalogue from one spec) | Design only; CTO grammar/SupraVia landed #7939, beyond-payload items remain design |
| IdP evaluation (#7722: authentication only behind ports/adapters; Zitadel leads) and Zitadel integration (#7736) | #7736 explicitly no work yet; only after SupraHub-first fixes and authorized extraction |
| Emergency-Authority Register D1–D13 (#1568) | Merged as DRAFT, not in force; owner decisions pending |
| Detection/response (#3765) | Genuine open gap; no system in code |
| Rate limiting program shape (MCP #5047, A2A per-agent #5048, per-user adaptive #5051) | Filed under #2837; no single program yet |
| Agent DID (#5066: did:web persistent / did:key ephemeral) | Custom `did:agent:openaimp:*` label is an overclaim today; implement, never delete the mention |
| Audit retention / tamper response; consequential-action blocking set | Carried; owner decision |

## 7. Risks and dependencies

| Risk / dependency | Mitigation in this plan |
|---|---|
| Consolidated document drifts from code (documented ≠ working, §2.8) | Runtime-pin every route; claim doors only from live runs (Scalar/MCP Explorer in the owner's Chrome); docs updated in the same PR as code, per the PR update matrix in `docs/agents/document-index.md` |
| Stale pointers after archive/move | Reference sweep with zero-stale-pointer proof in the PR; move lists categorized full source → target (§4) |
| SecHub re-extraction before consumption boundary exists | §2.1–§2.3 are binding; extraction starts only from owner authorization of a seen design |
| Duplicated tables / projections reappear | One owner per table, doors only (#7911); census/pin enforcement named as mechanism, not just rule |
| Deep imports bypass doors (rule written, bypassed in places) | Barrel/`@supra/*` only; census ratchet and lint coverage tracked as mechanism gaps in the architecture document |
| Other-lane todo documents orphaned | Named successor per document (§4.4); daily governance names unpromoted/orphaned documents |
| Quota/stop directions | Standing tasks pause and verify disabled; nothing resumes until the owner says resume |

## 8. PR documentation rule (summary)

Which documents must be created/updated with each and every PR if things
change is defined in `docs/agents/document-index.md` (PR update matrix)
and `docs/documentation/process.md`; templates live in
`docs/documentation/templates/`. Minimum per PR (update, or state
no-change): capability document, SupraWay + catalogue, design/ADR,
architecture, hub, changelog, process. This plan does not duplicate that
matrix — one fact, one home.

---

*SecHub plans — created first, census-complete: 69 = 35 + 32 + 1 + 1, plus
2 plan sources. Issue #8003. #CISO-bhdm*
