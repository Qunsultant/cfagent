### Changed

- SupraTap index-list refresh is one parameterized job in `src/supra/supratap/core/` over a strategy port, with Wikipedia/Nasdaq adapters moved as-is, factory resolution from seed `adapterKind`, seed-row parameters, and one Zod door definition generating `api_tap_index_list_refresh` / `mcp_tap_index_list_refresh` (#8045).
