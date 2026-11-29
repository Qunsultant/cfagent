### Added

- Catalog definitions are JSON files first (#6604): 35 definitions in config/catalog (3 patterns, 11 strategies, 9 indicators, 12 signals), bundled by a loader and loaded into D1 through the Patterns panel's one-click load (missing → create as draft, different → new version as draft, identical → skip); the panel marks file-backed vs UI-test entries and exports any entry as JSON for promotion to a file; ADR 0041 supersedes the definitions part of ADR 0040.

### Fixed

- Fixed the catalog API 404 (#6604): handleCatalogRoutes now matches the DO-facing stripped paths (the Worker strips /api before forwarding), with a regression test invoking the handler with the live shape.
