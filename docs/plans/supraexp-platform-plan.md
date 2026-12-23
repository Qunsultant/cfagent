# SupraExp platform plan

Programme: #3695 (UX as product/platform). Capability: SupraExp
(ExpHub-owned, `docs/supra/suprahub.md`). Capability doc:
[`../supra/supraexp.md`](../supra/supraexp.md). Design:
[`../architecture/design/supraexp-design.md`](../architecture/design/supraexp-design.md).
Ways: [`../supra/supraways/supraexp-supraway.md`](../supra/supraways/supraexp-supraway.md).

This is the one living plan for SupraExp. No second plan in chat, on a
lane disk, or in another docs file: priorities and process changes land
here, applied to existing issues — new issues are not created for
process or priority changes. Every slice PR updates the status table
below in the same PR that moves code; a slice that changes the plan
updates this document first, in that PR. Docs ride code PRs — no
separate promotion, no local-only documents
(docs/agents/documentation-promotion.md).

## Priorities (owner direction 2026-12-23)

1. Research first: InvHub/StockHub/screener/research surfaces before
   brokerage, goals, ads/commercial, Autopilot.
2. Generation + individual deployment: SupraExp individually
   deployable (own Docker build/entry, doors only out); one
   declaration generates doors/catalogue/client/Fluent UX/Ctrl+K/
   persona/entitlement. Frameworks/libraries wrapped once behind
   seams; manual custom code deleted where a library/generator
   covers it, justified in the PR where kept.
3. Residency convergence (SupraOne way): all SupraExp code into
   src/supra/supraexp/**. Baseline 2026-12-23, main 4c59cfc8:
   108 files resident vs 484 in src/client/. Outside-residency census
   goes down every slice, never up; research code moves first.
   Consumers through doors; old path archived only on SupraOne
   evidence (successor named, zero callers both ways,
   consumed-equivalent proven rendered).
4. SupraOps operationalization: automate building the platform as we
   work — generated census, Policy Gate derived invariants,
   related-tests PRs, nightly full suite, doc-sync, closure verifier,
   daily SupraOne duty proof naming plan deviations. A manual step
   repeated twice becomes a mechanism or is deleted.
5. Duplicates out: reuse proof before create, survivor on evidence,
   deprecate only consumed-equivalent. Existing issues that duplicate
   or polish legacy in place are re-scoped to the generated/resident
   surface or closed superseded with proof — not built as written.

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

## Sequence (existing issues only, priority order)

| # | Issue | Slice | Enables | Status |
|---|-------|-------|---------|--------|
| 1 | #7838, #7788, #3835 | Research generated core: Fluent + schema-generated sections + persona, screener first | Research surfaces generated from one declaration, resident in supraexp/ | #8205/#8211 merged 2026-12-22; Docker/Chrome proof owed, merged != working |
| 2 | #8257, #8258, #8259, #8272, #7972, #7945, #7946, #7947 | Derived census/invariants: URL, exactly-once sections, one picker definition, doc-sync, exact coded errors, persona enforcement, Ctrl+K generated | Generation proven by census, no hand lists/pins | Filed native under #7672; build per plan |
| 3 | #6946, #7960 | Individual deployment: standalone SupraExp Docker platform | Independent deploy proof; standalone build is the residency test | Plan written; build awaits owner go |
| 4 | #7793, #7950, #7016, #7011 | Doors/gates: remote MCP, command-registry retirement, first-attempt gate | Consumption through doors only; first-attempt merge | Open |
| 5 | #6951 re-scoped, #7048/#7610, #7320, #7494, #4625, #7046/#4738, #7002-#7006, #6991-#6997, #6151/#6152, #5268 | Residency moves riding slices 1-4: src/client -> supraexp, URL/inset/Tabs/WCAG/nav contract on generated surfaces | Outside-residency census 484 -> 0, research first | Open; legacy polished only as it moves |
| 6 | #4634, #5105-#5108, #4923, #4929-#4940, #4571, #6097/#4487, #6973, #3082/#3831/#3832 | Lower: brokerage/order, Autopilot, goals, ads/commercial, agentic | Product breadth after research/generation/deployment | Wait for generated shell |

Proof per slice: generated census delta (outside-residency down),
related tests green, standalone Docker build, rendered in owner's
Chrome (research Run scanned > 0, exact coded error), SupraOne
identification and doc-sync in the same PR.

## Maintenance rule

Plan changes land here first, in the PR that changes them. Design
changes land in the design doc the same way. Capability and ways
docs update in the same PR. Anyone reading these three documents
knows how SupraExp is being built, what is done, and what is next —
without asking the lane.
