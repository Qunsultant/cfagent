# suprapay solution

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
