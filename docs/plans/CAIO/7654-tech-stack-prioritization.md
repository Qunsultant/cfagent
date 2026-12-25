<!--
DRAFT — standalone, prepared 2026-12-15 for docs/plans/CAIO/ (one file per programme,
dated entries, open decisions marked). Not yet landed; no repository files were changed
to produce this draft. Final file name to follow the docs/plans/CAIO/ convention
(e.g. <issue>-tech-stack-prioritization-decisions.md) in the landing PR.
-->

# Tech-stack prioritization — CAIO programme decisions

**Date:** 2026-12-15
**Owner lane:** CAIO-quns (RSIHub: SupraRSI, SupraSyn)
**Governs:** the hub/capability decision table in `docs/architecture/foundations/technology/tech-stack.md` (Priority column links here); execution order carried by the capability programme issues — SupraRSI #7698, SupraSyn #7687.
**Nature:** prioritization, not productization. This file sequences and prioritizes; it does not define product scope. Per-capability detail lives in `docs/supra/<capability>.md`, linking back to the master table — no duplication.

## Decision status legend

- **Owner-decided (2026-12-15)** — settled; build to it.
- **Recommended — not owner-selected** — assistant recommendation awaiting an owner decision. Nothing in this file treats a recommendation as a selection.
- **Used** — current code reality, stated so sequencing starts from truth.

## Settled inputs (owner-decided, 2026-12-15)

1. **Multi-cloud boundary.** SupraHub is a multi-cloud platform; choices must support a multi-cloud model. One portable Supra port per capability with proven adapters; Cloudflare is one deployment target, never the design. (Supersedes the earlier Cloudflare-first sandbox recommendation.)
2. **Table schema.** For every capability, every alternative considered: hub, capability, stack class (agentic/deterministic/shared), technology, decision (select/used/evaluate/adapter/reject), why select, why reject, value, port/adapter, priority. Duplicates are alternatives to evaluate — one installed per capability.
3. **SupraSyn:** OpenHands is the primary coding agent (unattended sandboxed repository/PR work; on-demand code generation where no existing solution exists, in a sandbox container). OpenCode (interactive coding) and Goose (general MCP automation) are evaluated alternatives, **not parallel installs**.
4. **SupraBox:** Docker Sandboxes is the primary sandbox; Daytona is the adapter/alternative (managed scale, GPU, Windows/macOS, snapshots/forks).
5. **Playwright is Used** (`@playwright/test` / `test:e2e`), mapped to SupraAud/testing + SupraRSI browser tooling — corrected from "Proposed".
6. **Documentation shape:** master decision table in `docs/architecture/foundations/technology/tech-stack.md`; prioritization/sequence/open decisions here in `docs/plans/CAIO/`; per-capability detail in `docs/supra/<capability>.md` linking back. Documentation rides code PRs — **no separate documentation PR** for this table.

## Sequence

### P0 — Gate: #7654 merges first

Nothing in this programme starts ahead of #7654 (fix/test all jobs, provider all stages, single PR, done only when everything is implemented and proven). Rationale: the proof slice below depends on jobs, seeding, and stage records actually working end-to-end; building the agentic stack on an unproven job substrate would repeat merged-but-not-delivered. #7654 is not merged or done as of this writing — verify live state before acting on this file.

### P0/P1 — The decision table rides the #7654 PR

The tech-stack decision table (hub/capability mapping extending `docs/architecture/foundations/technology/tech-stack.md`) lands **in the same PR as the #7654 feed-fix merge**, together with this prioritization file. No separate documentation PR (owner direction, 2026-12-15). Hub values resolved against `docs/supra/suprahub.md`; port names are descriptive Supra ports bound through SupraReg.

> Superseded recommendation: an earlier assistant recommendation sequenced the decision-table PR first, ahead of other work. The owner sequence above (#7654 first, table riding its PR) replaces it.

### P1 — Proof slice: OpenHands + Docker Sandboxes + LiteLLM + Phoenix

One vertical slice proving SupraBox, SupraSyn, SupraLin, and SupraAud together, on a real production issue:

```
detect (Phoenix traces/evals)
  → SupraRSI triage / RCA
  → Docker Sandbox (SupraBox primary adapter)
  → OpenHands fix (SupraSyn), models via LiteLLM behind the LLM gateway port
  → tests / evals (Playwright where a browser surface is involved)
  → PR for human / queue merge
  → deploy → verify at the production surface (expected vs actual)
```

Rules for the slice:

- **No autonomous production merge or deploy.** OpenHands opens the PR; merge goes through the normal human/queue path; verification happens after deploy at the real surface.
- **Ports, not wiring.** Sandbox through the SupraBox port, models through the existing LLM gateway port (LiteLLM as its adapter), traces through the SupraLin trace port (OTLP + OpenInference conventions into Phoenix). If an adapter is later replaced, the slice's semantics do not change.
- **Proof is persisted evidence**, not banners: trace visible in Phoenix for the run, sandbox execution record, PR opened from the sandbox work, test/eval results attached, post-deploy expected-vs-actual counts. Delete-and-rerun where data persistence is claimed.
- **Exit criteria:** one real issue carried detect → PR → merge → deploy → verified, with every hop evidenced; failures classified (change-induced / baseline / flaky / infra) with RCA, not parked. Only then is the slice "proven" and P2 unblocked.
- OpenHands is the only candidate of those considered able to run this loop (evaluate a production issue, reproduce, edit, test, open PR) — that is why it, and not an interactive assistant, anchors P1.

### P2 — Google ADK for SupraRSI dev/runtime

After the P1 slice proves: adopt Google ADK (TypeScript) as the SupraRSI agent definition/runtime **if the owner selects the recommendation** (see Open decisions). Think remains the Cloudflare adapter behind the same SupraRSI runtime port; existing Think agents migrate by redefinition behind the port, not by parallel runtimes. SupraRSI is not yet a controlled capability (programme #7698 is design/gaps; Think agents are scattered substrate) — P2 is where it becomes one. ADK workflows do **not** become a workflow engine: SupraFlo remains the only engine and calls agent stages.

### P3 — Later / on evidence

In dependency order, each only on its stated trigger:

| Item | Trigger / evidence required |
|---|---|
| PostgreSQL + pgvector primary data platform (D1/SQLite adapters via the CDO ORM port) | Owner selection; migration plan riding the ORM foundation — no hand-rolled raw-SQL track, no FK removal, no data copying beyond the cutover design |
| SupraKno memory on pgvector (VectorMemory/Vectorize stays the Cloudflare adapter) | PostgreSQL adoption; Mem0 only if benchmark-proven against the incumbent |
| PostgreSQL FTS + pgvector hybrid search (AI Search stays the Cloudflare adapter) | PostgreSQL adoption; OpenSearch only on a proven ranking/scale gap |
| NATS JetStream for SupraQue (Kafka evaluated; Cloudflare Queues adapter) | Owner selection; event-volume or multi-cloud residency need that incumbents cannot meet |
| Daytona / Cloudflare Sandbox adapters for SupraBox | A workload needing managed scale, GPU, Windows/macOS, snapshots/forks (Daytona) or Cloudflare-target sandbox parity |
| Docker MCP Gateway / Catalog as SupraReg-bound tool source | Governance proof that it feeds SupraReg rather than rivalling it |
| Temporal (or DBOS/Restate) as SupraFlo **residency adapter** | A residency/scale need SupraFlo's own runner cannot meet — never as a second engine, ledger, or stage semantics |
| Pydantic AI (Python-specific agents) | A proven Python-specific agent use case; not a second general runtime |
| Stagehand over Playwright | Proven advantage over plain Playwright on agent browser tasks |
| Kubernetes for SupraPod; Cloud Run / Lambda adapters | Scale or target-cloud demand; Compose remains primary until then |
| A2A protocol for SupraRSI channels | SupraRSI is a controlled capability first (P2 done) |
| Codex / Gemini CLI / SWE-agent benchmarks vs OpenHands | Scheduled re-benchmark on real issues; a win replaces through the SupraSyn port, never installs in parallel |
| Inspect AI / DSPy for SupraAud | A proven eval/optimization gap Phoenix evals do not cover |

### Maintain (used today; no new decision needed)

Playwright (browser/testing), SupraFlo (only workflow engine), SupraTik (only scheduler), SupraReg (registry of record — routes are bindings, not seeded rows), SupraSet (config zero-in-code; consolidation continues), OpenTelemetry instrumentation, Docker/Compose deployment, and the Cloudflare adapters (Think, Vectorize, D1, AI Search, Workers, Cron Triggers) as target parity behind their ports.

### Rejected — do not re-propose without new evidence

Letta and LangGraph and Docker Agent as parallel agent runtimes; LangGraph/ADK as workflow engines; LangSmith; E2B; Zep and Letta-memory; Composio and Arcade hosted tool planes; direct per-agent provider SDKs; Redis Streams as primary eventing; Browser Use beside Playwright; ad-hoc cron/in-code timers; seeded registry rows/static lists; in-code constants/env-only config. Each rejection and its grounds are recorded in the decision table.

## Priorities at a glance

| Priority | Work | Depends on | Decision status |
|---|---|---|---|
| P0 | #7654 merge (all jobs, provider all stages, proven) | — (gate for everything below) | Owner-directed programme |
| P0/P1 | Decision table + this file, riding the #7654 PR | #7654 PR vehicle | Owner-decided shape |
| P1 | Proof slice: OpenHands + Docker Sandboxes + LiteLLM + Phoenix on a real production issue | #7654 merged and proven; LiteLLM + Phoenix selections (below) | OpenHands/Docker owner-decided; LiteLLM/Phoenix recommended |
| P2 | Google ADK SupraRSI dev/runtime; Think as Cloudflare adapter | P1 exit criteria; owner selection of ADK | Recommended — not owner-selected |
| P3 | Data/search/memory platform, SupraQue, adapters, evaluations (table above) | Per-item triggers | Mostly recommended / evaluate |
| Maintain | Playwright, SupraFlo, SupraTik, SupraReg, SupraSet, OTel, Compose, Cloudflare adapters | — | Used |

## Dependencies

- **#7654 → everything.** Jobs/seeding/stage-record proof is the substrate the P1 slice detects, fixes, and verifies against.
- **P1 slice internal:** Phoenix (detect) and LiteLLM (model door) must be standing before OpenHands runs unattended; Docker Sandboxes must be the execution boundary for every OpenHands run — no host execution.
- **Programme issues carry execution:** SupraRSI #7698 and SupraSyn #7687 own build order for their capabilities; this file sets cross-capability priority only. SupraFlo daily-filing ownership (#7674, CTO vs CAIO) remains an unsettled owner scope call — nothing here assumes it.
- **Cross-lane:** SupraTik is COO-owned (TekHub stewards runtime); SupraReg/SupraSet/SupraQue/SupraBox/SupraLin/SupraAud/SupraKno hub ownership to be confirmed against `docs/supra/suprahub.md` in the landing PR — coordination with owning lanes before building in their capabilities.
- **No parallel installs** is a hard dependency rule: an evaluation winner replaces the incumbent through the port in the same change that retires the incumbent's binding.

## Open decisions (owner)

1. **Google ADK (TypeScript) as SupraRSI dev/runtime** — recommended, not selected. Alternatives on record: Think-only (Cloudflare-bound design — conflicts with the multi-cloud boundary), Pydantic AI (Python-specific), OpenAI Agents SDK / Mastra (evaluate). Letta only if stateful memory/portability proves decisive in a benchmark; ADK cannot natively deploy onto Letta, so that path means one SupraRSI port with deployment-selected adapters, decided explicitly.
2. **Arize Phoenix vs Langfuse for SupraLin/SupraAud** — Phoenix recommended (OpenInference-native, self-hostable); Langfuse meets OTel via OTLP/HTTP + OpenInference mapping (no gRPC, accuracy to prove) and also touches SupraSet prompts. One backend only; P1 slice is the proof.
3. **LiteLLM as the model-gateway adapter** behind the existing LLM gateway port — recommended, not selected. Cloudflare AI Gateway remains an adapter; dependence on it is rejected.
4. **PostgreSQL + pgvector as portable primary data** (with SupraKno memory and hybrid search following) — recommended, not selected. D1/SQLite remain adapters via the ORM port.
5. **NATS JetStream for SupraQue** — recommended, not selected. Kafka is the evaluated alternative.
6. **Canonical port names** confirmed in SupraReg when each capability binds its adapter.
7. **SupraFlo #7674 daily-filing ownership** (CTO vs CAIO) — pre-existing unsettled scope call; flagged here because SupraFlo rows in the table assume no filing ownership.

## What this file does not do

- Does not select any recommended technology — selections are the owner's, recorded here when made.
- Does not start work ahead of #7654, and does not create a separate documentation PR.
- Does not authorize autonomous production merge/deploy at any priority.
- Does not duplicate per-capability detail — that lives in `docs/supra/<capability>.md` and the programme issues.

## Change log

- **2026-12-15** — Created: sequence (#7654 gate → table rides its PR → P1 proof slice → P2 ADK → P3 on evidence), settled inputs, priorities, dependencies, open decisions. Supersedes the earlier assistant recommendation to land the decision-table PR first.
