### Fixed
- GET /api/v2/broker/positions no longer 404s: v2 foundation route_not_found falls through to unified domain dispatch (one mechanism, sec/screener prefix carve-outs removed). Report-dispatch HITL toggle now uses canonical /api/v2/set/report-dispatch/hitl door (#8544).
