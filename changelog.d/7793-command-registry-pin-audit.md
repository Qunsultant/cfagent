### Changed

Version bump: patch

- **MCP direct registration audit (#7793 coordination):** re-derived the remaining command-registry consumers from main — direct `server.registerTool` registration already landed for SupraPub/SupraTik/SupraSet/SupraSec/SupraLin/SupraRes; 166 registry registrations, 8 registry consumers and 2 agent `platformTurnTools` consumers remain. Closed three blind spots in `tests/command_registry_deprecation_pin_7793.test.ts`: allowlists and baselines are now exact (a migrated consumer or dropped registration must ratchet the pin in the same PR), agent `McpToolFactory` imports from the commands layer are censused shrink-only, and `executePlatformCommand` importers are censused exact. The shared registry retirement itself stays with the CPO lane under #7793.
