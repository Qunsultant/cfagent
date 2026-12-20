### Fixed

- **SupraDoc direct MCP execution (Qunsultant/cfagent#7800):** tools register directly from SupraDoc home, synchronous in-process, no SupraFlo in MCP invocation; generation stores inline when no blob store; capability wiring with coded refusals; Copilot model env passthrough to configurable model port; unknown asset key returns 404.
- **SupraDoc singularity:** unified report pipeline, stock artifacts, generate jobs, goal-screen and all trading/client PDF/XLSX/CSV renderers moved into SupraDoc home; consumers rerouted through @supra/doc; census pin forbids document libraries outside SupraDoc. Fleet memory consolidation working doc added under docs/agents/.

Version bump: minor.
