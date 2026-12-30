### Changed

- Review substance evidence (#9080, successor to #9007): Policy Gate check (ab) no longer counts an approval click alone. The approving review body must carry a `Review domain: <domain>` verdict and `pass — <evidence>` lines for Conforming, Converging, Optimizing, Mission and Values; placeholder evidence fails closed and a failing dimension requires CHANGES_REQUESTED.

Version bump: minor
