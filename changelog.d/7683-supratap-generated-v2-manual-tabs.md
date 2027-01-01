### Added

- **SupraTap generated v2 manual tabs (Qunsultant/cfagent#7683):** Universes, Yahoo-only, Broker + Yahoo gap-fill, providers, feed jobs and Runs provenance are now generated `api_tap_*` / `mcp_tap_*` operations (identical remainder) from one `defineOperation` each, ExpHub manual-tab rendering in DataHub is CPO-owned follow-up work consuming these generated operations; this slice ships no SupraExp or client hand surface. No scheduling UI is served from SupraTap: SupraTik owns when under the identical operation name and SupraFlo executes.
