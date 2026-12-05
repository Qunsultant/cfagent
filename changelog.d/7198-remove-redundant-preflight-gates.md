### Changed

- **Narrowed local preflight to what CI does not prove (Qunsultant/cfagent#7198):** `npm run preflight` no longer runs the deploy dry-run or the startup measurement — CI's fast-gates job already proves the deployable Worker bundle and enforces the startup size budget (baseline 14,197,253 bytes + 5%) on the same PR head. Gitops §10 now names the narrowed local gate list; the CI-side budget check is untouched.
