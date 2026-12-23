### Fixed

- **Dead test imports of archived DO adapters (Qunsultant/cfagent#8251):** `tests/schema_component_do_catalogue.test.ts` replays frozen externalized SQL for archived stores; `tests/analyzed_dataset_store_3537.test.ts` drops the archived DO-residency legs, keeping in-memory + D1 conformance.
