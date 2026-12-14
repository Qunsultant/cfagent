### Changed

- **CI runs only the tests a diff can affect (Qunsultant/cfagent#7748, SupraPod):** `scripts/ci/select-affected-tests.mjs` selects changed tests + transitive importers + tests textually referencing changed paths (census/pin suites), partitioned across the existing 4 shards. Cross-cutting, unclassified, empty, or over-threshold diffs fall back to the full suite; nightly schedule on main and manual dispatch always run full. Fast gates and the required `Test & Build (Node 22) [PROD]` check are unchanged; coverage/Playwright advisory jobs run in full mode only.
