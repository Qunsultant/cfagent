### Changed

- **EquityHub screener consumes the generated operation client (#8157):** screener door definitions (`SCREENER_DOOR_DEFINITIONS`) now feed the one operation generator (37 migrated definitions, legacy census 512 api + 298 mcp); the Fluent screener runs/lists via generated `apiScreenerScreenRun`/`apiScreenerHistoryList`, run form schema derives from the published OpenAPI definition, and the hand `stockScreenerV2Client` seam is archived path-mirrored with zero live callers.
- Policy Gate check (r) now parses named `.tsx` manual-test retirements in the Generation line instead of truncating them to `.ts` (#8157).
