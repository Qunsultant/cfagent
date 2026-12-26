# SupraOps — delivery automation and the one generation pipeline

Program: #8109 under Composable Platform Program #7665.
Generation pipeline: #8163 (CDO-mha7 pipeline collaborator,
CTO-mbshr single accountable owner platform-wide #8116).
Design: [`docs/architecture/solution/supraops-solution.md`](../architecture/solution/supraops-solution.md).

## Capability-definition gate (#8695)

SupraOps CI enforces the capability definition in the existing
application-integration standard
(`docs/architecture/standards/application-integration-standard.md`)
through Policy Gate check (u): added manual catalogue/registry/door
files fail named. Generation/drift remain the one CTO pipeline
(#8116/#8163/#8646); SupraIVV verifies generated output.


SupraOps owns delivery automation: CI/CD machinery, the
SupraOps QA runner (`scripts/supraops/`, `qa:supraops`), and
the one generation pipeline. Generation is build-time, the
SupraVia gateway is runtime: one definition per capability
(operation, field-level zod schema, permission, service,
#8578) registered once, everything else generated from it —
catalogue, barrels, API, MCP, OpenAPI, tests, docs. No second
hand-written copy, no parallel generator, no manual pins
where generation covers; generated artifacts are never
hand-edited and drift fails CI.

## Generation module (#8612)

`src/supra/supraops/generation/` is the pipeline module home:
one `Generator` contract, one `GeneratorRegistry`, one
`GenerationRunner`. Since #8645, `npm run gen:all` regenerates
and `npm run gen:check` checks exactly the same generator set
(operations manifest/seed with REST+MCP parity, typed client,
OpenAPI, REST catalogue, deep-link catalogue, seed index,
Ctrl+K/nav catalogue, generated operation-contract artifact in
`generated/`), and the required CI Fast-gates build runs
`gen:check` before bundling — drift fails the required check
by name instead of being regenerated and discarded in the CI
workspace. The SupraOps QA runner executes the
Since #8737 every gen:check generator compares through the one
EOL-normalizing compare (`generated-output-compare.mjs`), so a CRLF
Windows checkout copied into Docker does not read as drift; content
drift still fails closed.
generated-tests step automatically for every lane. The
operation-contract test generator derives deterministic seeded
contract cases, invariants, REST/MCP + catalogue parity, and
the default-deny permission matrix from the one definition.
First consumer: SupraTap gateway (#8599, PR #8611). Every lane
consumes and optimizes/enhances the registered modules in
place; a second generator is drift even when it works.
Partial, named: persona/audience, tenant binding, HITL,
audit, and immutable operationId wait for #8578 definition
fields; strict mode fails closed on missing security metadata.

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

## Manual census consumption (#8643)

The SupraOps QA generated-tests step executes generated suites
(drift-checked); Policy Gate check (r) consumes the derived
manual census and family pairing verdict in CI. One pipeline,
one gate — no lane-local census, runner, or registry.

## Docker workerd optional dependency (#8679)

Both Docker images (`Dockerfile`, `Dockerfile.hub`) install with
`--include=optional` and fail the image build if the platform
`@cloudflare/workerd-linux-*` binary is absent. Missing optional
dependency is a build failure, never an owner runtime crash-loop.
CISO #8548 Docker-build CI gate proves the image build in CI when
its workflow install lands.

## Docker npm install resilience (#8735)

Every `npm ci` in both Dockerfiles runs through one pattern:
BuildKit cache mount (`id=cfagent-npm`, `sharing=locked`) persisting
the npm tarball cache across builds, `--prefer-offline` with fetch
retries/timeout, and a bounded 3-attempt install retry resuming from
cache. A network reset (owner ECONNRESET after 4015s, 2026-12-25)
retries the missing tarballs only; it never restarts the download
from zero, and the runtime stage reuses build-stage downloads
instead of re-downloading the same tree in parallel. The retry
loop runs directly in the RUN shell — no inner `sh -c`, no
escaped dollars (#8738: escaped arithmetic is a dash syntax
error and blocks the build before `npm ci` runs).

## Root layout (#8698)

No files in root (owner direction 2026-12-25): root keeps only
tool-mandated files plus named working folders. Folders/files live
where they belong — `config/` (backstage, infra, policy, rules,
tool configs), `src/generated/`, `src/data/evaluations/`,
`tests/evaluations/`, `docs/specs/`. The layout is externalized in
`config/root-layout.json`; Policy Gate check (t) reads it from the
trusted base and rejects new root files/folders outside the
allowlist. Residual root entries are named there with owner/blocker
and move on touch; root entries only shrink.

## Generation + CI/CD machinery (#8758 slice 1)

CI/CD is its own architecture domain, not infrastructure: the
machinery reference and workflow/script target architecture live
in `docs/architecture/domains/cicd/` (`machinery-reference.md`,
`workflow-script-architecture.md`); the infrastructure copy is
deprecated/archived, no duplicate. Generation covers capability
surfaces; CI/CD machinery itself is modularized behavior-identically
per slice — slice 1: `scripts/ci/pr_closure/` package (≤300-line
modules), shared one-way helpers `scripts/ci/shared/`, policy in
`config/ci/pr-closure.json`, `pr-closed.yml` thin (trigger +
permissions + env + one entrypoint call), no Bash JSON assembly
in the closure path, replay fixtures in `tests/ci/pr_closure/`.
Slices 2-5 (watchdog, ci/policy-gate, deploy, remaining) follow
the target architecture; documentation updates ride every PR.
CEO verification requested for this Supra doc update.
