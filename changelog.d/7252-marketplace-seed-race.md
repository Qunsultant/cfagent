### Fixed

- **Marketplace seed race (Qunsultant/cfagent#7252):** `ensureD1Marketplace` now seeds via `INSERT OR IGNORE`, so two concurrent ensures converge instead of the second failing on the `agent_categories` UNIQUE constraint (`cat_ai_dev`).
