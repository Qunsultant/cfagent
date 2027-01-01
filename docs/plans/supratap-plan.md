# SupraTap — Improvement Plan

This plan sequences how the capability converges to its solution design
(`docs/architecture/solution/supratap-solution.md`). The capability document
states what the capability is; the design states what must exist; this plan
states the order of work, the evidence each step must produce, and the
measures that prove progress. Each step is one coherent slice: complete in
itself, consumers migrated in the same slice, superseded material retired by
proof, documentation updated in the same change.

## Governing rules for every slice

- Document first: the design is updated before code is conformed to it.
- One implementation: no parallel job, registry, configuration system, or
  interface beside the generated one.
- No fixed behaviour: every varying value becomes a declared parameter
  resolved through the configuration capability.
- No bans by design: completion, cadence, sharding, and source choice are
  configuration, labelled and auditable.
- Evidence per slice: census movement, generated-test proof, checks green
  by name, and live end-to-end proof after merge. Merged is not live.

## Slice 1 — Documentation and definition

- Capability, solution/design, operating way, and plan documents separated
  and business-professional, with no historical or delivery references.
- The one capability definition declared in full: identity, operations,
  datasets, sources, universes, provider–dataset matrix, parameters, data
  contracts, interface bindings, test invariants.
- Retire by name any prior fixed-behaviour rules that conflict with the
  design, including embedded cadence and completion prohibitions.

Evidence: documents reviewed against the enterprise architecture document
and platform standards; definition validates; generated surfaces enumerate
the full operation set.

## Slice 2 — Residency and one configuration

- All owned source, routing, merge, and configuration-declaration code
  resident in the capability home under the standard structure; consumers
  migrated to generated operations and the one barrel in the same slice.
- Private configuration resolution retired into the configuration
  capability; private registry retired into the registry capability.
- Direct source access outside the home eliminated and mechanically
  rejected thereafter.

Evidence: residency census movement with explicit denominator; zero direct
source endpoints outside the home; one resolution path proven by generated
tests.

## Slice 3 — One job, declared parameters

- One runner skeleton with dataset strategies and source adapters;
  universe hydration as a declared dependency, never inline.
- Parameters declared and generated into every surface: universe, dataset,
  primary source, gap-fill source, freshness budget, shard size,
  concurrency, parallel cap, execution mode.
- Shard planning wired behind the declared shard size; sequential and
  parallel execution proven at multiple shard sizes.
- Merged artifact with per-symbol and per-field provenance, completeness
  accounting, and live/delayed labelling.
- Cadence removed from definitions; freshness budgets declared instead.

Evidence: single-source and primary plus gap-fill runs over the same
universe produce equivalent artifact shapes; completeness and provenance
verified by generated contract tests; no embedded schedule remains.

## Slice 4 — Generated interface and scheduling surface

- Generated manual interface in the experience shell: Universes, Single
  source, Primary plus gap-fill, Runs and provenance tabs; every dropdown
  generated from the definition and catalogue.
- Scheduling surface generated from the same definition; schedules owned
  by the scheduling capability; manual and scheduled runs invoke the
  identical operation.
- Generated API and MCP operations cover the full surface behind the one
  gateway.

Evidence: interface, API, MCP, catalogue, and tests regenerate from one
definition change; a new source appears in every surface without interface
or job code changes.

## Slice 5 — Platform capability leverage

- Identity and credentials through the identity and security capabilities
  for every account-bound source.
- Breaker admission per source operation; observability service levels per
  source, dataset, and universe.
- Ingest signals published for subscribers; ledger record per run;
  lineage walkable from consumer result to source values.
- Pre-execution refusal for spend and rate limits; audit verdicts over
  merged artifacts; independent generated conformance proof.
- Privacy contracts applied to stored copies; entitlement, payment, and
  revenue capabilities engaged where data is a paid product input.

Evidence: each capability in the design utilization table is either
consumed by contract with a generated test, or explicitly recorded as not
consumed with its boundary.

## Slice 6 — Optimization and live proof

- Freshness, completeness, gap-fill rate, latency, error rate, and cost
  per run measured and tuned through configuration: shard size,
  parallelism, source selection, freshness budgets.
- Point-in-time integrity completed for evaluation consumers, or explicitly
  dispensed with an expiry and a named owner.
- Live end-to-end proof: universe hydration, single-source run, primary
  plus gap-fill run, scheduled run, and consumer pipeline over the merged
  artifact, proven in the deployed environment.

Evidence: measures trend against declared targets; live proof recorded;
census shows owned code resident, generated surfaces complete, manual
surfaces retired by proof.

## Completion criteria

The plan is complete when the design holds in the deployed system: one
definition generating every surface, one parameterized job for every
acquisition pattern, one configuration resolution path, schedules owned by
the scheduling capability, every platform capability leveraged by contract
or explicitly bounded, and measures proving completeness, freshness, and
cost within declared budgets.
