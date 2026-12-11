### Changed

- Thin Orchestrator slice 3 (#7577): the config/settings estate moves out of the Orchestrator into SupraSet (`src/supra/supraset/`, D1 `mas_settings` + research config + settings-change subscriber, v2 API + MCP) and SupraSec (`src/supra/suprasec/`, IdP profile config + single-leg D1 governed halt, v2 API + MCP); per-login keys are login-prefixed in the shared D1 table, the adaptation kill switch is writable only through the SupraSec governance writer, and the Orchestrator's settings wrappers are deleted.
