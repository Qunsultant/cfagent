### Added

- Automated API/MCP generation (#7793): one generator derives every API operation and MCP tool into the SupraReg generated operation index and the OpenAPI types; wired into `npm run gen`, build, preflight and CI (`gen:check` fail-closed on drift). The manual API-only generator is archived path-mirrored.
- Version bump: minor
