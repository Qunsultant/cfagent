# SupraOps solution — one generation pipeline

Capability: [`docs/supra/supraops.md`](../../supra/supraops.md).
Pipeline issue #8163 under SupraOps #8109; CTO-mbshr single
owner (#8116), CDO-mha7 builds the pipeline (registry, runner,
drift gate, data-schema derivation), collaborators build
modules: CISO security proof, CBO gateway proving slice and
the operation-contract test generator (#8612), CAIO Copilot
MCP-client leg as NLQ retires.

## Design

- Merge delivery is queue only, no merge windows: process in
  [`docs/supra/supraops.md`](../../supra/supraops.md).
- Allocation (TekHub/CTO, 33 capabilities), generation
  one-document model, QA ownership, and Docker live proof:
  [`docs/supra/supraops.md`](../../supra/supraops.md).

- One definition per capability in its folder, registered in
  SupraReg; the pipeline generates catalogue/census/barrels
  (#8116 module), SupraVia route table, MCP tool list,
  OpenAPI, typed client, Zod validation, permission checks,
  and generated tests. Hand-written code is only the business
  service.
- Module contract (#8612): `Generator` (Strategy) registered
  in the one `GeneratorRegistry` (duplicate registration
  fails closed), run by the one `GenerationRunner`
  (Template Method): `runAll`/`gen:all` regenerates,
  `check`/`gen:check` fails CI on any drift between generated
  content and disk (#8645: one derived generator set for both
  scripts; the required Fast-gates build runs `gen:check`
  before bundling, and no prebuild/pretest hook regenerates in
  write mode ahead of it). Deterministic seeded generation;
  The compare normalizes CRLF/CR to LF (#8737), so a Windows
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

## Partial, named

Definition fields consumed today: method, path, description,
inputSchema, outputSchema, operation, apiName, mcpName,
scope. Waiting #8578: persona/audience, tenant binding,
HITL proposer/approver, audit declaration, immutable
operationId, credential audience/TTL. Declared = registered
= gated = audited full equality completes when those land.

## Derived zero-DO invariant (#8477)

Policy Gate check (s) ratchets Durable Objects derived from
`wrangler.jsonc`: binding names and class_names at head must be
subsets of base, and no new migration tag may add
`new_sqlite_classes`/`new_classes`. Shrinking always passes; growth
requires editing the trusted gate itself. The mirrored generated
contract `tests/supra/supraops/component/do-exit-derived.generated.contract.small.i2.test.ts`
derives bound classes == migration arithmetic == Env
`DurableObjectNamespace` fields == registry bindings (all zero after
#8485). No hand-maintained pin/list.

- **Manual-test elimination (#8606):** definition complete ->
  generator emits contract/property/journey -> equivalence proof
  (planted violation caught) -> manual archives same PR.
  Policy Gate check (r) `_manual_census` derives manual per
  capability family from the tree (no hand list, no lane script);
  census delta named every PR, manual only shrinks,
  shrink-required per touched capability. Generated tests run
  through SupraOps QA generated-tests step, one pipeline.
- **Manual census ratchet (#8643):** generation pipeline output
  is consumed by Policy Gate check (r) census/pairing verdict;
  generated families retire equivalent manual tests same PR,
  net manual growth fails CI.

## Architectural conformance automation (#8163)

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

## Architectural conformance automation (#8163)

System and documentation stay in sync in the same PR.
Conformance is mechanical, framework packages only, one owner
per rule family, existing CI: dependency-cruiser (graph,
data-dialect-seam), eslint boundaries/import-x, ast-grep
(no raw prepare), knip, jscpd, Spectral, syncpack,
size-limit, axe-playwright, CodeQL/gitleaks/dependabot.
ArchUnit rejected. Config externalized; SupraOps QA
run-all executes gates automatically.

- **Docker workerd optional dependency (#8679):** build stage
  `npm ci --include=optional`, runtime
  `npm ci --omit=dev --include=optional` plus arch-aware presence
  check (`workerd-linux-64` x64 / `workerd-linux-arm64` arm64)
  failing the image build closed. Mirrored generated contract
  `tests/supra/supraops/component/docker-workerd-optional.generated.contract.small.i2.test.ts`
  derives cases from every root `Dockerfile*`.
- **Docker npm install resilience (#8735):** both Dockerfiles, both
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
  `sh -c` with escaped dollars (#8738 dash syntax regression);
  the contract rejects that form by name.

- **Root layout (#8698):** externalized `config/root-layout.json`
  (allowed root dirs/files + residuals with home/owner/blocker) is
  the one registry; Policy Gate check (t) reads it trusted-base
  first, rejects new root files/top-level folders outside the
  allowlist, and forces residual root files to move on touch. The
  generated mirrored contract derives the actual root from the
  registry — no hand pin. Residuals finish (#8708): eslint/playwright/drizzle-sechub configs in `config/` with explicit callers, workflow templates in `config/workflows/`, strays archived; remaining residuals only `changelog.d/` and `.gitleaks.toml` + `drizzle.config.ts` (workflow default-discovery, GUI edit CTO #8516).

## AI-DLC generative SDLC

Blueprint → producer → consumption → proof is the entire generative SDLC, not a QA process. Canonical `npm run preflight` orchestrates locally (gen:check, definition validator folded into check (u), archive census folded into checks (r)/(i), Policy Gate, typecheck, affected tests); SupraOps run-all confirms validator+census in CI every PR. Parallel producers retired; journeys generated from definition (#8800), no journeys-dry wiring.
SupraOps QA (`supraops-qa.yml` → `qa:supraops` → `run-all.mjs`) runs archive-census, gen-check, definition validator every PR; staged named steps `docs/ci-staged/full-verification.yml` add pr-preflight + full-verification for owner GUI copy. Local same commands before push; CI confirms, never discovers. verify-tier1 is policy subset only. Full-verification PR-context steps (policy, pr-preflight) derive exact PR body/title/labels from the pull_request event payload in CI (PR_BODY/PR_TITLE/PR_LABELS locally) and skip by name when no PR body file exists (#8721).

### PR closure

PR closure process — one home: [`docs/supra/supraops/verify.md`](../../supra/supraops/verify.md). This document does not restate it.

## Amendments (owner 2026-12-25, #8604)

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

## Artifact table (#8604)

| Artifact | Home | Owner | Generated from |
| --- | --- | --- | --- |
| Capability definition | `src/supra/<capability>/` | Capability owner; SupraOps contract | Authored once |
| Registry entry | SupraReg | CDO pipeline | Definition |
| Catalogue | SupraReg catalogue | CDO pipeline | Definition |
| Census | SupraOps generation | CDO pipeline | Definition + tree |
| Barrels | `src/supra/<capability>/index.ts` | CDO pipeline | Definition |
| API routes | SupraVia gateway | SupraVia/CBO gateway slice | Definition |
| MCP tools | SupraVia gateway | SupraVia/CBO gateway slice | Definition |
| OpenAPI document | SupraVia gateway | SupraVia | Definition |
| Client types/client | SupraExp consumption | CPO collaborator | Definition |
| Zod schemas | Capability doors | Capability owner | Drizzle table via drizzle-zod |
| Door validation | Hono gateway | SupraVia | Zod schema (`@hono/zod-validator`) |
| Tests | `tests/supra/<capability>/` | Capability lane; SupraIVV verdict | Definition + fixtures |
| Documentation | `docs/supra/`, `docs/index.md` listing | Capability owner | Definition + decision register |
| Doc-sync map | `config/doc-sync-map.json` | SupraOps | Definition (target; hand rows until generated) |
| CI selection | SupraOps CI | SupraOps/SupraIVV | Definition + change graph |
| Drift gate verdict | Policy Gate / CI | SupraOps; CISO invariant | Generated vs committed diff |
| Security proof | SupraSec proof case | CISO collaborator | Definition permission fields |
| Gateway validation schema | SupraVia gateway | CBO collaborator | Same schema object |
| Copilot MCP-client | SupraSyn/Copilot | CAIO collaborator | MCP protocol catalogue |
| Edge configuration | API Shield config | SupraOps; SupraSec quota | Definition |
| Duty proof census | SupraOne daily proof | Duty lead | Census deltas |

Generation never widens auth/permission scope, drops HITL
(proposer ≠ approver), creates a live-order path outside SupraExe,
or carries credentials beyond SupraSec references. SupraAud records
allow and deny. Fail closed: missing verdict is pending/failure,
never pass. Every PR declares `SupraWays:`; Policy Gate fails a
missing declaration by name. #CISO-bhdm

Mechanical closure enforcement (#8921): one verdict core mode=door|watchdog|sweep, policy `config/ci/pr-closure.json` `enforcement.*`, hourly sweep, unproven manual close auto-reopens, no label bypass.

## Daily generated SupraOne proof (#8719 / #8290)

Solution view: the proof component sits in the SupraOps generation home and consumes the existing census; see docs/supra/supraops.md for the generated artifact contract (#8719).

## DB backup completion (#9153)

Architecture: one mechanism (`scripts/data/apply-baseline.mjs`, entrypoint `scripts/ci/db-evolution.mjs`, consumer `scripts/docker/docker-entrypoint.mjs`): pre-migrate backup/rollback plus scheduled `--backup`, external copy via the config-named external-dir env var, retention rotation from `config/db-evolution.json` `backupRetention` (fail-closed, newest kept), `backup-status.json` + `--status`, and standalone `--verify-restore`. No second scheduler, snapshot, or status mechanism is created; proof is planted in the existing `--proof` run and the mirrored generated contract suite.

## Generated folders — solution pointer (#7772, owner 2026-12-30)

Capability-specific generated output by kind
(`src/supra/<capability>/generated/<kind>/`,
`tests/supra/<capability>/{generated,fixtures,proof}/`) is defined in
suprahub-solution.md section 8.2 and executed per
`docs/supra/supraops.md`; Playwright proof artifact lands in
`tests/supra/supraivv/proof/playwright/`, generated every run.
