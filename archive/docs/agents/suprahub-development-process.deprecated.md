<!-- @deprecated superseded-by: docs/architecture/standards/suprahub-development-process.md (#8773) -->
---
type: process
owner: COO-spr9
status: active
issue: "#8757"
---

# SupraHub Development Process

The one sequence for developing SupraHub code. This document states the
sequence and links the governing document for each step; it does not
duplicate any standard. Where this sequence and a governing document
disagree, the governing document wins its domain and this document is
corrected in the same PR that proves the disagreement.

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
   `defineDoor` definition: field-level Zod schema, permission, named
   service, immutable operation ID. The capability definition also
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
   `registerDoors` and the one Hono middleware gateway. Validation,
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
| [`AGENTS.md`](../../AGENTS.md)                                                                         | Entry point and mandatory orientation; points here and to the master index                               |
| [`process-index.md`](process-index.md)                                                                 | Master index of agent process documentation; which document owns each process                            |
| [`application-integration-standard.md`](../architecture/standards/application-integration-standard.md) | One capability/operation definition, generated surfaces, gateway, ports/adapters, definition conformance |
| [`supravia.md`](../supra/supravia.md)                                                                  | Gateway/generation model; hand doors and NLQ deprecated                                                  |
| [`supraone.md`](../supra/supraone.md)                                                                  | One implementation: reuse proof, survivor, deprecate/archive on evidence, fleet coordination             |
| [`gitops.md`](gitops.md)                                                                               | GitHub delivery only: issues, branches, PRs, CI, Policy Gate, merge queue, superseded proof              |
| [`quality-assurance-standard.md`](../architecture/standards/quality-assurance-standard.md)             | Test levels/types, classification grammar, generated/mirrored tests                                      |
| [`supraivv-solution.md`](../architecture/solution/supraivv-solution.md)                                | Surface testing map and live proof (API, MCP, UX, Copilot, autopilot, scheduler, webhooks, journeys)     |
| [`documentation-promotion.md`](documentation-promotion.md)                                             | Same-day promotion; capability + SupraWay + plan + solution minimum plus every relevant document         |
| [`cicd.md`](../architecture/domains/infrastructure/cicd.md)                                            | Generation drift, gates, CI machinery, Docker proof                                                      |
| [`engineering-process.md`](engineering-process.md)                                                     | TDD, reuse, derived invariants and generated census over hand-maintained lists                           |
| [`deprecation-process.md`](deprecation-process.md)                                                     | Deprecate/archive only on proven better-or-equivalent successor, zero callers, evidence record           |
| [`regression-discipline.md`](regression-discipline.md)                                                 | Regression check first, RCA/fix as first priority                                                        |
| [`repository-reconnaissance.md`](repository-reconnaissance.md)                                         | Verify repo/issue/PR/document state across refs before claiming absence or completion                    |
| [`skills.md`](skills.md)                                                                               | Skill router: for each task, the document that owns it                                                   |
| [`document-index.md`](document-index.md)                                                               | Generated document indexes; an unindexed document is a governance failure                                |
| [`anti-work-loss.md`](anti-work-loss.md)                                                               | Superseded work closes only on successor proof, never force-close                                        |
| [`suprahub.md`](../supra/suprahub.md)                                                                  | Hubs, ownable capabilities and owners, composition, placement                                            |
| [`suprapod.md`](../supra/suprapod.md)                                                                  | Base platform every capability builds on                                                                 |
| [`supraway.md`](../supra/supraway.md) + [`supraways/`](../supra/supraways/)                            | SupraWays catalogue and per-capability ways of building/consuming                                        |
| [`standards.md`](../architecture/standards/standards.md)                                               | Aspect standards catalogue; enforceable rules per aspect                                                 |
| [`documentation/index.md`](../documentation/index.md) + [`templates/`](../documentation/templates/)    | Documentation home, lifecycle, and capability/SupraWay/plan/solution/test-plan templates                 |

Per-capability documents follow the minimum in step 9:
`docs/supra/<capability>.md`,
`docs/supra/supraways/<capability>-supraway.md`, the capability plan
under `docs/plans/`, and
`docs/architecture/solution/<capability>-solution.md`, created from
the templates above and updated in the slice that touches the
capability.
