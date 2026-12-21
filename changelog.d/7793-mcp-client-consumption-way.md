### Agent consumption way corrected; command registry deprecated

supravia-SW-7 now states the owner ruling: Think agents consume our MCP server through the built-in MCP client and own only the chat turn and delegation. `PlatformCommandRegistry` and direct in-process catalog execution are entered in the deprecation ledger as shrink-only (#7793).
Enforcement pin added in the same PR (`tests/command_registry_deprecation_pin_7793.test.ts`): CI fails on any new command registration (shrink-only baseline 166), any new `platformCommandRegistry` consumer beyond the recorded 8-file allowlist, any agent importing the registry (baseline zero), and any new agent `platformTurnTools` consumer beyond the recorded 2-file allowlist.
