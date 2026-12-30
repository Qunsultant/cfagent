### Changed

- Review substance evidence + automatic verification default (#9080, successor to #9007): value creation and verification are automatic most of the time (owner 2026-12-29 autonomous adaptive agentic SDLC). Policy Gate check (ab) passes non-sensitive touched domains on automatic generated proof with no manual approval; sensitive files (`sensitivePaths` in the one review-owner definition: security/auth, workflows/CI gate, schema/data, payments, live execution) require exact-head approval from the domain owner or duty roster lead/co-lead 1/co-lead 2, author excluded. CODEOWNERS is generated for sensitive paths only. An approval click alone never counts: the approving body must carry a `Review domain: <domain>` verdict and `pass — <evidence>` lines for Conforming, Converging, Optimizing, Mission and Values; placeholder evidence fails closed and a failing dimension requires CHANGES_REQUESTED.

Version bump: minor
