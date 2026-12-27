# SupraPay — SupraWays

Ways owned by SupraPay. Every way is approved; names are final; each entry states its pattern and its enforcement mechanism. Numbering is capability-scoped (`suprapay-SW-<n>`) so lanes updating concurrently cannot collide.

Capability doc: [`../suprapay.md`](../suprapay.md). Catalogue index: [`../supraway.md`](../supraway.md).

### Paid and saga ways (suprapay-SW-1)


The paid way composes SupraVia door → SupraPay price/budget/coverage gate →
SupraFlo run → SupraPub delivery, with receipt evidence recorded. The saga
way composes paid screener → journey approval → trade leg with compensation
on failure. Payment/saga stage adoption onto the one SupraFlo engine remains
#3554/#3555 (open), so SupraWay names those ways as current compositions, not
as completed one-engine stage families.


### The metered way (suprapay-SW-2)


Metering is a real gate: pay-per-use and/or subscription coverage is checked in D1 before the work is served, and no payment or subscription means no usage. The D1 usage-events write must succeed before the work is served; a failed meter write refuses the operation or queues for retry/DLQ — it never logs and continues and never falls through to a DO-only write. Grounded on main by ADR 0045 and the D1 usage-events table.

**Intent:** usage is charged before it is served, so every metered call has a billing record. **Determinism:** deterministic — the coverage check and the meter write are D1 reads/writes with named refusals. **Dispatch:** as the metered surface's. **Residency:** R2 workflow. **Exec mode:** the coverage gate runs before execution; the meter write is ACID in D1 with the operation's own record where atomicity is required. **Attendance:** as the metered surface's. **Evidence:** the D1 usage-events row + the SupraRec audit record; the refusal names the missing coverage.

The way is defined by ADR 0045. **Enforcement:** the D1 coverage check and usage-events write precede serving; a failed meter write refuses by name. Implementation state: the enforcement slice deletes the DO usage-events table so the D1-primary write is the only path (#7378). Added 2026-12-08 by #7378.

## Seeding conformance delta (#7827, #8070 successor)

Touched in this slice: 2 file(s) under `src/supra/suprapay/`
(index.ts, seeds/index.ts). Seed definitions live in `src/supra/suprapay/seeds/` and register in the generated seed index; the SupraReg seeding engine (SupraFlo R2, startup-gated) is the one seeding place — no capability-local seeding, catalogue, or config copy beside it. Duplicates removed in this
slice stay archived path-mirrored with superseded-by markers
(SupraOne); merged is not delivered — owner Docker proof
(readiness ready, catalogue/provider/route counts, clean-reseed
stages > 0, FK 0) is owed after merge before #7827 closes.


## SupraPay one-definition operations (#8030 successor, gateway #8769)

The ten payment operations (draft_payment, confirm_payment_draft,
get_payment_gateways, get_transactions, paid_options_screener,
paid_market_research, agentic_wallet_status, check_payment_budget,
get_payment_budget, get_payments_overview) are defined once in
`src/supra/suprapay/operations.ts` (schema + permission + service);
the one Hono middleware gateway generates `api_pay_<operation>`
REST/OpenAPI and `registerMcpOperations` generates the MCP tool
from the same definition. Scope stays `mcp:payments` exactly;
confirm_payment_draft keeps HITL confirm. Served MCP names are
grandfathered in the definition (recorded once); renaming to
`mcp_pay_<operation>` is a separate coordinated consumer-rename
slice. Handlers live in `src/supra/suprapay/core/paymentOperations.ts`
(moved, never copied); the emptied agentic-payment command file is
archived path-mirrored zero-live. Legacy census shrinks by exactly
these ten MCP entries (268 -> 258).
