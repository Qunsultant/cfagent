---
type: standards
hub: platform
owner: COO-spr9
status: active
issue: "#8773"
---

# SupraHub Development Process

The one single baseline document for building a full-stack SupraHub
solution with full generation. Everybody builds from this document and
continues to optimize it: a verified improvement updates this document
in the same PR as the code or gate that proves it, never in chat alone
and never as a parallel process document. Moved here from
`docs/agents/` (owner direction 2026-12-26, #8773; originally #8757,
PR #8759) — it is a standard, not an agent document. This is the exactly one baseline document. Governing documents below
keep normative detail in their domain and link here for the process;
they are not second baselines, and no `full-stack-generation-standard`
or other parallel baseline document is created — its substance belongs
here or in the owning standard it details. Where a governing
document wins its domain, this document is corrected in the same PR
that proves the disagreement.

## Problem

- One capability was hand-written many times: table schema, validation
  schema, API route, MCP tool, catalogue entry, client, UI form,
  tests, docs, permissions. Each copy drifts, renames land in one
  surface and not the others, and aliases accumulate to paper over it.
- A lane could build manual work — hand registries, fake "generated"
  projections, hand `server.registerTool` — and still pass the gates.
  That is how hand doors bypassed the one definition.
- The process was spread across AGENTS.md, the process index, the
  Application Integration Standard, SupraVia, SupraOne, gitops, the QA
  standard and CI/CD docs, with no one document stating the baseline.

## End state

A builder writes **one definition plus the business service** in the
owning capability home. Every other surface — API, MCP, OpenAPI/Scalar,
catalogue, typed client, UI, tests, documentation entries — is
generated from that definition by the one pipeline, served through the
one Hono middleware gateway, and mechanically checked. Anything
hand-written beside the definition fails CI. A surface with no
definition source or no gate rejecting its manual form is a named gap
with an owner and an issue, never a silent manual build.

## Mechanisms and processes first

Mechanisms and processes are built first, before capability expansion.
The sequence for every programme is: (1) this baseline and its gates,
censuses and generation pipeline land and prove red-on-bypass /
green-on-conformance; (2) existing manual families migrate under those
mechanisms, family by family, census strictly down; (3) only then new
capability build expands, scaffolded from the definition through the
mechanisms. No capability slice expands ahead of the mechanism that
governs it, and no lane invents a parallel mechanism while waiting:
it claims the unbuilt mechanism, posts in #agentic-org, and builds it
in serial Merge Queue order coordinated with the mechanism owners.

## Foundational work

The foundation is built in this order, each mechanism proven before
capabilities expand on it. Proving slices exist only as proof of the
mechanism; capability migration follows mechanism proof, never the
reverse.

1. **One definition.** A single operation definition per operation in
   its capability home, carrying identity, schema, permission,
   service, execution, audit, UI and test invariants. Every surface
   derives from it; no second authored shape exists.
2. **One generation pipeline.** A single registry and runner generate
   every surface from the definition, with drift detection in
   continuous integration. No private generator, no hand-edited
   generated output.
3. **One Hono middleware gateway.** A single modular middleware chain
   owns validation, identity, tenant and broker checks, limits, rate
   limiting, audit and error format, parameterized from the
   definition, for both API and MCP registration.
4. **Catalogue generation.** The platform catalogue is generated from
   definitions: one registry, one identity per selectable thing, one
   validating reader, one resolution path.
5. **Naming mechanism.** Names are derived mechanically from slug,
   entity and operation under the naming standard; hand-carried names,
   aliases and duplicate spellings are rejected.
6. **Data foundation.** Capability-owned tables and adapters, schema
   and validation derived from the data definition, externalized
   DML/DDL, one owner per table, generated API/MCP as the only
   cross-capability data path.
7. **UI generation.** Navigation, routes, forms and sections generated
   from the definition and consumed through the generated client;
   custom presentation only where it earns its place.
8. **Generated tests.** Contract, property and mirrored suites
   generated from authored invariants, with independent verification
   of equivalence when manual tests retire.
9. **Gates and censuses.** Derived censuses for manual surfaces,
   manual tests, hand registration, legacy routes and residency;
   ratchets that only shrink; planted bypass and drift cases that
   must fail in continuous integration before a gate is claimed.
10. **Security foundation.** Permission, human approval and audit
    declared in the definition and enforced once at the gateway,
    default-deny, identical semantics on every surface.
11. **Residency and deployment.** Deterministic capability code in its
    home behind its barrel, agents as thin wrappers, no deterministic
    work in an agent or Durable Object, deployment proven in Docker
    before any live claim.
12. **Legacy exit.** Every replaced manual or legacy surface exits by
    proof: successor generated and consumed, zero callers in both
    directions, evidence record, deprecation marker, path-mirrored
    archive. Nothing is deleted outright; nothing legacy is kept
    alive by alias or bridge.

Proof per mechanism is uniform: generated output committed with the
definition, planted bypass or drift failing continuous integration,
derived census delta named, required checks green by name, serial
Merge Queue, and Docker, Scalar and MCP Explorer live proof after
merge. Merged is not live-proven, and deployed state is always named
separately.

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
   responsibility it touches. Gang of Four, SOLID and GRASP patterns
   name the structure; libraries/frameworks before custom code. Agents
   are thin think wrappers over deterministic APIs/MCPs and own no
   data, logic, config, or surfaces. Fully off Durable Objects:
   nothing calls a DO; DO code exits by deprecation proof.
3. **Define once.** Every operation is declared once with one
   `defineOperation` definition in the owning capability (section
   below). No second authored shape: the SupraReg catalogue entry is a
   generated projection of the definition, never a parallel
   declaration.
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
   `registerApiOperations` / `registerMcpOperations` and the one Hono
   middleware gateway. Validation, identity, tenant/broker checks,
   limits, rate limit, audit, and error format happen once there,
   parameterized from the definition. Copilot uses MCP client to MCP
   server over MCP protocol only, never in-process. Hand-built doors
   (`defineDoor`, `registerDoors`) are deprecated names: the survivor
   mechanism is the gateway operation definition, coordinated in
   #8769 with CTO review.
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

One `defineOperation` per operation, in the owning capability folder,
carrying everything generation and the gateway need:

- **Identity:** immutable operation identity (consumers bind by it, so
  a rename has no consumer effect), capability slug, entity, operation
  verb, owner lane, hub, SupraOne identification.
- **Schema:** one field-level Zod input/output schema per operation —
  no JSON schema work, no second validation shape.
- **Permission:** scope, HITL requirement with proposer ≠ approver,
  default-deny, exact operation identity on allow and deny.
- **Service:** named service behind its port; the definition declares,
  the service executes; deterministic code never calls agentic code.
- **Execution:** sync or queued, limits, rate limit, idempotency,
  pagination, error format — enforced once by gateway middleware.
- **Audit:** SupraAud record on allow and deny, identical API/MCP
  semantics.
- **UI:** field labels, form/section fields and route identity for the
  generated SupraExp surface; custom components only where
  presentation earns it.
- **Test invariants:** authored invariants only; contract, property
  and mirrored suites are generated from them.

## Naming

Naming follows the one naming standard — CDO draft
`docs/architecture/standards/naming-standard.md` in PR #8772, fleet
feedback via the document — covering capability, table, operation,
API, MCP, UI, service, job and event, mapped as slug + entity +
operation generating every surface name. Settled today and not
reopened by the draft:

- API and MCP names derive from the one definition:
  `api_<slug>_<operation>` / `mcp_<slug>_<operation>`, identical
  remainder, underscore separator, short capability slug (for example
  `api_tik_*` / `mcp_tik_*`, `api_tap_*` / `mcp_tap_*`).
- Grandfathered live names (for example SupraPub `pub_*`) are recorded
  once in the definition, never renamed casually and never aliased.
- Resource paths follow the SupraVia resource-path grammar
  (supravia-SW-10): generated from the typed resource declaration
  under `/api/v2/<slug>/...`, method carries the verb.
- Code file/type/function/test naming follows
  `docs/architecture/domains/code/11-coding-and-naming.md`; branch,
  issue and PR naming follows gitops/deliver rules
  (`feat/<issue>-<short-description>`).

Recorded conflicts for CDO/CTO ruling in PR #8772, not silently
adopted: the draft's full-slug examples (`api_supratap_list_datasets`)
against settled short slugs (`api_tap_*`); its branch example
(`feat/supratap-dataset-list`) against the delivery branch rule; its
kebab file naming against the code naming standard
(`camelCase.ts` / `PascalCase.tsx`). Until ruled, settled naming
above governs new work.

## Data

- Drizzle table definition in the owning capability folder is the
  table truth; one owner per table, no projections or copies, 3NF
  minimum, DML/DDL externalized, nothing DML/DDL in code.
- Full drizzle-zod derivation (owner enabled 2026-12-26): validation
  schemas derive from the canonical table, pick/omit/extend inside
  the one definition, never the raw stored row; table-less operations
  use plain Zod. Implemented once in the SupraOps generation pipeline
  (#8163); capabilities do not import drizzle-zod directly. Generated
  drift/conformance gate; hand validation exits by deprecation proof.
- Schema files are generated by drizzle-kit into
  `src/data/migrations/` — call them schema files, not migrations; no
  hand-written DDL, no rows copied on a move.
- Each capability owns its data adapters/ports in its folder; other
  capabilities consume generated API/MCP through the gateway only.
  SupraTap is the one data ingress; no direct providers.
- Broker/provider neutrality: `brokerId` and `dataProviderId` are
  independent tenant selections; no silent provider fallback.

## Generation pipeline and generated surfaces

One pipeline, one registry/runner (`gen:all` / `gen:check`), owned by
CTO (#8116 single owner), built by CDO (#8163), catalogue/census/
barrels module by CISO (#8152–#8155), consumed by every lane. No
parallel generator, definition, gateway or gate. From the one
definition it generates:

| Surface   | Generated artifact                                   |
| --------- | ---------------------------------------------------- |
| API       | Hono route + OpenAPI operation, Scalar docs page     |
| MCP       | MCP tool registration through the gateway registrar  |
| Catalogue | SupraReg entry derived from the definition           |
| Client    | Typed client consumed by UI, Copilot, capabilities   |
| UI        | SupraExp form/section fields from the field schema   |
| Tests     | Contract, property and capability-mirrored suites    |
| Docs      | Document index entries; capability/SupraWay sync     |
| Data      | Schema files and drizzle-zod validation derivation   |

`gen:check` in CI fails on drift, stale generated output, or a
hand-edited generated file. Planted drift must fail before the
pipeline is claimed proven.

## One Hono middleware gateway

Doors and NLQ are deprecated/archived, replaced by one Hono middleware
gateway built once, lossless and additive (#8769, under #8167).
Modular, externalized, parameterized — Gang of Four / SOLID / GRASP,
never a monolithic register. Middleware owns once, parameterized from
the definition: validation, user/tenant/broker checks, limits, rate
limit, audit, error format. Hono built-ins are adopted where they fit
(CTO #8706 disposition after the mechanism lands); custom middleware
names why a built-in does not fit. Copilot reaches MCP over protocol
only. SupraTik and SupraTap are the proving slice; family migration
order and status live in `docs/supra/supravia.md`.

## Security, UI, tests

- **Security:** permission, scope and HITL are declared in the
  definition and enforced by SupraSec/SupraAud through the gateway —
  default-deny, exact identity, audit allow and deny, credentials as
  references only, no generated bypass.
- **UI:** third generated surface. SupraExp renderer consumes the
  generated client and field schema; surfaces registered once,
  identity from SupraWho, enforcement by SupraSec, audit by SupraAud.
  UX URLs are `?tab=<id>` on the app; never API URLs to the user.
- **Tests:** generated contract/property/mirrored suites (#8714 →
  #8715), fast-check, Vitest, Playwright, Stryker mutation strength,
  SupraIVV independent verdict. Manual tests retire title-preserved;
  the manual-test census only shrinks.

## Gates and censuses

Mechanisms first: a standard without a gate is a named gap. The one
Policy Gate rejects hand registries/catalogues/doors, fake generated
definitions, hand `registerTool`, manual pins/lists/baselines, and
Generation-declaration abuse; derived censuses — manual surfaces,
manual tests, hand doors, NLQ files/callers, DO bindings/classes/
callers — are computed base-versus-head, never increase, and shrink
on touch or the PR names mechanically-none with a verified Ratchet
declaration. Adversarial bypass fixtures must fail red before the
gate is claimed green. Waivers require owner, reason, compensating
control and expiry; expired waivers block.

## Entire generation process and pipeline

The entire generation process is documented here, end to end, in one
place. The naming standard remains a separate standard and is the
source that helps define exactly what can be generated: every named
thing in its categories is a generated layer below, derived from the
one definition, never hand-carried.

Pipeline stages, in order, for every capability and every change:

1. **Author.** Edit only the definition, the business service behind
   its port, and capability data adapters. Nothing else is authored.
2. **Validate definition.** Schema, identity, naming, permission,
   service, execution, audit, UI and test invariants are checked as
   one definition; an incomplete definition fails before generation.
3. **Generate.** The one pipeline registry/runner generates every
   layer in the table below from the definition and the naming
   standard categories, in dependency order: identity and catalogue,
   data and validation, API and MCP, client and UI, tests, docs,
   observability and operations artifacts.
4. **Drift check.** Regeneration in continuous integration must
   reproduce the committed generated output exactly; drift, stale
   output or a hand-edited generated file fails.
5. **Gate.** Policy Gate and censuses reject every manual form in the
   table; touched manual census shrinks strictly or proves
   mechanically none.
6. **Register and serve.** Generated API/MCP operations register
   through the one Hono middleware gateway; catalogue, client and UI
   consume the same generated identity.
7. **Prove.** Generated tests, planted bypass/drift failure, required
   checks green by name, serial Merge Queue, then Docker, Scalar and
   MCP Explorer live proof. Merged is not live-proven.
8. **Retire.** Replaced manual forms exit by deprecation proof and
   path-mirrored archive; censuses record the shrink.

### Generated layers

| Layer | Definition source | Generated artifact | Naming rule | Gate / census | Manual form retired | Owner / gap |
| ----- | ----------------- | ------------------ | ----------- | ------------- | ------------------- | ----------- |
| Capability, hub | Capability definition identity | Registry entry, placement, barrel | Naming standard: capability/hub | Residency census, catalogue gate | Hand placement lists | CEO/CTO |
| Table, column | Data definition | Schema files, validation derivation | Naming: table/column | Drift check, hand-schema census | Hand DDL, hand Zod | CDO/CIO |
| Operation | Operation definition | API + MCP + catalogue + client | Naming: operation, slug+entity+operation | Manual-surface census | Hand registry | CTO/CFO |
| File, folder, document | Capability/definition identity | Homes, document indexes, docs stubs | Naming: file/folder/document; code naming standard | Generated index stale check, doc-sync | Hand indexes | CEO/COO |
| Config, setting, env | Definition/config declaration | Externalized config, UX setting | Naming: config/setting/env | No-hardcoding gate | Hardcoded defaults | Capability owner |
| Permission, role, identity | Definition permission | Scope, role, principal registry | Naming: permission/role/identity | Security proof, default-deny | Hand scope lists | CISO |
| API, endpoint | Operation definition | Hono route, OpenAPI, Scalar | Naming: API/endpoint, identical remainder | Hand-door census | Hand routes | CFO/CTO |
| MCP | Operation definition | MCP tool via gateway registrar | Naming: MCP, identical remainder | registerTool ratchet | Hand registration | CFO/CBO |
| Client | Operation definition | Typed client | Naming: generated client | Bundle boundary, drift | Hand client/types | CTO/CPO |
| Test | Test invariants | Contract/property/mirrored suites | Naming: generated test | Manual-test census strictly down | Hand tests/pins | CTO/CISO |
| Issue, PR, branch | Delivery declaration | Issue/PR/branch identity | Naming: planning/delivery; delivery rule governs branch form | Delivery gates | Ad-hoc naming | Owning lane |
| Migration, seed | Data definition | Schema files, seed artifacts | Naming: migration/seed | Drift check | Hand schema files | CDO |
| UI route/component | UI fields in definition | Nav, route, form, section | Naming: UI route/component | Manual UI seam census | Hand forms/nav lists | CPO |
| Service, job, schedule, workflow | Service/execution declaration | Service binding, job/schedule/workflow registration | Naming: service/job/schedule/workflow | Dispatch registry census | Hand dispatch registries | CAIO/COO |
| Queue, topic, event | Event declaration | Queue/topic binding, event schema | Naming: queue/topic/event | Schema validation gate | Hand event shapes | CTO |
| Exception, error, message | Outcome declaration | Error/message catalogue entries | Naming: exception/error/message | Outcome catalogue gate | Raw throws/messages | CISO/CTO |
| Metric, log, trace, cache | Observability declaration | Metric/log/trace/cache identity | Naming: metric/log/trace/cache | Observability census | Hand observability names | CISO/COO |
| Catalogue, report, export | Definition identity | Catalogue entry, report/export artifact | Naming: catalogue/report/export | Manual catalogue census | Hand catalogue/report lists | CISO/CDO |
| Deployment, infrastructure | Deployment declaration | Environment/release/workflow artifacts | Naming: deployment/infrastructure | Deployment gate, Docker proof | Hand deployment config | COO/CDO |
| Performance | Budget declaration | Budget checks, load artifacts | Naming: performance | Performance gate/census | Unbudgeted surfaces | CDO/COO |
| Observability, operations | Operations declaration | Alerts, runbooks, incident identity | Naming: observability/operations | Operations census | Hand runbook/alert lists | COO/CISO |
| Registry | Definition identity | One-Way registry entry, generated index | Naming: identity/registry | Catalogue/registry gate | Hand registries | CTO/CISO |
| Security | Permission/HITL/audit declaration | Gateway enforcement, audit records | Naming: permission/role | Security proof consumer | Per-surface auth wrappers | CISO |
| Data | Data definition | Tables, adapters consumed via generated API/MCP | Naming: table/column | Residency/data census | Cross-capability table reads | CDO/CIO |

### Applicable standards in the generation process

Standards remain separate, applicable and part of the process, linked
not consolidated. Each applies at the pipeline stage named:

| Standard | Layer generated | Pipeline stage | Gate / census | Owner |
| -------- | --------------- | -------------- | ------------- | ----- |
| Naming | Every named layer above | Author, generate | Naming conformance, hand-name census | CDO |
| Organization/layout | Capability/folder/file homes | Author | Residency census | CDO/COO |
| Generation | All generated surfaces | Generate, drift check | Drift gate, manual-surface census | CDO/CTO |
| Performance | Budgets, load artifacts | Validate, prove | Performance gate | CDO |
| Deployment/infrastructure | Deployment artifacts | Register, prove | Docker proof | CDO/COO |
| Data | Tables, validation, seeds | Generate | Drift, hand-schema census | CDO |
| Identity/security | Permission, role, audit | Validate, serve | Security proof | CISO |
| UX/accessibility | UI route/component/form | Generate | UI seam census | CPO |
| Quality assurance | Generated tests | Generate, prove | Manual-test census | CISO |
| Observability | Metric/log/trace/alert | Generate, serve | Observability census | CISO |
| Operations/release | Runbook, release, incident | Prove, retire | Operations census | COO |
| Documentation | Docs, indexes | Generate, gate | Doc-sync, index stale check | CISO/CEO |
| Enterprise architecture | Hub/capability placement | Author | Placement census | CEO |
| Agentic AI | Agent dispatch surfaces | Generate, serve | Dispatch registry census | CAIO |
| Business/requirements | Capability/product identity | Author | Definition completeness | Owning lane |
| Privacy/regulatory | Data classification, retention | Validate, serve | Privacy gate | CLO |
| Supply chain | Dependency artifacts | Generate, gate | Dependency review | COO |
| Portable SQL | Data access dialect seam | Generate | Dialect-seam rules | CDO |
| Technology-agnostic | Definition vs technology binding | Author, generate | Standard conformance | CTO |
| Code standards | File/type/function/test naming, API/MCP/design/structure rules | Author, generate | Code census, architecture rules | CTO |

## Mechanical enforcement, surface by surface

Previously manual work is not retired by instruction; it is retired by
a generated successor, a derived census that only shrinks, and a gate
that rejects the manual form. A new capability is scaffolded from its
definition only — the generator creates the surfaces below, and a
hand-written surface fails the named check. Every PR touching a manual
surface shrinks its derived census strictly, or proves mechanically
none with a verified Ratchet declaration. No manual pin, list or
baseline anywhere: every census is derived from the tree base-versus-
head. Waivers require owner, reason, compensating control and expiry;
an expired waiver blocks the change.

| Surface | Manual form (rejected) | Generated successor | Derived census | Gate rejecting manual form | Deprecate/archive proof | Owner / issue |
| ------- | ---------------------- | ------------------- | -------------- | --------------------------- | ----------------------- | ------------- |
| Catalogue / registry | Hand `*_OPERATIONS` registry, fake `*_GENERATED_DEFINITIONS` | SupraReg projection of `defineOperation` | Manual-surface census, content scan `src/**` | Policy Gate (u); (q) generation declaration | Successor consumed, zero callers both ways, `.deprecated.ts`, `archive/` path-mirrored | CTO #8116, CISO #8152–#8153 |
| API route | Hand route/handler, hand OpenAPI | Gateway `registerApiOperations` from definition | Hand-door census | (u), (q), gen:check drift | Same proof; consumers migrate same PR | CFO #8769, CTO #8578 |
| MCP tool | Hand `server.registerTool`, `registerDoors` families | Gateway `registerMcpOperations` from definition | registerTool census, shrinking ceiling | (v) approved-registrar ratchet, (u) | Same proof; no aliases | CFO #8769, CBO #8333 |
| Client | Hand client/types copied from schema | Typed client generated from definition | Hand client seam census | (p) client bundle boundary, gen:check | Same proof | CTO #8157, CEO #8450 |
| UI | Hand form/fields duplicating schema | SupraExp generated form/section | Manual UI seam census | (u), (q), doc-sync | Same proof | CPO #8720 |
| Data / validation | Hand Zod duplicating table, hand DDL | Drizzle table + full drizzle-zod derivation, generated schema files | Hand-schema census | gen:check drift, (q) | Same proof; no rows copied | CDO #8163, CIO slices |
| Tests | Hand tests, manual pins/lists | Generated contract/property/mirrored suites | Manual-test census strictly down | (r) generated delta, (n) no manual pins | Title-preserved retirement on generated equivalence | CTO #8714 → #8715, CISO SupraIVV |
| Docs | Hand index, stale restatement | Generated document indexes, doc-sync map | Unindexed/stale document census | doc-sync check (o), generated index stale check | Move with references updated; old home removed | CEO index, COO process |
| Residency | Deterministic code in agent/DO, wrong folder | Capability home behind barrel, gateway consumption | Residency census | Residency ratchet | Zero DO callers both ways, archive proof | COO #8716 |
| NLQ / command layer | NLQ routes, legacy command handlers | Copilot + MCP through gateway, generated operations | NLQ/command census | (u), dependency-cruiser no-nlq/no-legacy-command | Same proof | CPO #7793, CFO #8769 |
| Security | Hand scope lists, per-door auth wrappers | Definition permission enforced by gateway/SupraSec | Hand security surface census | (u), SupraSec proof consumer | Same proof; audit allow+deny proven | CISO #8154–#8155 |

Honest gaps where the gate does not yet cover the surface, named not
hidden: MCP generation platform-wide and the full gateway middleware
chain are building in #8769; catalogue generation and drift proof in
#8116/#8152; generated client/UI consumption in #8157/#8720; residency
ratchet in #8716; conformance evidence in #8450; naming-standard
conflicts in PR #8772. Until each lands, that surface is a named gap
with the owner above — new manual work there still shrinks on touch
and never increases the census.

## Migration, deprecation, archive

Family by family, consumers migrate in the same PR as the rename or
migration. Deprecated code is never deleted: successor proven
better-or-equivalent and consumed, zero callers both ways, evidence
record, rename to `*.deprecated.ts` with a superseded-by marker, then
repo-root `archive/` path-mirrored. No aliases, bridges, fallbacks or
legacy routes kept alive. Refactor, move and split on touch; Policy
Gate findings in touched code are fixed in the code, not in the gate.

## Delivery and live proof

Existing work merged and closed before new work. One issue, one
branch `feat/<issue>-<short-description>`, draft PR early, lane label
on every PR, local rebase onto latest main before opening and whenever
main moves, preflight with the repo Node version, required checks
green by name, serial Merge Queue only — no merge windows, no parallel
enqueue, never over red, never direct to main. Slack start/finish in
#agentic-org naming issue/PR. After merge: Docker parity, Scalar for
APIs, MCP Explorer for tools, customer journeys. Merged is not
deployed and not live-proven; deploy state is named separately.

## Ownership, status, gaps

| Slice                                         | Owner / issue                                |
| --------------------------------------------- | -------------------------------------------- |
| Generation platform, definition, standard     | CTO — #8116, #8578, #8157, #8714 → #8715     |
| Hono middleware gateway mechanism             | CFO — #8769 under #8167; CTO review, CBO     |
| Generation pipeline, naming standard          | CDO — #8163, #8718, PR #8772                 |
| Catalogue/census/security proof               | CISO — #8152 → #8153 → #8154 → #8155        |
| Residency ratchet, consumer/Docker proof      | COO — #8716; SupraTik/SupraPub consumers     |
| Generated UI consumption                      | CPO — #8720 after #8157                      |
| Manual dispatch registry retirement           | CAIO — #8721                                 |
| Generated census, registerTool ratchet        | CBO — #8719, #8333                           |
| Conformance evidence mechanism                | CEO — #8450; standards index owner           |
| Proof-close, deprecation evidence             | CLO                                          |
| Owned-table/schema slices                     | CIO with CDO                                 |

Status is verified live on GitHub, never repeated from this document:
a draft, a filed issue or a merged docs change is not implemented.
Named gaps today include the gateway middleware chain and MCP
generation (#8769), definition-schema alignment (#8578), catalogue
generation (#8152), naming-standard conflicts (PR #8772), and stale
door terminology in capability documents, each with the owner above.

## Optimization loop

SupraOne is the operating model: Create on reuse proof, Survivor on
evidence, Deprecate on proof better-or-equivalent, Archive on
evidence. The daily duty proves SupraOne with mechanically generated
proof — gate results, census deltas, dispositions — and files
improvement sub-issues only for verified gaps, discussed before
working. Every optimization that changes this baseline updates this
document in the same PR as the proving code/gate, with doc-sync
owning documents checked against `config/doc-sync-map.json`.
Documentation is promoted to GitHub the same day; a local-only
document older than a day is a failure. This document is the baseline
everybody uses, and the record of how it keeps getting better.

## Consolidation: exactly three documents into one

Exactly three overlapping documents consolidate into this one
full-stack standard for building a generated application:

| Consolidated document | Disposition |
| --------------------- | ----------- |
| `docs/agents/suprahub-development-process.md` | Moved here and expanded; old path removed in #8773 |
| PR #8774 `docs/architecture/standards/full-stack-generation-standard.md` | Substance folded here; does not land as a separate document |
| `docs/architecture/standards/application-integration-standard.md` | Normative requirements, capability definition, technology matrix, process/gate, enforcement and gaps folded here; source becomes pointer-only, then proof-based deprecated/archive after successor consumed and references updated (CTO owner) |

Naming documents are **not** consolidated: naming standards remain
standards in their own home, linked from Naming above. Document
promotion is still required: documentation created is promoted to
GitHub the same day, riding the code PR. Every capability document
and every SupraVia/SupraVe document with outdated content is updated
in place, not consolidated; capability/design/SupraWays documents
keep capability-specific facts and link here for the process.

Folded normative requirements from the Application Integration
Standard: one field-level schema per operation is the single
definition, exact same operation string after `api_`/`mcp_` prefix,
consumers bind by immutable identity; consumption across boundaries
through generated API/MCP/client/catalogue only, no deep imports, no
reading another capability's tables, no aliases; auth scope, errors,
pagination, idempotency, versioning, audit, quota and tool annotations
are in the definition; mutating receivers idempotent, bounded backoff
with jitter, circuit breakers and rate limits on external connectors;
events structured, correlation-identified, schema-validated, additive
change tolerated, unknown critical fields rejected by name; advertised
surfaces are implemented surfaces, runtime-pinned. Standards adopted:
DDD, hexagonal ports/adapters, Enterprise Integration Patterns,
OpenAPI 3.1, MCP, RFC 9110 resource paths. Patterns: Facade, Adapter,
Strategy, Decorator, Chain of Responsibility; SOLID and GRASP as in
the sequence. Technology matrix: identity → SupraReg catalogue,
operations → Hono/`@hono/zod-openapi`/Scalar and `@hono/mcp`, data →
Drizzle/drizzle-kit/drizzle-zod/D1, UI → SupraExp, tests →
fast-check/Vitest/Playwright/Stryker/SupraIVV, generation → SupraOps
modular scripts with ts-morph, ast-grep, Knip, dependency-cruiser,
Prettier; gates and residue per Mechanical enforcement above.

## Governing documents

Detail lives in these homes; they link back here for the process and
do not restate it.

| Document                                                                                                  | Owns                                                                                                     |
| --------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| [`AGENTS.md`](../../../AGENTS.md)                                                                         | Entry point and mandatory orientation; points here and to the master index                               |
| [`process-index.md`](../../agents/process-index.md)                                                       | Master index of agent process documentation; which document owns each process                            |
| [`application-integration-standard.md`](application-integration-standard.md)                              | One capability/operation definition, generated surfaces, gateway, ports/adapters, definition conformance |
| [`supravia.md`](../../supra/supravia.md)                                                                  | Gateway/generation model; hand doors and NLQ deprecated                                                  |
| [`supraone.md`](../../supra/supraone.md)                                                                  | One implementation: reuse proof, survivor, deprecate/archive on evidence, fleet coordination             |
| [`gitops.md`](../../agents/gitops.md)                                                                     | GitHub delivery only: issues, branches, PRs, CI, Policy Gate, merge queue, superseded proof              |
| [`quality-assurance-standard.md`](quality-assurance-standard.md)                                          | Test levels/types, classification grammar, generated/mirrored tests                                      |
| [`supraivv-solution.md`](../solution/supraivv-solution.md)                                                | Surface testing map and live proof (API, MCP, UX, Copilot, autopilot, scheduler, webhooks, journeys)     |
| [`documentation-promotion.md`](../../agents/documentation-promotion.md)                                   | Same-day promotion; capability + SupraWay + plan + solution minimum plus every relevant document         |
| [`cicd.md`](../domains/infrastructure/cicd.md)                                                            | Generation drift, gates, CI machinery, Docker proof                                                      |
| [`engineering-process.md`](../../agents/engineering-process.md)                                           | TDD, reuse, derived invariants and generated census over hand-maintained lists                           |
| [`deprecation-process.md`](../../agents/deprecation-process.md)                                           | Deprecate/archive only on proven better-or-equivalent successor, zero callers, evidence record           |
| [`regression-discipline.md`](../../agents/regression-discipline.md)                                       | Regression check first, RCA/fix as first priority                                                        |
| [`repository-reconnaissance.md`](../../agents/repository-reconnaissance.md)                               | Verify repo/issue/PR/document state across refs before claiming absence or completion                    |
| [`skills.md`](../../agents/skills.md)                                                                     | Skill router: for each task, the document that owns it                                                   |
| [`document-index.md`](../../agents/document-index.md)                                                     | Generated document indexes; an unindexed document is a governance failure                                |
| [`anti-work-loss.md`](../../agents/anti-work-loss.md)                                                     | Superseded work closes only on successor proof, never force-close                                        |
| [`suprahub.md`](../../supra/suprahub.md)                                                                  | Hubs, ownable capabilities and owners, composition, placement                                            |
| [`suprapod.md`](../../supra/suprapod.md)                                                                  | Base platform every capability builds on                                                                 |
| [`supraway.md`](../../supra/supraway.md) + [`supraways/`](../../supra/supraways/)                          | SupraWays catalogue and per-capability ways of building/consuming                                        |
| [`standards.md`](standards.md)                                                                            | Aspect standards catalogue; enforceable rules per aspect                                                 |
| [`documentation/index.md`](../../documentation/index.md) + [`templates/`](../../documentation/templates/) | Documentation home, lifecycle, and capability/SupraWay/plan/solution/test-plan templates                 |

Per-capability documents follow the minimum in step 9:
`docs/supra/<capability>.md`,
`docs/supra/supraways/<capability>-supraway.md`, the capability plan
under `docs/plans/`, and
`docs/architecture/solution/<capability>-solution.md`, created from
the templates above and updated in the slice that touches the
capability.
