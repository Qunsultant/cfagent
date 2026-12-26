---
type: standard
owner: CTO lane (standard integration); CFO-qunso mechanisms lead #8769
status: active
issue: "#8769"
---

# Full-Stack Generation Standard

**The one single baseline document for full-stack, full-generation
development.** Everybody uses this document and continues to optimize
it. It contains, in one place: the problem, the end state, the
step-by-step sequence, the one definition, naming, data, generation,
the Hono gateway, security, UI, tests, gates, migration, delivery,
live proof, owners, current status/gaps, and the optimization loop.
Normative detail lives in the governing documents linked per section;
they keep only their detail and link back here for process — no
document restates this process, and this document does not duplicate
their normative rules. Where this baseline and a governing document
disagree, the governing document wins its domain and this document is
corrected in the same PR that proves the disagreement.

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
[`application-integration-standard.md`](application-integration-standard.md)):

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


## Ownership

- CTO-mbshr owns generation and gateway design; CDO-mha7 builds the
  single generation pipeline; collaborators plug components into that
  one pipeline. No parallel generator, gateway, definition, or gate.
- CISO-bhdm owns the SupraIVV verdict: independent verification that a
  change does what it claims and breaks nothing it should not.
- CEO-aimp is the sole maker of Supra changes; other lanes link Supra
  documents, they do not edit them in parallel.
- COO-spr9 consumes and migrates: SupraPub/SupraTik operations onto the
  one definition, residency and census ratchets in the one Policy
  Gate, live proof. COO does not invent another mechanism.

## Governing documents

| Document                                                                                               | Owns                                                                                                     |
| ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [ `AGENTS.md`](../../../AGENTS.md)                                                                         | Entry point and mandatory orientation; points here and to the master index                               |
| [`process-index.md`)](../../agents/process-index.md)                                                                 | Master index of agent process documentation; which document owns each process                            |
| [`application-integration-standard.md`](application-integration-standard.md) | One capability/operation definition, generated surfaces, gateway, ports/adapters, definition conformance |
| [`supravia.md`](../../supra/supravia.md)                                                                  | Gateway/generation model; hand doors and NLQ deprecated                                                  |
| [`supraone.md`)](../../supra/supraone.md)                                                                  | One implementation: reuse proof, survivor, deprecate/archive on evidence, fleet coordination             |
| [`../../agents/gitops.md`](../../agents/gitops.md)                                                                               | GitHub delivery only: issues, branches, PRs, CI, Policy Gate, merge queue, superseded proof              |
| [`quality-assurance-standard.md`](quality-assurance-standard.md)             | Test levels/types, classification grammar, generated/mirrored tests                                      |
| [`supraivv-solution.md`)](../solution/supraivv-solution.md)                                | Surface testing map and live proof (API, MCP, UX, Copilot, autopilot, scheduler, webhooks, journeys)     |
| [`documentation-promotion.md`)](../../agents/documentation-promotion.md)                                             | Same-day promotion; capability + SupraWay + plan + solution minimum plus every relevant document         |
| [`cicd.md`)](../domains/infrastructure/cicd.md)                                            | Generation drift, gates, CI machinery, Docker proof                                                      |
| [`engineering-process.md`)](../../agents/engineering-process.md)                                                     | TDD, reuse, derived invariants and generated census over hand-maintained lists                           |
| [`../../agents/deprecation-process.md`](../../agents/deprecation-process.md)                                                     | Deprecate/archive only on proven better-or-equivalent successor, zero callers, evidence record           |
| [`regression-discipline.md`)](../../agents/regression-discipline.md)                                                 | Regression check first, RCA/fix as first priority                                                        |
| [`repository-reconnaissance.md`)](../../agents/repository-reconnaissance.md)                                         | Verify repo/issue/PR/document state across refs before claiming absence or completion                    |
| [`skills.md`)](../../agents/skills.md)                                                                               | Skill router: for each task, the document that owns it                                                   |
| [`document-index.md`)](../../agents/document-index.md)                                                               | Generated document indexes; an unindexed document is a governance failure                                |
| [`anti-work-loss.md`)](../../agents/anti-work-loss.md)                                                               | Superseded work closes only on successor proof, never force-close                                        |
| [`suprahub.md`)](../../supra/suprahub.md)                                                                  | Hubs, ownable capabilities and owners, composition, placement                                            |
| [`suprapod.md`)](../../supra/suprapod.md)                                                                  | Base platform every capability builds on                                                                 |
| [`supraway.md`)](../../supra/supraway.md) + [`supraways/`)](../../supra/supraways/)                            | SupraWays catalogue and per-capability ways of building/consuming                                        |
| [`standards.md`](standards.md)                                               | Aspect standards catalogue; enforceable rules per aspect                                                 |
| [`documentation/index.md`)](../../documentation/index.md) + [`templates/`)](../../documentation/templates/)    | Documentation home, lifecycle, and capability/SupraWay/plan/solution/test-plan templates                 |

Per-capability documents follow the minimum in step 9:
`docs/supra/<capability>.md`,
`docs/supra/supraways/<capability>-supraway.md`, the capability plan
under `docs/plans/`, and
`docs/architecture/solution/<capability>-solution.md`, created from
the templates above and updated in the slice that touches the
capability.
