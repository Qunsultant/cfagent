### Changed

- **Orchestrator legacy set archived (Qunsultant/cfagent#8128, 6c-0):** five frozen `.deprecated.ts` modules plus `meshMcpClient.ts` and `pipelinePolicySettings.ts` moved out of `src/agents/orchestrator/` to `archive/src/agents/orchestrator/` path-mirrored (gitops section 22). Zero production consumers; replacements already live (SupraSec/SupraSet homes, `platformTurnTools`, Worker pipeline-policy API). Test consumers repointed to the replacement or archived with their surface. No behavior, tool, schema, or route change.
