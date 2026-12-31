<!-- superseded-by: docs/plans/supraexp-plan.md — combined into the one SupraExp plan 2026-12-23, owner direction. Preserved identical below; prior plan continues to exist as record. -->
# SupraExp platform plan

Programme: #3695 (UX as product/platform). Capability: SupraExp
(ExpHub-owned, `docs/supra/suprahub.md`). Capability doc:
[`../supra/supraexp.md`](../supra/supraexp.md). Design:
[`../architecture/design/supraexp-design.md`](../architecture/design/supraexp-design.md).
Ways: [`../supra/supraways/supraexp-supraway.md`](../supra/supraways/supraexp-supraway.md).

This is the living plan for building SupraExp as an independently
deployable experience platform. Every slice PR updates the status
table below in the same PR that moves code; a slice that changes the
plan updates this document first, in that PR. Docs ride code PRs —
no separate promotion.

## End state

SupraExp ships as its own Docker platform: one core (shell,
primitives, tokens, control plane), one contract (REST sync,
WebSocket async, signed events, MCP behind the API, A2A
server-side, AG-UI/A2UI agent-to-UI), composable products resolved
by the platform-context resolver, deployed and scaled independently
of SupraHub. Full-stack, platform-wide, permanent solutions under
the basic guidelines: SupraPod conformance, tech-stack.md, ADD.md
(AOP/OTEL, nothing hardcoded), SupraHub homes with
barrel/alias/registry and ports-only access, libraries over custom
code, v2 API/MCP/services with field-level Zod (one schema → API +
MCP), Drizzle schema as single source of truth, no deterministic
code in agents or Durable Objects, split-on-touch and move-on-touch,
deprecation in place, agent thins with every slice.

## Sequence

| # | Issue | Slice | Enables | Status |
|---|-------|-------|---------|--------|
| 1 | #7610 | One-Way Register, whole-platform census | One canonical implementation per slot across all capabilities, machine-enforced | PR #7662 open, merge held behind fleet sequence |
| 2 | #7494 | Deep links slice 2: typed route tree as source | Every button/tab/action addressable; registry and URL helpers generated | Slice 1 merged; slice 2 next |
| 3 | #5268 | Wave 2 W2-3 → W2-6 shell migration | One template, one inset, one vocabulary on every route; interiors conforming | W2-1, W2-2 merged (17 template / 14 shell) |
| 4 | #7320 | Slices 3–4: tokens/scheduler off DO, interiors | No deterministic code in DOs/agents; client talks only through gateway | Slices 1–2 merged-and-held (deploy freeze #7431) |
| 5 | #3837 follow-on | Whole-platform rendered-page tracking | All routes from the registry, configurable checks, recorded never blocking | To file |
| 6 | — | Component-library adoption (after Wave 2) | Headless behavior layer under primitives; stop hand-building solved components | Evaluation done; decision after Wave 2 |
| 7 | #3695 | Remaining standards, checklist gate last | Conformance by construction; non-conforming surface cannot merge | 28/38 sub-issues done (2026-12-08) |
| 8 | #6946 | Standalone deployability S1–S8 | SupraExp as its own Docker platform, independent deploy proof | Plan written; slices to file; build awaits owner go |

## Maintenance rule

Plan changes land here first, in the PR that changes them. Design
changes land in the design doc the same way. Capability and ways
docs update in the same PR. Anyone reading these three documents
knows how SupraExp is being built, what is done, and what is next —
without asking the lane.
