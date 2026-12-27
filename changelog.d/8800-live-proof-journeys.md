### Added

- **Live-proof journeys + Docker health (#8800):** one SupraIVV harness
  gains `docker` (health poll, exact `LIVE_PROOF_DOCKER_HEALTH_FAILED`)
  and `journeys` suites; `ci.ivv` selection in
  `config/quality-gates.json` (`required=false` until CISO ack);
  parameterized generated journeys `e2e/journeys/` (equityhub i3:
  role menus, Ctrl+K subtypes, Run scanned>0 or exact coded error;
  all-surfaces: every nav-config route + chat/Copilot/Autopilot/
  scheduler/webhook/api/mcp). Duplicate/missing/unclassified/runner-
  missing fail closed coded — never a silent skip. Chrome proof in
  owner Chrome after Docker health passes; not claimed here.
