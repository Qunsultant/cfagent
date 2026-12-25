# Capability Definition Standard

Owner direction 2026-12-25, issue #8695 under #8116. Generation
single owner: CTO. Collaborators: CISO (#8152 generator module),
CDO (#8163 pipeline), SupraIVV verification. This standard defines
the one authored definition; it creates no second generator,
registry, gateway or catalogue.

## Problem

Three partial definitions exist and are not joined:
`defineOperation` (SupraReg), the Drizzle schema (database), and
`registerGatewayOperations` (SupraVia REST). Nothing prevented a
lane hand-creating a new manual catalogue, registry or door file:
AGENTS.md named no SupraReg rule and Policy Gate checks (n)/(q)/(r)
cover pins, declarations and generated tests only.

## The one definition

Authored once in the capability home (`src/supra/<capability>/`),
behind its barrel. It declares, and nothing else re-declares:

- **Identity** — capability slug/name, owning hub, owner lane,
  product, SupraOne identification. Identity is registered, never
  restated: generated surfaces carry it by derivation.
- **Operations** — name, field-level Zod input/output schema,
  permission (scope or public-with-reason, HITL, persona/audience),
  named service executor. Canonical `api_<slug>_<op>` /
  `mcp_<slug>_<op>` names derive mechanically; identical name,
  schema and permission on every surface.
- **Data** — tables owned by the capability (one owner per table,
  3NF minimum, DML/DDL externalized), adapters/ports in the
  capability folder; other capabilities consume generated API/MCP
  only. Schema files and Zod schemas generate from the data
  definition, never hand-written DDL.
- **UI surfaces** — nav/routes/forms derived from operations and
  schemas; no hand-maintained nav catalogue.
- **Test invariants** — authored invariants only; contract/property
  tests generate from the definition (fast-check), Stryker verifies
  strength, SupraIVV owns the verdict.

## Generated surfaces

The one CTO pipeline (#8116/#8152/#8163) generates from the
definition: SupraReg catalogue entry, API routes through the one
Hono gateway, MCP tools (Copilot via MCP client over protocol
only), DB schema/Zod, UI nav/forms, generated tests, docs stubs.
CI regenerates and fails on drift (#8646); hand-edits to generated
files fail by construction. Until a surface's generator lands, that
surface is named residue with its owning issue — never claimed
generated, and never filled by a new manual file.

## Process, every PR

1. Reuse proof first (SupraOne): search definition, catalogue and
   fleet channel; enhance the existing definition, never duplicate.
2. Edit the definition in the capability home; regenerate; commit
   definition and generated output together.
3. Docs same PR: capability doc, SupraWay, plan, solution minimum,
   plus every relevant document named on the Relevant documents line.
4. `Generation:` line declares generated/behavior/not-applicable
   and no new manual pin/census (check (q)); generated mirrored
   test delta where check (r) applies.
5. Merge queue only, serial, auto-merge on, green required checks
   by name; PR-zero and stop-the-line take precedence.

## Gate

Policy Gate check (u) (#8695) rejects added files under `src/` in a
`catalogue`/`catalog`/`registry`/`doors` directory, or named
`*Catalogue`/`*Catalog`/`*Registry`/`*Door(s)`, unless generated
(`.generated.` or `generated/`) or the definition itself
(`definition`/`definitions`). Diff-derived, no hand pin/list.
Existing manual surfaces are not deleted by the gate; they retire
by deprecation proof: successor generated and consumed, zero
callers both ways, evidence record, `.deprecated.ts` with
superseded-by marker, then `archive/` path-mirrored.

## Patterns

Facade (capability barrel/definition), Adapter (generated surface
adapters), Strategy (permission/service variants), Decorator
(gateway middleware checks once), Chain of Responsibility
(validation → permission → limits → audit). SOLID: definition owns
declaration only (SRP), surfaces extend by generation (OCP),
consumers depend on generated contracts (DIP). GRASP: Information
Expert (capability owns its definition), Creator (pipeline creates
surfaces), Low Coupling (no cross-capability internals).

## Normative form and shrink ratchet (CPO feedback 2026-12-25)

The normative definition is the machine-readable authored schema
(CTO #8578 one Zod definition); this document points at it and is
derived from it where generation covers docs — never a second
definition of the definition. UI fields are explicit in the
definition: audience/persona, route/deep-link, Ctrl+K entry, and
generated-vs-custom classification, so nav/Ctrl+K generate instead
of surviving as hand lists (SupraExp consumption #8157). Beside
reject-new, check (u) derives the existing manual-surface census
at base and head (no stored baseline/pin) and fails any increase;
retirement by deprecation proof makes it shrink until zero.
