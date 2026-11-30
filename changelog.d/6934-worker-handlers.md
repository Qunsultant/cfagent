### Changed
- **#6934 (Slice 6 — Move Worker route handlers out of `src/agents/routes/`):** Moved route handler modules from `src/agents/routes/*` to `src/server/routes/handlers/*` and updated platform, agent, and test imports so Worker routes and services no longer import HTTP route handlers from `src/agents/`.
