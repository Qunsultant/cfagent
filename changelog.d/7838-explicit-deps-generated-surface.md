### Fixed

- **Explicit dependencies, no auto-installed peers (#7838):** `@cloudflare/computer` 0.10.0 and `@modelcontextprotocol/client` 2.4.0 declared directly in package.json at lockfile versions; peer audit pruned transitive peer-only entries from the lockfile. Clean `npm ci` + wrangler dry-run verified.
- **Generated sections are the EquityHub surface (#7838):** ScreenerResultsView renders the generated opportunities and all-symbols table sections; legacy panels remain only where classified custom (digest, export toolbar, KPI/header), composition-pinned.
