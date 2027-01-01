# SupraOps — Solution Design

## 0. Document control

| Field                 | Value                                            |
| --------------------- | ------------------------------------------------ |
| Capability            | SupraOps                                         |
| Document type         | Solution design (how the capability is realized) |
| Capability definition | `docs/supra/supraops.md`                         |
| Implementation plan   | `docs/plans/supraops-plan.md`                    |
| Index                 | `docs/supra/supraops/index.md`                   |

### 0.1 Table of contents

1. Design principles
2. GitOps modularization and native configuration
3. Design detail
4. Design
5. Partial, named
6. Derived zero-DO invariant
7. Architectural conformance automation
8. Architectural conformance automation
9. AI-DLC generative SDLC
10. Amendments
11. Artifact table
12. Daily generated SupraOne proof
13. Generated folders — solution pointer
14. Changelog

## 1. Design principles

### 1.1 One owner per function

Each function is done once by one mechanism. Duplicate triggers,
duplicate enqueue, duplicate census recount, and duplicate snapshot
paths are defects to refactor, deprecate, or archive.

### 1.2 Native configuration first

Do not build what the underlying platform provides by configuration:
ruleset approval and required checks, merge queue, Merge when ready,
required checks by name, generated CODEOWNERS, and Dependabot are
GitHub-native. Custom code remains only where no native substitute
exists (policy checks, census ratchet, closure proof, lane label from
body hashtag, criteria registry).

### 1.3 Single definition, generated surfaces

One capability definition generates API, MCP, UI, tests,
documentation, and all capability surfaces through one gateway.
No NLQ, no doors, no intermediary.

### 1.4 Documentation first, code in sync

The capability documentation is the overarching design authority:
definition (what/why), solution design (how), and plan (sequencing
and tracker). Documentation is created or updated first to reflect
what a change enables — capability improvement, new product
features, integration with other capabilities/hubs, and technical
improvement — and implementation follows it. Code that diverges
from documentation is a defect; stale documentation from past
code-only changes is corrected in the same touching change.
Documentation/code drift fails generation and doc-sync checks.

### 1.5 Individually deployable hubs, API/MCP integration

Each hub is individually deployable. Hubs and capabilities integrate
only over generated API/MCP surfaces from the single capability
definition through one gateway — no direct code references across
hubs, no NLQ, no doors, no intermediary. Leveraging another
capability in code means consuming its API/MCP contract, so a hub
can deploy, version, and scale independently.

### 1.6 Duty review: shared standard, daily rotation

Review process home: `docs/agents/roles-and-review.md`. Duty
roster home: `docs/supra/supraone.md` section 5. Checklist home:
`docs/supra/supraops/verify.md` generated from the single criteria
registry. Machine-checkable criteria are automated Policy Gate/QA
checks with generation drift failing; judgment activities are
documented in the review process home. Rotation, timeout routing,
proposer-never-approver, and handover are defined in those homes
and not duplicated here.

## 2. GitOps modularization and native configuration

| Duplicate / custom mechanism                            | Solution                                                                                                    |
| ------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Duplicate Policy Gate triggers cancelling required runs | Remove labeled/unlabeled/edited and review triggers; keep opened/synchronize/reopened/ready and merge-group |
| Custom enqueue duplicating native merge queue           | Comment out and archive enqueue; native Merge when ready plus merge queue                                   |
| Preflight census recount                                | Call the one census owner; never recount                                                                    |
| Watchdog and closure sweep overlap                      | One sweep owner, shared verdict core                                                                        |
| Two snapshot landing paths                              | Consolidate into scorecard landing                                                                          |
| Queue-mode merge proof duplicating merge-group          | Archive candidate; successor is merge queue                                                                 |

Retirement is comment-out/archive path-mirrored with successor named
and census shrink in the same change; never silent deletion.

## 3. Design detail

Capability: [`docs/supra/supraops.md`](../../supra/supraops.md).
Pipeline issue under SupraOps ; CTO-mbshr single
owner, CDO-mha7 builds the pipeline (registry, runner,
drift gate, data-schema derivation), collaborators build
modules: CISO security proof, CBO gateway proving slice and
the operation-contract test generator, CAIO Copilot
MCP-client leg as NLQ retires.

## 4. Design

- Merge delivery is queue only, no merge windows: process in
  [`docs/supra/supraops.md`](../../supra/supraops.md).
- Allocation (TekHub/CTO, 33 capabilities), generation
  one-document model, QA ownership, and Docker live proof:
  [`docs/supra/supraops.md`](../../supra/supraops.md).

- One definition per capability in its folder, registered in
  SupraReg; the pipeline generates catalogue/census/barrels, SupraVia route table, MCP tool list,
  OpenAPI, typed client, Zod validation, permission checks,
  and generated tests. Hand-written code is only the business
  service.
- Module contract: `Generator` (Strategy) registered
  in the one `GeneratorRegistry` (duplicate registration
  fails closed), run by the one `GenerationRunner`
  (Template Method): `runAll`/`gen:all` regenerates,
  `check`/`gen:check` fails CI on any drift between generated
  content and disk. Deterministic seeded generation;
  The compare normalizes CRLF/CR to LF, so a Windows
  checkout in Docker is not false drift.
  same definition + seed, same artifacts.
- Operation-contract generator: seeded valid/invalid cases
  from the one zod schema's JSON Schema projection,
  invariants, REST/MCP alias parity, catalogue parity,
  default-deny permission matrix (anonymous/wrong-scope/
  exact-scope/wrong-tenant/expired-credential). Unsupported
  schema constructs and strict-mode missing security metadata
  fail closed named.
- Doors and NLQ retire into generation + gateway on
  equivalence + zero-caller proof; no new hand-built doors.

## 5. Partial, named

Definition fields consumed today: method, path, description,
inputSchema, outputSchema, operation, apiName, mcpName,
scope. Waiting : persona/audience, tenant binding,
HITL proposer/approver, audit declaration, immutable
operationId, credential audience/TTL. Declared = registered
= gated = audited full equality completes when those land.

## 6. Derived zero-DO invariant

Policy Gate check (s) ratchets Durable Objects derived from
`wrangler.jsonc`: binding names and class_names at head must be
subsets of base, and no new migration tag may add
`new_sqlite_classes`/`new_classes`. Shrinking always passes; growth
requires editing the trusted gate itself. The mirrored generated
contract `tests/supra/supraops/component/do-exit-derived.generated.contract.small.i2.test.ts`
derives bound classes == migration arithmetic == Env
`DurableObjectNamespace` fields == registry bindings (all zero after
). No hand-maintained pin/list.

- **Manual-test elimination:** definition complete ->
  generator emits contract/property/journey -> equivalence proof
  (planted violation caught) -> manual archives same PR.
  Policy Gate check (r) `_manual_census` derives manual per
  capability family from the tree (no hand list, no lane script);
  census delta named every PR, manual only shrinks,
  shrink-required per touched capability. Generated tests run
  through SupraOps QA generated-tests step, one pipeline.
- **Manual census ratchet:** generation pipeline output
  is consumed by Policy Gate check (r) census/pairing verdict;
  generated families retire equivalent manual tests same PR,
  net manual growth fails CI.

## 7. Architectural conformance automation

System and documentation stay in sync in the same PR: every
code change updates the capability, solution, and SupraWay
documents it touches (doc-sync Policy Gate (o)), or declares
no process-documentation impact with reason.

Conformance is mechanical, framework packages only, one owner
per rule family, running in existing CI on every PR:
dependency-cruiser (import graph, data-dialect-seam),
eslint-plugin-boundaries + import-x (per-file layers),
ast-grep (no raw prepare outside seam), knip (dead code),
jscpd (duplication), Spectral (OpenAPI), syncpack (one
version), size-limit (budget), axe-playwright
(accessibility), CodeQL/gitleaks/dependabot (security).
ArchUnit rejected: dependency-cruiser owns graph rules.
Config externalized; SupraOps QA run-all executes gates
automatically — nobody runs them manually.

## 8. Architectural conformance automation

System and documentation stay in sync in the same PR.
Conformance is mechanical, framework packages only, one owner
per rule family, existing CI: dependency-cruiser (graph,
data-dialect-seam), eslint boundaries/import-x, ast-grep
(no raw prepare), knip, jscpd, Spectral, syncpack,
size-limit, axe-playwright, CodeQL/gitleaks/dependabot.
ArchUnit rejected. Config externalized; SupraOps QA
run-all executes gates automatically.

- **Docker workerd optional dependency:** build stage
  `npm ci --include=optional`, runtime
  `npm ci --omit=dev --include=optional` plus arch-aware presence
  check (`workerd-linux-64` x64 / `workerd-linux-arm64` arm64)
  failing the image build closed. Mirrored generated contract
  `tests/supra/supraops/component/docker-workerd-optional.generated.contract.small.i2.test.ts`
  derives cases from every root `Dockerfile*`.
- **Docker npm install resilience:** both Dockerfiles, both
  stages, one install pattern — BuildKit cache mount
  `--mount=type=cache,id=cfagent-npm,target=/root/.npm,sharing=locked`,
  `npm ci --prefer-offline --no-audit --no-fund --fetch-retries=5
--fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000
--fetch-timeout=180000`, bounded 3-attempt retry loop with backoff
  resuming from the persisted cache. Locked sharing serializes cache
  access so stages never download the same tree concurrently. The
  generated docker contract derives mount/retry/optional invariants
  from every root `Dockerfile*`; a new image without them fails.
  The retry loop runs directly in the RUN shell, never an inner
  `sh -c` with escaped dollars;
  the contract rejects that form by name.

- **Root layout:** externalized `config/root-layout.json`
  (allowed root dirs/files + residuals with home/owner/blocker) is
  the one registry; Policy Gate check (t) reads it trusted-base
  first, rejects new root files/top-level folders outside the
  allowlist, and forces residual root files to move on touch. The
  generated mirrored contract derives the actual root from the
  registry — no hand pin. Residuals finish: eslint/playwright/drizzle-sechub configs in `config/` with explicit callers, workflow templates in `config/workflows/`, strays archived; remaining residuals only `changelog.d/` and `.gitleaks.toml` + `drizzle.config.ts` (workflow default-discovery, GUI edit CTO ).

## 9. AI-DLC generative SDLC

Blueprint → producer → consumption → proof is the entire generative SDLC, not a QA process. Canonical `npm run preflight` orchestrates locally (gen:check, definition validator folded into check (u), archive census folded into checks (r)/(i), Policy Gate, typecheck, affected tests); SupraOps run-all confirms validator+census in CI every PR. Parallel producers retired; journeys generated from definition, no journeys-dry wiring.
SupraOps QA (`supraops-qa.yml` → `qa:supraops` → `run-all.mjs`) runs archive-census, gen-check, definition validator every PR; staged named steps `docs/ci-staged/full-verification.yml` add pr-preflight + full-verification for owner GUI copy. Local same commands before push; CI confirms, never discovers. verify-tier1 is policy subset only. Full-verification PR-context steps (policy, pr-preflight) derive exact PR body/title/labels from the pull_request event payload in CI (PR_BODY/PR_TITLE/PR_LABELS locally) and skip by name when no PR body file exists.

### 9.1 PR closure

PR closure process — one home: [`docs/supra/supraops/verify.md`](../../supra/supraops/verify.md). This document does not restate it.

## 10. Amendments

1. Design-first: this solution and the SupraOps plan
   (`docs/plans/supraops/fully-generative-ai-sdlc-plan.md`) land before
   pipeline code; the fleet conforms to the written design, code
   follows. No mechanism built before its consumption boundary.
2. Versioned definition contract: the contract is versioned, and a
   shape change migrates every capability mechanically with generated
   contract tests; no lane breaks one by one.
3. Security invariant inside the contract: permission scope, HITL
   (proposer ≠ approver), audit, and credential-reference fields are
   definition fields; generated invariant tests fail closed. The CISO
   proof slice plugs into the contract, not beside it.

## 11. Artifact table

| Artifact                  | Home                                   | Owner                               | Generated from                                 |
| ------------------------- | -------------------------------------- | ----------------------------------- | ---------------------------------------------- |
| Capability definition     | `src/supra/<capability>/`              | Capability owner; SupraOps contract | Authored once                                  |
| Registry entry            | SupraReg                               | CDO pipeline                        | Definition                                     |
| Catalogue                 | SupraReg catalogue                     | CDO pipeline                        | Definition                                     |
| Census                    | SupraOps generation                    | CDO pipeline                        | Definition + tree                              |
| Barrels                   | `src/supra/<capability>/index.ts`      | CDO pipeline                        | Definition                                     |
| API routes                | SupraVia gateway                       | SupraVia/CBO gateway slice          | Definition                                     |
| MCP tools                 | SupraVia gateway                       | SupraVia/CBO gateway slice          | Definition                                     |
| OpenAPI document          | SupraVia gateway                       | SupraVia                            | Definition                                     |
| Client types/client       | SupraExp consumption                   | CPO collaborator                    | Definition                                     |
| Zod schemas               | Capability doors                       | Capability owner                    | Drizzle table via drizzle-zod                  |
| Door validation           | Hono gateway                           | SupraVia                            | Zod schema (`@hono/zod-validator`)             |
| Tests                     | `tests/supra/<capability>/`            | Capability lane; SupraIVV verdict   | Definition + fixtures                          |
| Documentation             | `docs/supra/`, `docs/index.md` listing | Capability owner                    | Definition + decision register                 |
| Doc-sync map              | `config/doc-sync-map.json`             | SupraOps                            | Definition (target; hand rows until generated) |
| CI selection              | SupraOps CI                            | SupraOps/SupraIVV                   | Definition + change graph                      |
| Drift gate verdict        | Policy Gate / CI                       | SupraOps; CISO invariant            | Generated vs committed diff                    |
| Security proof            | SupraSec proof case                    | CISO collaborator                   | Definition permission fields                   |
| Gateway validation schema | SupraVia gateway                       | CBO collaborator                    | Same schema object                             |
| Copilot MCP-client        | SupraSyn/Copilot                       | CAIO collaborator                   | MCP protocol catalogue                         |
| Edge configuration        | API Shield config                      | SupraOps; SupraSec quota            | Definition                                     |
| Duty proof census         | SupraOne daily proof                   | Duty lead                           | Census deltas                                  |

Generation never widens auth/permission scope, drops HITL
(proposer ≠ approver), creates a live-order path outside SupraExe,
or carries credentials beyond SupraSec references. SupraAud records
allow and deny. Fail closed: missing verdict is pending/failure,
never pass. Every PR declares `SupraWays:`; Policy Gate fails a
missing declaration by name. #CISO-bhdm

Mechanical closure enforcement: one verdict core mode=door|watchdog|sweep, policy `config/ci/pr-closure.json` `enforcement.*`, hourly sweep, unproven manual close auto-reopens, no label bypass.

## 12. Daily generated SupraOne proof

Solution view: the proof component sits in the SupraOps generation home and consumes the existing census; see docs/supra/supraops.md for the generated artifact contract.

## DB backup completion (#9153)

Architecture view only: one mechanism (`scripts/data/apply-baseline.mjs`, entrypoint `scripts/ci/db-evolution.mjs`, cadence consumer `scripts/docker/docker-entrypoint.mjs`); no second scheduler, snapshot, or status mechanism. Mechanism detail lives in the one home `docs/supra/supraops.md` (Backup completion).

## 13. Generated folders — solution pointer

Capability-specific generated output by kind
(`src/supra/<capability>/generated/<kind>/`,
`tests/supra/<capability>/{generated,fixtures,proof}/`) is defined in
suprahub-solution.md section 8.2 and executed per
`docs/supra/supraops.md`; Playwright proof artifact lands in
`tests/supra/supraivv/playwright/proof/`, generated every run.

## 14. Changelog

| Date       | Change                                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-31 | Professional structure, GitOps modularization/native-configuration design; issue references moved to plan.                                                                  |
| 2026-12-31 | Documentation-first design authority; individually deployable hubs integrating over API/MCP, no direct references.                                                          |
| 2026-12-31 | Duty-review design: shared checklist standard, daily rotation, machine-checkable registry plus documented judgment, proposer never approver, fifteen-minute roster routing. |
