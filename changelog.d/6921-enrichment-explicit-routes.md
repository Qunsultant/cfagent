### Fixed

- Enrichment status/killswitch answer again: explicit Worker routes for all six enrichment paths (`GET /api/enrichment/status|runs|runs/:id|calibration`, `POST /api/enrichment/run|killswitch`) dispatch the authenticated request to the existing handler; the paths no longer 404 under zero-API-in-DO routing (#6921, #6924).
