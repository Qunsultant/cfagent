# ADR 0004 — Portability: local-first, no Cloudflare dependency except FOSS kits

- Formerly: ADR 0046 (flat numbering before 2026-12-20 categorization; now platform 0004, see ../README.md old-to-new mapping)

**Status:** Accepted for filing as ADR 0046 (next number after 0045; root `docs/architecture/adr/` highest was 0043, data-layer 0044–0045). Filed with the docs landing PR at user direction 2026-12-09.
**Carried by:** #7433 (Local Docker Compose deployment), #7434 (Multi-cloud runtime portability architecture), #7440 (Multi-cloud deployment manifests and runtime parity), #5277 (J-stack portability — dockerized dev/CI + production portability-layer design).
**Related (already decided):** #5399 (closed) — ADD.md states the technology/cloud/vendor-agnostic principle and records the dockerized per-layer packaging decision. This ADR makes that principle enforceable for the stack: local-first, portable, no Cloudflare dependency except its FOSS kits.

## Context

The platform was built Cloudflare-first: Workers as the runtime, Durable Objects for stateful agents and sessions, D1 for the relational store, R2 for object storage, Queues and Workflows for async/durable execution, Vectorize and AI Search for retrieval, Workers AI for inference, and the Cloudflare dashboard for observability. That gave a fast, integrated edge deployment, but it tied the stack to one vendor's hosted services: the same code cannot run anywhere else without replacing those services, and there is no local deployment that proves the stack works before it is deployed to Cloudflare.

The direction is therefore twofold. First, the stack must run on Docker Compose locally before it can deploy on Cloudflare: local is the first deployment target, Cloudflare is the second, and a change that does not run locally does not ship. Second, the stack must be re-architected for portability across GCP, AWS, and Azure, with no dependency on Cloudflare at all except its FOSS kits. Every Cloudflare service the platform uses has a named FOSS equivalent (see the "Cloudflare to FOSS mapping (portability)" section of the technology inventory); where no equivalent is named yet, the gap is recorded honestly and the decision is outstanding.

## Decision

1. **Local first.** The stack runs on Docker Compose locally (workerd + miniflare for the Workers runtime, Docker containers per architectural layer) before it can deploy on Cloudflare. Local is a gate, not an option: #7433 carries the local Docker Compose deployment.
2. **No Cloudflare dependency except FOSS kits.** The architecture must not depend on any Cloudflare hosted/proprietary service. The only Cloudflare code the platform may depend on is its FOSS kits (open-source code): Agents SDK, ThinkAgents/Think, workerd, wrangler/miniflare (and the workers-sdk/workers-types/vitest-plugin dev kits that ship with them). Everything else Cloudflare — Workers (the hosted runtime), Durable Objects, D1, R2, Queues, Workflows, Vectorize, AI Search, Workers AI, Analytics Engine, Browser Rendering, Email Sending, Flagship, Containers, API Shield, the edge — must be replaceable by its named FOSS equivalent.
3. **One FOSS equivalent per Cloudflare service.** Each Cloudflare service has exactly one named FOSS equivalent in the technology inventory's portability mapping (or an honest "no FOSS equivalent named yet" where none is named). The mapping is the per-service plan; the portability work proves each replacement (same semantics, same data, same behaviour) before the Cloudflare service is dropped.
4. **FOSS-first for replacements.** Replacements are FOSS (OSI-approved) first, per the binding FOSS-first rule (ADR 0034 D4). Source-available-but-not-FOSS replacements (e.g. Restate, Redpanda under BSL 1.1) are adopted only with counsel, as the inventory already records. Proprietary replacements are out.
5. **The FOSS kits exception is code only.** The exception covers Cloudflare's open-source kits (code), not its hosted services. A kit that is FOSS code but only runs on Cloudflare's hosted platform is not covered by the exception.

## Consequences

- **Local deployment becomes the primary verification surface.** CI runs the stack on Docker Compose (workerd/miniflare) the same way it runs on Cloudflare; a green local run is required before a Cloudflare deploy. This is the #7433 work.
- **The portability layer is real work, not a flag.** Durable Objects have no direct FOSS equivalent; the portability layer must provide single-instance + SQLite semantics (#5277). AI Search, Workers AI, Email Sending, the edge, and API Shield have no FOSS equivalent named yet — those decisions are outstanding (see "To be decided").
- **RustFS is the decided S3 store, with the AWS S3 SDK as its client (user decision 2026-12-09).** RustFS (1.0.1, Oct 2026, Apache 2.0) replaces Cloudflare R2: single binary / single Docker container, the most S3-compatible of the lightweight options (published tested S3 compatibility matrix). MinIO is superseded and rejected — its community edition is archived and unmaintained (last release 2025-10-15; the maintained successor AIStor is proprietary). The S3 adapter implements the `BlobStore` port (`src/services/blobStorePorts.ts`) using the AWS S3 SDK with a configurable endpoint, so R2, RustFS, or AWS S3 sit behind the same port with no application-code change. The existing R2 adapter (`blobStoreR2Adapter.ts`) cannot be reused for RustFS — it calls the Workers R2 binding API (`env.REPORTS_BUCKET`), not S3 over HTTP; zero `S3Client` usage exists in the repo today. Caveat: RustFS is young (1.0 in Sep 2026); SeaweedFS is the proven fallback if it proves unready.
- **Grafana Cloud stays the live observability backend, but it is not the portability answer.** Grafana Cloud is used in production (the LGTM stack). For portability, the LGTM stack is self-hosted (Mimir/Loki/Tempo) instead of Grafana Cloud; the telemetry (OpenTelemetry) is already vendor-neutral.
- **The inventory is the single record.** The technology inventory records each Cloudflare service, its FOSS equivalent, and the status of the replacement. No second portability list is kept; the mapping section is the plan.

## To be decided (not decided by this draft)

- **FOSS search engine for AI Search.** No FOSS equivalent is named yet for the corpus search (FINRA 4210, OCC ODD, order-types reference; R2 PDF auto-indexing). To be decided in the portability work (#7434).
- **FOSS model serving for Workers AI.** No FOSS equivalent is named yet for LLM + embeddings inference. Candidates are a FOSS-served model (vLLM, Ollama) or a provider-neutral inference API. To be decided; no decision is made here.
- **FOSS mailer for Email Sending.** No specific FOSS mailer is named yet (SMTP via a FOSS mailer or a provider-neutral email API). To be decided.
- **FOSS reverse proxy / ingress for the edge.** No specific FOSS reverse proxy is named yet for the Cloudflare edge (PoPs, routes, custom domain). To be decided.
- **FOSS API gateway / WAF for API Shield.** No specific gateway is named yet. API Shield is decided-but-not-used, so this is lower priority. To be decided.
- **S3 store selection — DECIDED 2026-12-09: RustFS + AWS S3 SDK.** (Removed from "to be decided": the user decided RustFS as the S3 store and the AWS S3 SDK as the client. See the RustFS consequence above.)
- **ThinkAgents/Think, AI Chat, and Voice kit licences.** The inventory treats them as FOSS kits under the ADR exception, but IROS §9(a) marks the Think licence [U] (unverified). Verify the licence of each kit when this ADR is filed.
- **The exact "ThinkWorkflow" kit name.** The user named ThinkAgent and ThinkWorkflow as examples of the FOSS kits covered by the exception. Confirm the exact kit names (Agents SDK, ThinkAgents/Think, and any workflow kit) when this ADR is filed.
- **The ADR number and the filing issue.** ADR 0046, filed with the docs landing PR at user direction 2026-12-09. The filing issue is the docs landing issue (see the PR body).

## Issues carrying this ADR

- #7433 — Local Docker Compose deployment (SupraHub platform): build the entire SupraHub on Docker Compose locally.
- #7434 — Multi-cloud runtime portability architecture (SupraVia): the runtime portability design.
- #7440 — Multi-cloud deployment manifests and runtime parity (SupraSet): deployment manifests and runtime parity across clouds.
- #5277 — J-stack portability: dockerized dev/CI + production portability-layer design (CAIO lane, under #5272).
