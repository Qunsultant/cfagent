### Fixed

- Closure-disposition verifier (#8112) now accepts a structured `Closure-Disposition: rejected` comment from a repo COLLABORATOR other than the PR author, alongside MEMBER/OWNER. Lane identities are COLLABORATOR, so owner-directed harvest-then-proof-close dispositions (e.g. #8036/#8037) can pass the watchdog instead of reopening forever. Self-disposition and CONTRIBUTOR/NONE associations still fail closed.
