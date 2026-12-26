superseded-by: docs/architecture/solution/full-stack-solution.md

---
type: standard
owner: CTO lane (standard integration); CFO-qunso mechanisms lead #8769
status: active
issue: "#8769"
---

# SupraHub Development Process — the one single baseline

**The one single full-stack, full-generation baseline document**
(user direction 2026-12-26: consolidate multiple existing documents
into one single document, SupraOne singularity, no overlapping
documents; development process renamed/moved from `docs/agents/` to
standards and updated as the single baseline). Everybody uses this
document and continues to optimize it. It contains, in one place:
problem, end state, sequence, one definition, naming, data,
generation pipeline/surfaces, Hono gateway middleware,
security/HITL/audit, UI, tests, gates/censuses,
migration/deprecate/archive, delivery/merge, live proof,
owners/issues, current status/gaps, optimization loop.
`suprahub-development-process.md` and
`docs/agents/suprahub-development-process.md` are pointers here and
restate none of it. Normative detail documents (code standards,
capability docs, gitops) keep only their detail and link here for
process.

## Purpose

One operation definition generates every door — API, tool interface, catalogue, client, and documentation — so names, paths, and payloads cannot drift apart.

## Standards adopted

| Standard | Role here |
|---|---|
| Domain-Driven Design | Bounded contexts, aggregates, entities, value objects, domain events |
| Hexagonal architecture | Core logic decoupled from infrastructure through ports and adapters |
| Enterprise Integration Patterns | Content-based routing, idempotent receiver, circuit breaker, rate limiting |
| OpenAPI 3.1 | Machine-readable API description generated from the definition |
| Model Context Protocol | Tool door parallel to the API door over shared services |
| RFC 9110 and API design guidance | Resource-oriented paths, methods carrying verbs, consistent error semantics |

## Normative requirements

1. One field-level schema per operation is the single definition; API and tool doors carry the exact same operation string after their prefix and bind consumers by immutable operation identity, so renaming has no consumer effect.
2. Consumption across boundaries is through doors only: versioned API paths, parallel tool door over shared services, generated client and catalogue by operation identity. No deep imports, no reading another capability's tables, no intermediary aliases.
3. Auth scope, errors, pagination, idempotency, versioning, audit, quota, and tool annotations are part of the definition, not hand-written per door.
4. Mutating receivers are idempotent; retries use bounded backoff with jitter; circuit breakers and rate limits protect every external connector.
5. Events are structured, correlation-identified, and schema-validated; consumers tolerate additive change and reject unknown critical fields by name.
6. Advertised surfaces are implemented surfaces: a documented operation that does not answer at runtime is a defect, pinned by runtime tests.

## Capability definition (owner direction 2026-12-25, #8695 under #8116)

This document is the one standard home; no parallel capability-definition
standard is created. Generation single owner: CTO. Collaborators: CISO
(#8152 generator module), CDO (#8163 pipeline), SupraOps (modular CI/QA
scripts, #8526), SupraIVV verification (verdict/selection, not a second
generator), SupraOne operating model (#8287: Create on reuse proof,
Survivor on evidence, Deprecate/Archive on proof).

The definition above is authored once in the capability home
(`src/supra/<capability>/`), behind its barrel, and also declares — nothing
else re-declares:

- **Identity** — capability slug/name, owning hub, owner lane, product,
  SupraOne identification. Identity is registered, never restated:
  generated surfaces carry it by derivation.
- **Data** — tables owned by the capability (one owner per table, 3NF
  minimum, DML/DDL externalized), adapters/ports in the capability folder;
  other capabilities consume generated API/MCP only. Schema files and Zod
  schemas generate from the data definition, never hand-written DDL.
- **UI surfaces** — audience/persona, route/deep-link, Ctrl+K entry, and
  generated-vs-custom classification explicit in the definition, so
  nav/Ctrl+K/forms generate instead of surviving as hand lists (SupraExp
  consumption #8157).
- **Test invariants** — authored invariants only; contract/property tests
  generate from the definition (fast-check), Stryker verifies strength,
  SupraIVV owns the verdict.

The normative definition is the machine-readable authored schema (CTO
#8578 one Zod definition); this document points at it and is derived from
it where generation covers docs — never a second definition of the
definition. The one CTO pipeline (#8116/#8152/#8163) generates SupraReg
catalogue entry, API routes through the one Hono gateway, MCP tools
(Copilot via MCP client over protocol only), DB schema/Zod, UI nav/forms,
generated tests, and docs stubs. Until a surface's generator lands, that
surface is named residue with its owning issue — never claimed generated,
and never filled by a new manual file. Patterns: Facade (capability
barrel/definition), Adapter (generated surface adapters), Strategy
(permission/service variants), Decorator (gateway middleware checks once),
Chain of Responsibility (validation, permission, limits, audit). SOLID:
definition owns declaration only (SRP), surfaces extend by generation
(OCP), consumers depend on generated contracts (DIP). GRASP: Information
Expert (capability owns its definition), Creator (pipeline creates
surfaces), Low Coupling (no cross-capability internals).

### Naming standard

Process baseline: this document — the one single full-stack,
full-generation baseline (user direction 2026-12-26: development
process renamed/moved to standards and updated as the single
baseline; CTO ruling: one standard home, no second baseline). This standard owns definition conformance
only; naming homes are linked, never restated:

- Operation/API/MCP names: `api_<slug>_<operation>` /
  `mcp_<slug>_<operation>`, identical remainder, generated from the
  definition; grandfathered names recorded once. Path grammar
  `/api/v2/<slug>/...`.
- Framework survivor naming: `defineOperation`,
  `registerApiOperations`, `registerMcpOperations`,
  `src/supra/supravia/gateway/`, `@supra/via/gateway`,
  `@supra/via/define-operation`. No door terminology in new
  framework code, no aliases for renamed symbols.
- Code file/type/function/test naming:
  [`11-coding-and-naming.md`](../domains/code/11-coding-and-naming.md);
  API [`09-api-standards.md`](../domains/code/09-api-standards.md);
  MCP [`10-mcp-standards.md`](../domains/code/10-mcp-standards.md);
  structure [`13-structure-and-file-organization.md`](../domains/code/13-structure-and-file-organization.md);
  deprecation [`08-deprecation-changelog-docs.md`](../domains/code/08-deprecation-changelog-docs.md).
- Platform capability/table/operation/API/MCP/UI/service/job/event
  naming: CDO naming-standard draft (PR #8772, not on main) —
  coordinate CDO/CTO; conform or record exact conflict for ruling.
  No parallel naming home in this standard.

### Technology matrix

Each definition element, the technologies and capabilities that
enable it, and the specific mechanical gate that enforces it.
"Residue" means the generator or gate is named but not yet landed;
it is never claimed done.

| Definition element | Generated surface | Technologies / capabilities | Policy Gate / mechanical gate | Status |
| --- | --- | --- | --- | --- |
| Identity (slug, hub, owner lane, product, SupraOne ID) | SupraReg catalogue entry; canonical `api_<slug>_<op>` / `mcp_<slug>_<op>` names | SupraReg catalogue projection of the one `defineOperation` definition (`operationCatalogueDeclaration`), SupraOne #8287, SupraHub placement | (u) manual catalogue/registry rejected; (n) no manual pin/census; (b) lane label, (c) agent hashtag | Partial: new family still needs a manual aggregator line until the one pipeline derives it |
| Operations (field-level schema, permission, service) | API routes + OpenAPI through the one Hono gateway | Zod (one schema), Hono + `@hono/zod-openapi`, SupraVia `registerApiOperations` Hono middleware gateway, Scalar docs | (u) new manual door file rejected; (q) `Generation:` declaration; (p) client bundle boundary | Gateway built #8769: middleware chain (error format, audit, user/tenant/broker, limits/rate, validation) parameterized from the definition; SupraTik/SupraTap proving families; survivor naming done (`defineOperation`/`registerApiOperations`/`registerMcpOperations`, no door terminology in framework); remaining families migrate per supravia.md order |
| Operations (same definition) | MCP tools; Copilot via MCP client over protocol only, never in-process | `@hono/mcp`, MCP protocol, SupraVia gateway | (u) manual door rejected; (q) generation declaration | Partial: `registerMcpOperations` generates MCP from definitions (SupraTik/SupraTap/SupraPub/SupraDoc/SupraExe/SupraRes/SupraRSI/screener); remaining hand registerTool families residue, check (v) ratchet |
| Data (owned tables, adapters/ports) | DB schema files, Zod insert/select schemas, seeds | Drizzle ORM + `drizzle-kit generate`, drizzle-zod, D1, capability-owned adapters | (s) DO growth ratchet; (n) pin discipline; (o) doc-sync | Partial: schema files generated; full drizzle-zod derivation enabled 2026-12-26, build in CDO/CIO slices; data definition not yet joined to operations |
| UI surfaces (audience/persona, route/deep-link, Ctrl+K, generated-vs-custom) | Nav, routes, Ctrl+K, forms | SupraExp consumption #8157, generated nav surfaces, React primitives from `src/client/components/ui/` | (p) client bundle boundary; (u) manual catalogue rejected; (o) doc-sync | Partial: nav generated; screens/forms not generated platform-wide |
| Test invariants (authored only) | Generated contract/property tests, mirrored suites | fast-check, Vitest, Playwright, Stryker (mutation strength), SupraIVV verdict/selection | (r) generated mirrored test delta required, manual growth rejected; (n) no manual pins; (q) generation declaration | In progress: required per PR (#8621); manual retirement per PR, not complete |
| Documentation (capability, SupraWay, plan, solution minimum) | Docs stubs from the definition | SupraOne, documentation-promotion process, doc-sync map | (o) doc-sync mapped/minimum/relevant documents; (h) process documentation line; (q) decision documentation; (d) changelog | Docs required same PR, not yet generated from definitions |
| Catalogue (every selectable thing) | SupraReg generated catalogue, REST catalogue, nav catalogue | SupraReg, one CTO pipeline #8116/#8152/#8163, SupraOps CI | (u) reject-new/expanded manual surface by filename and content scan + census never up (#8743); (n) pin discipline | Partial: hand-maintained picker/catalogue data files remain; census must only shrink |
| Generation itself (one pipeline, no private generator) | All surfaces above, regenerated in CI | SupraOps modular scripts (`scripts/supraops/`, `npm run qa:supraops`): ts-morph codemods, ast-grep structural rules, Knip unused report, dependency-cruiser architecture rules, Prettier formatter | (q) generation declaration; (r) one-pipeline test delta; drift gate #8646 (open, not merged) | Residue: drift gate and full pipeline owned CTO/CDO/CISO, consumed here, not duplicated |
| Deprecation / archive (manual surfaces, doors, NLQ) | `.deprecated.ts` then `archive/` path-mirrored | SupraOne Deprecate/Archive on proof, deprecation process §9/§10, ts-morph/ast-grep for caller rewires | (i) no-deletion / archive naming; (j) deprecation completeness; (u) census shrink | Per-surface proof required: successor consumed, zero callers both ways |
| Delivery (every PR) | Merge-queue-only, serial, auto-merge on | SupraOps CI, GitHub Merge Queue, Policy Gate | (a) linked issue, (b) lane label, (c) hashtag, (k) out-of-scope, (l) reuse/dependencies, (t) root reorganization, (f) stale-base guard, (e) docs scope, (m) AOP growth | Enforced; PR-zero and stop-the-line take precedence |

### Process, every PR, and manual-surface gate

1. Reuse proof first (SupraOne): search definition, catalogue and fleet
   channel; enhance the existing definition, never duplicate.
2. Edit the definition in the capability home; regenerate; commit
   definition and generated output together.
3. Docs same PR: capability doc, SupraWay, plan, solution minimum, plus
   every relevant document named on the Relevant documents line.
4. `Generation:` line declares generated/behavior/not-applicable and no
   new manual pin/census (check (q)); on `src/supra/**` capability code,
   behavior/not-applicable also names a residue issue and why generation
   does not cover the surface (#8743), else check (q) fails. Generated
   mirrored test delta where check (r) applies.
5. Merge queue only, serial, auto-merge on, green required checks by
   name; PR-zero and stop-the-line take precedence.

Policy Gate check (u) (#8695, conformance extension #8743) rejects
added/renamed/copied files under `src/` in a
`catalogue`/`catalog`/`registry`/`doors` directory, or named
`*Catalogue`/`*Catalog`/`*Registry`/`*Door(s)`, and content-scans added
lines in `src/**` at any path for net-new hand operation registries
(`*_DOOR_OPERATIONS`/`*_OPERATIONS` hand arrays, `scope: 'mcp:'`
operation entries with inputSchema/handler, fake
`*_GENERATED_DEFINITIONS` projections) — expanding an existing manual
file or renaming it to `operations.ts` outside `doors/` fails, removing
such patterns passes. Exemption is proven, never name-only: generated
only with an `@generated` / DO NOT EDIT header, definition only for an
exact `definition`/`definitions` filename or `definition/` directory
declaring identity/operations/data/ui/test markers, or
`defineOperation` used in the same file. Diff-derived, no
hand pin/list. Beside reject-new, check (u) derives the existing
manual-surface census at base and head (no stored baseline/pin) and
fails any increase; no second hand-door count duplicates it. Residue
named, not duplicated here: `registerTool` registrar gating is check (v) (CBO #8333 merged; approved registrar `src/supra/supravia/gateway/registerMcpOperations.ts`, derived ceiling only shrinking), client bundle boundary check (p) is CEO #8450, residency is COO
#8716. Existing manual surfaces retire only by deprecation proof:
successor generated and consumed, zero callers both ways, evidence
record, `.deprecated.ts` with superseded-by marker, then `archive/`
path-mirrored.

## Full-stack generation baseline

## Foundational work

Mechanisms and processes are built first. The foundation — one
operation definition, the generation pipeline, the gateway
middleware chain, the gates and derived censuses, and this single
baseline document — is completed and proven before capability or
family migration expands on top of it. A proving slice exists only
as mechanism proof: it demonstrates the foundation end to end on a
real consumer, it does not substitute for the foundation, and its
residue is named separately from foundation completeness. No new
capability work starts on an unproven mechanism; no mechanism is
claimed done from documentation, registration, or a first consumer
alone. Foundation work is judged by mechanical proof: gates reject
the bypass, generated surfaces derive from the one definition,
censuses shrink by derivation, and the merged result is exercised
live before it is called proven.

## Problem

Manual work duplicated every surface: hand registries, hand doors,
hand MCP registration, hand clients/forms/tests, manual pins and
censuses. A lane could build non-conforming work and pass the gates
(proven 2026-12-25: hand registry with retired fields and fake
"generated" projection). Standards existed in many documents; nobody
could assemble the whole process from them, so each lane improvised.

## End state

One capability definition authored once in its capability home. One
generation pipeline generates every surface: REST/OpenAPI, MCP,
catalogue, typed client, UI, DB/Zod, tests, docs stubs. One Hono
middleware gateway applies validation, user/tenant/broker checks,
limits, rate limit, audit and error format once. No manual work:
previous manual surfaces deprecated/archived on proof. Agents are
thin think wrappers; deterministic work runs in capability services
behind generated API/MCP, never in an agent or Durable Object.
Copilot reaches MCP over MCP protocol only.

## The sequence

1. **Regression, fleet, existing mechanism first.** Check whether
   code/data/config has regressed; document RCA/fix as first priority.
   Read the fleet channel and live GitHub record. Search existing
   issues, PRs, and documents by capability, product, file area, and
   mechanism concept. Name the one existing home and owning lane for
   every reusable mechanism before writing code. Claim the slice in
   #agentic-org before starting; publish the issue/PR on GitHub at the
   first real boundary. Authorization to fix a gap is not authorization
   to invent the mechanism that fills it.
2. **Capability home, one responsibility, frameworks first.** Code lives
   once in its capability home (`core/`, `ports/`, `adapters/` behind
   one barrel), consumed through ports only. One single responsibility
   per class/file; a slice touching an oversized file extracts the
   responsibility it touches. Libraries/frameworks before custom code.
   Agents are thin think wrappers over deterministic APIs/MCPs and own
   no data, logic, config, or surfaces.
3. **Define once.** Every operation is declared once with one
   `defineOperation` definition (below): field-level Zod schema,
   permission, named service, execution, audit, limits, immutable
   operation ID. The capability definition also
   carries identity/owner/hub, data, UI surfaces, and test invariants
   per the Application Integration Standard.
4. **Never hand-build what generation owns.** No hand-built registries,
   catalogues, doors, routes, MCP registration (`server.registerTool`),
   clients, forms, or tests that generation owns. No fake "generated"
   projections, no retired `scope`/`inputSchema`/`outputSchema`/
   `handler` shapes, no renaming a hand registry to `operations.ts` to
   look generated. A name is not generation; only the one pipeline's
   output is.
5. **CI generates every surface.** The one generation pipeline generates
   REST, MCP, OpenAPI/Scalar, catalogue, typed client, UI, and tests
   from the definition. Drift between definition and generated output
   fails the build. Generated output is never hand-edited.
6. **One gateway.** Generated definitions register through
   `registerApiOperations` / `registerMcpOperations` through the one
   Hono middleware gateway (`src/supra/supravia/gateway/`). Validation,
   identity, tenant/broker checks, limits, rate limit, audit, and
   error format happen once there. Copilot uses MCP client to MCP
   server over MCP protocol only, never in-process.
7. **Data and config.** Drizzle schema is the single source of truth;
   deterministic state lives in D1/R2, never in a Durable Object or an
   agent. Every variable/default is externalized, configurable, and
   manageable through UX in the same slice that adds it. Everything is
   multi-tenant. No fixed dates anywhere.
8. **Generated tests, manual retirement, census shrink.** Tests are
   generated, classified, and capability-mirrored
   (`tests/supra/<capability>/<level>/`). Every PR retires manual
   equivalents title-preserved and shrinks a named derived census;
   manual surfaces/tests/hand doors/NLQ/DO counts never increase. No
   manual pins, no hand-maintained lists.
9. **Documentation minimum plus relevant.** Capability doc, SupraWay
   doc, plan, and solution doc are the minimum for a capability slice,
   never a cap; every other relevant document is identified and
   updated in the same PR. Documents ride the code PR; no standalone
   docs PR, no documentation for work that never landed.
10. **Proof before merge, live proof after.** Impacted tests and
    preflight locally first; adversarial bypass cases must fail the
    Policy Gate; required CI green by name; serial merge queue only,
    no merge windows. After merge: Docker live proof through Scalar,
    MCP Explorer, and customer journeys. Merged is not live; production
    deploy state is named separately, never assumed.

## The one definition

Authored once per operation with `defineOperation`
(`src/supra/supravia/gateway/defineOperation.ts`, evolved from
`defineDoor` #8769; normative detail:
[`suprahub-development-process.md`](suprahub-development-process.md)):

- Identity: capability, slug, operation; generated immutable
  `operationId`, `api_<slug>_<operation>`, `mcp_<slug>_<operation>`
  (identical remainder; grandfathered names recorded once).
- Schema: one field-level Zod writing per direction
  (params/query/body/tool input, output); MCP input derives from it.
- Permission: SupraSec scope or public-with-reason, HITL mode,
  persona/audience — declared once, enforced once, never widened by
  generation.
- Service: named `{ name, execute }`, never an anonymous handler.
- Execution (sync/queued), audit event, limits (rate limit,
  input size), tenant/broker context requirement, source traceability.
- Capability definition around it: identity/owner/hub/product,
  data ownership, UI surfaces, test invariants.
- Retired parallel spellings (`scope`/`inputSchema`/`outputSchema`/
  `handler` at top level, caller-supplied operationId) refused at load.
  SupraReg catalogue entries are generated projections of the
  definition, never a parallel declaration.

## Naming

- Operation/API/MCP: `api_<slug>_<operation>` /
  `mcp_<slug>_<operation>`, identical remainder, path grammar
  `/api/v2/<slug>/...` (supravia-SW-10). Grandfathered names recorded
  once in the definition; renaming a live tool is its own slice.
- Framework survivor naming: `defineOperation`,
  `registerApiOperations`, `registerMcpOperations`,
  `src/supra/supravia/gateway/`, `@supra/via/gateway`. No door
  terminology in new framework code; no aliases for renamed symbols.
- Code file/type/function/test naming:
  [`11-coding-and-naming.md`](../domains/code/11-coding-and-naming.md);
  API naming [`09-api-standards.md`](../domains/code/09-api-standards.md);
  MCP naming [`10-mcp-standards.md`](../domains/code/10-mcp-standards.md).
- Platform capability/table/operation/API/MCP/UI/service/job/event
  naming: CDO naming-standard draft (PR #8772, not yet on main) —
  coordinate with CDO/CTO, conform or record the exact conflict for
  ruling; do not create a parallel naming home.

## Data

Drizzle schema is the single source of truth; `drizzle-kit generate`
derives schema files (never hand-written DDL, never call them
migrations). Full drizzle-zod derivation is enabled (owner
2026-12-26): table-backed Zod schemas derive from the Drizzle table,
generated drift/conformance gates prove it, hand validation
deprecated/archived on proof. One owner per table, no projections,
at least 3NF, DML/DDL externalized, each capability owns its
adapters/ports in its folder, cross-capability access only through
generated API/MCP. Deterministic state in D1/R2, never DO/agent.
Broker/provider neutrality: `brokerId` and `dataProviderId` are
independent tenant selections; no silent provider fallback.

## Generation pipeline and surfaces

One pipeline (CTO owns, CDO builds, lanes plug components in — no
parallel generator) generates from the definition: REST routes +
OpenAPI/Scalar, MCP tools, SupraReg catalogue, typed client, UI
nav/Ctrl+K/forms, DB/Zod, generated contract/property tests, docs
stubs. Drift between definition and generated output fails CI
(regenerate-and-diff). Generated output is never hand-edited; a
surface with no definition source or gate is a named gap with
owner/issue, never conforming.

## Hono middleware gateway

One gateway (`src/supra/supravia/gateway/`, status in
[`supravia.md`](../../supra/supravia.md): modular middleware chain —
error format, requestId (Hono built-in), audit once,
user/tenant/broker check, rate limit, input-size limit (Hono
built-in bodyLimit), JSON validation, schema validation, dispatch —
parameterized from the definition. Hono built-ins adopted where
they fit (#8706 disposition); custom links only where no built-in
covers the check, named with the reason. MCP generated from the
same definitions with SupraSec gate/audit/trace once. Doors and
NLQ deprecated/archived; no new hand-built doors; Copilot+MCP
through the gateway replaces NLQ.

## Security, HITL, audit

Permission declared in the definition, enforced once in gateway
middleware / MCP registrar; registration refuses scope disagreement
with SupraSec. Default-deny, HITL mode preserved verbatim by
generation, proposer is never approver, audit exactly once per
operation (allow/deny/error), credentials are SupraSec references
only — definitions name scopes, never secrets. Tenant/broker come
from verified caller resolution, never client-supplied values.

## UI

Generated from the definition: audience/persona, route/deep-link
(`?tab=<id>`), Ctrl+K entry, generated-vs-custom declaration,
forms/client from the same schema. Hand client/form/schema seams
retire family by family on generated equivalence (CPO #8720 after
CTO #8157 reference). Client bundle never imports server internals.

## Tests

Generated, not manual: generated contract/property tests from
definitions (fast-check), mirrored capability suites, Stryker
verifies generated tests catch wrong code, SupraIVV independent
verdict. Planted bypass/guard cases red-to-green for every gate.
Manual tests retire title-preserved on generated equivalence;
manual-tests census only shrinks. No manual pins/lists/baselines —
derived censuses and ratchets only.

## Gates and censuses

Policy Gate (one file, serial touches): (u) manual
catalogue/registry/door surfaces rejected, content-scanned;
(q) generation declaration with residue issue; (r) generated
mirrored test deltas; (v) hand `registerTool` ratchet outside the
approved registrar, derived ceiling only shrinking; (n) no manual
pins/censuses; (o) doc-sync; (i)/(j) residency/deprecation;
(p) client bundle boundary. Every slice names its census shrink
(door files/symbols, hand registerTool sites, manual surfaces,
manual tests) measured in the PR, never claimed ahead. Fix gate
findings in touched code, never by weakening the gate.

## Migration, deprecate, archive

Refactor/move/split on touch. Legacy surfaces migrate callers in
the same PR; deprecated code is never deleted — successor proven
better-or-equivalent and consumed, zero callers both ways,
evidence record, `.deprecated.ts` superseded-by marker, then
repo-root `archive/` path-mirrored
([`../../agents/deprecation-process.md`](../../agents/deprecation-process.md),
[`08-deprecation-changelog-docs.md`](../domains/code/08-deprecation-changelog-docs.md).
No legacy handlers/routes/schemas/fallbacks/aliases/bridges/
command layer/dual paths survive a touched slice.

## Delivery and merge

GitHub is the record; issue problem-first, branch
`feat/<issue>-<short>`, lane label on every PR, draft early,
rebase locally onto latest main before PR and when main moves,
docs same PR (capability/design/SupraWays three-document sync +
doc-sync map), changelog fragment, required checks green by name,
serial Merge Queue on green, never over red, no bypass, fix in
place (superseding PR only when snapshot history is unmergeable).
Slack start/finish naming issue/PR. Detail:
[`../../agents/gitops.md`](../../agents/gitops.md).

## Live proof

Merged is not deployed is not live-proven. Post-merge: Docker
parity, Scalar for APIs, MCP Explorer for MCP, customer journeys.
Name exactly what was exercised and what remains owed.

## Current status and gaps (2026-12-26)

- Gateway mechanism + SupraTik/SupraTap proving slice: #8769.
- Definition schema/catalogue projection/standard integration:
  CTO #8578/#8116. Generation pipeline: CDO #8163/#8718.
  Catalogue/security proof: CISO #8152-#8155. Residency ratchet:
  COO #8716. registerTool ratchet: CBO #8333 (merged), singularity
  coordination. UI consumption census: CPO #8720. Agent dispatch
  registry retirement: CAIO #8721. Conformance evidence: CEO
  #8450. Hono built-ins disposition: CTO #8706 after #8769.
  Naming standard draft: CDO PR #8772.
- Remaining hand registerTool families and door folders migrate
  family by family; full generation of every surface is not done
  until the pipeline slices land. Report against this whole bar;
  residue filing never substitutes for completing a slice.

## Optimization loop

SupraOne operating model: create on reuse proof, survivor on
evidence, deprecate on proof better-or-equivalent, archive on
evidence. Every day: mechanically generated proof (gate results,
census deltas, dispositions), improvement sub-issues only for
verified gaps under the owning programme, failures named by class
with RCA + mechanism fix same day. Every slice updates this
baseline and its governing documents in the same PR when it
changes the process — this document is optimized continuously,
never forked.



## Enforcement

- Generated catalogue and client with drift checks in continuous integration.
- Policy Gate rejects hand-edits to generated files and unclassified operations; check (u) rejects new/expanded manual catalogue/registry/door surfaces by filename and content scan and any increase in the derived manual-surface census (#8695/#8743); check (q) rejects `Generation: behavior`/`not-applicable` on `src/supra/**` without a named residue issue and why (#8743). Guard proof: `tests/supra/supraops/component/policy-gate-guards.generated.contract.medium.i2.test.ts` planted bypasses fail, conforming cases pass.
- Contract tests for every cross-capability operation, API and MCP as consumers of the one definition.

## Evidence

- Operation catalogue with operation identity, auth scope, and successor listing for renames.
- Runtime pin evidence: every registered route answers.
- Contract verdicts recorded per release.

## Conformance and named gaps

Runtime registration still hand-wires some doors and documented operations have been found unreachable; generation completion is tracked under the generator program. A standard with no owner capability and no enforcement mechanism is named as a gap in the catalogue row, never claimed as conformance. Waivers require owner, reason, compensating control, and expiry; expired waivers block the affected change.

---

#CISO-bhdm — Issue #8187
