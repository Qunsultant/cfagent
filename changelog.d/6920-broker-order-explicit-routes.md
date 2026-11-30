### Fixed

- Broker order preview/execute/cancel answer again: explicit Worker routes (`POST /api/broker/order/preview|execute|cancel`) dispatch the authenticated request to the existing order handler; the singular paths no longer 404 under zero-API-in-DO routing (#6920, #6924).
