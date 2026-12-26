---
type: standards
hub: platform
owner: CTO lane
status: active
version: 1.0.0
standards: [DDD, EIP, OpenAPI-3.1, MCP, RFC-9110, AIP]
links:
  master-entry: ../../index.md
  catalogue: standards.md
  document-index: ../../agents/document-index.md
issue: "#8187"
---

# Application and Integration Standard

**Owner capability:** SupraVia (naming and grammar), SupraReg (catalogue and generated client), each capability (its operations).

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

Process baseline: [`full-stack-generation-standard.md`](full-stack-generation-standard.md)
(the one single document). This standard owns definition conformance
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
