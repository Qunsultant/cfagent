# SupraRes options one-definition doors — design (#8031)

One definition per options operation in
`src/supra/suprares/doors/optionsRoutes.ts` (names in
`optionsNames.ts`, schemas re-exported once in
`optionsSchemas.ts`) generates REST route, MCP tool, OpenAPI
and catalogue registration, mirroring the #7835 stock-screener
reference. Naming: `api_options_<operation>` /
`mcp_options_<operation>`, identical remainder; paths generated
from typed resource declarations (supravia grammar).

Execution delegates to the existing options engine handler
(`handleEtradeOptionsRoutes`, legacy `/trading/options/screen`)
with the door-verified login; no screening logic is duplicated
and no new logic lives in `src/services`, `src/agents`, or
`src/server/routes` (wiring files only register). Unknown
operations refuse `FAILURE_OPTIONS_OPERATION_UNKNOWN`;
unauthenticated callers refuse at the door. Deterministic
only: nothing built for agents or Durable Objects.

Boundaries: CLO #7793 owns other capabilities' registry
migration; CIO #8009 SupraRes core convergence; CTO #8024
vocabulary. Legacy route archive waits for consumer cutover
with zero-caller proof, filed under #8031.
